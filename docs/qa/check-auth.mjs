// Run from the app root after a production build. Only a new disposable cluster is used.
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFile, mkdtemp, mkdir, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const qa = createRequire(path.resolve(process.env.SILA_QA_TOOLS ?? '.', 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(qa.resolve('embedded-postgres')));
async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}
const dbPort = await freePort();
const dbPassword = randomBytes(24).toString('hex');
const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), 'sila-auth-')), 'pg');
const cluster = new EmbeddedPostgres({ databaseDir, port: dbPort, user: 'qa', password: dbPassword,
  persistent: false, autoRehydrateSymlinks: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {} });
await cluster.initialise();
await cluster.start();
const client = cluster.getPgClient();
let server;
const mediaName = `image-qa-${randomBytes(12).toString('hex')}.png`;
const filePath = path.join('public','uploads',mediaName);
let createdMedia=false;
try {
  await client.connect();
  await client.query('create role anon; create role authenticated; create role service_role');
  for (const file of ['schema.sql', 'auth-sessions.sql']) await client.query(await readFile(`supabase/${file}`, 'utf8'));
  const grants = await client.query(`select role from (values ('anon'),('authenticated')) x(role) where
    has_table_privilege(role,'public.users','SELECT,UPDATE,DELETE,INSERT') or has_schema_privilege(role,'sila_private','USAGE')`);
  assert.equal(grants.rowCount,0);
  console.log('PASS client roles denied access to users and private sessions');
  // Current app dependencies missing from the older bootstrap schema.
  // ตารางเพิ่มเติมที่ schema.sql เดิมยังขาด (หลังแก้ schema แล้วจะ no-op ทั้งหมด)
  await client.query(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
    create table if not exists blocks(blocker_id text, blocked_id text);
    create table if not exists profile_reviews(target_id text,image_url text);
    alter table projects add column if not exists plays integer default 0`);
  await mkdir(path.dirname(filePath),{recursive:true});
  await writeFile(filePath,Buffer.from('synthetic media fixture'),{flag:'wx'});
  createdMedia=true;
  const password = randomBytes(24).toString('hex');
  const salt = randomBytes(16).toString('hex');
  const hash = salt + ':' + scryptSync(password, salt, 64).toString('hex');
  for (const [name, stored, banned] of [['owner',hash,0],['demo','',0],['banned',hash,1]]) {
    await client.query(`insert into users(id,username,name,initial,created_at,password_hash,banned)
      values($1,$1,$1,'Q','2026-01-01',$2,$3)`, [name,stored,banned]);
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)], {
    env: {...process.env, SUPABASE_DB_URL:dbUrl, DATABASE_URL:dbUrl}, stdio:'inherit' });
  const get = (route,cookie='') => fetch(base+route,{headers:{cookie},redirect:'manual'});
  for(let i=0;i<100;i++) { try { await get('/login'); break; } catch { await delay(150); } }
  async function submit(route, cookie, marker, fields) {
    const response = await get(route,cookie);
    const html = await response.text();
    const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(m=>m[0]).find(f=>f.includes(marker));
    assert.ok(form, `Rendered ${route} form with ${marker}`);
    const key = form.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(key, 'Rendered server action');
    const body = new FormData(); body.set(key,'');
    for(const [k,v] of Object.entries(fields)) body.set(k,v);
    return fetch(base+route,{method:'POST',headers:{cookie,origin:base},body,redirect:'manual'});
  }
  const signIn = (username,pw) => submit('/login','','name="username"',{username,password:pw,next:'/settings'});
  async function validLogin(pw=password) {
    const r = await signIn('owner',pw);
    assert.equal(r.status,303); assert.equal(r.headers.get('location'),'/settings');
    const raw = r.headers.getSetCookie().find(c=>c.startsWith('sila_session='));
    assert.match(raw,/HttpOnly/i); assert.match(raw,/Secure/i); assert.match(raw,/SameSite=lax/i);
    return raw.split(';')[0];
  }
  const count = async table => Number((await client.query(`select count(*) as n from ${table}`)).rows[0].n);
  for(const [name,pw] of [['owner','incorrect'],['demo',password],['banned',password]]) {
    assert.match((await signIn(name,pw)).headers.get('location'), /error=credentials/);
  }
  assert.equal(await count('sila_private.sessions'),0);
  console.log('PASS invalid credential, passwordless and suspended login denied');
  let cookie = await validLogin();
  const settings = async c => (await (await get('/settings?s=danger',c)).text()).includes('class="danger-form"');
  assert.equal(await settings(cookie),true);
  assert.equal(await settings('sila_uid=owner'),false);
  assert.equal(await settings('sila_session=owner'),false);
  await client.query("update sila_private.sessions set expires_at=now()-interval '1 second'");
  assert.equal(await settings(cookie),false);
  cookie = await validLogin();
  await submit('/settings',cookie,'ออกจากระบบ',{});
  assert.equal(await settings(cookie),false);
  console.log('PASS verified session, cookie flags, legacy/raw ID denial, expiry and logout');
  const first = await validLogin(); cookie = await validLogin();
  const replacement = randomBytes(24).toString('hex');
  const changed = await submit('/settings?s=account',cookie,'name="current"',{current:password,next:replacement,confirm:replacement});
  assert.match(changed.headers.get('location'),/changed=1/);
  assert.equal(await count('sila_private.sessions'),0);
  assert.equal(await settings(first),false);
  assert.match((await signIn('owner',password)).headers.get('location'),/error=credentials/);
  cookie = await validLogin(replacement);
  console.log('PASS password change revoked all sessions and previous credential');
  const peerPass=randomBytes(24).toString('hex');
  const peerHash=salt+':'+scryptSync(peerPass,salt,64).toString('hex');
  await client.query(`insert into users(id,username,name,initial,created_at,password_hash) values('peer','peer','Peer','P','2026-01-01',$1)`,[peerHash]);
  const peer=(await signIn('peer',peerPass)).headers.getSetCookie().find(c=>c.startsWith('sila_session=')).split(';')[0];
  await client.query(`insert into messages(id,from_id,to_id,body,created_at) values ('m1','owner','demo','owner-only-marker','2026-01-01'),('m2','peer','demo','peer-only-marker','2026-01-01')`);
  for(const [jar,mine,theirs] of [[cookie,'owner-only-marker','peer-only-marker'],[peer,'peer-only-marker','owner-only-marker']]) {
    for(const route of ['/chat','/chat/demo']) {
      const res=await get(route,jar); assert.equal(res.status,200);
      const body=await res.text(); assert.ok(body.includes(mine)); assert.ok(!body.includes(theirs));
    }
  }
  console.log('PASS independent credential logins, two isolated chat inboxes and threads');
  await client.query(`insert into projects(id,slug,author_id,title,tagline,category,published_at,updated_at)
    values('project','qa-project','owner','QA','QA','QA','2026-01-01','2026-01-01')`);
  const projectForm = (proof) => submit('/p/qa-project',cookie,'name="password"',{slug:'qa-project',password:proof});
  await client.query(`update users set visibility='private' where id='owner'; update projects set title='qa-private-project-marker'`);
  await client.query('update projects set cover_url=$1',[`/uploads/${mediaName}`]);
  for(const [jar,allowed] of [[cookie,true],[peer,false],['',false]]) {
    const res=await get('/p/qa-project',jar); assert.equal(res.status,200);
    assert.equal((await res.text()).includes('qa-private-project-marker'),allowed);
    const media=await get(`/uploads/${mediaName}`,jar); assert.equal(media.status,allowed?200:404);
    if(allowed) {assert.match(media.headers.get('cache-control'),/no-store/); assert.equal(await media.text(),'synthetic media fixture');}
  }
  await client.query(`update users set visibility='followers' where id='owner'; insert into follows values('peer','owner','2026-01-01')`);
  assert.ok((await (await get('/p/qa-project',peer)).text()).includes('qa-private-project-marker'));
  assert.equal((await get(`/uploads/${mediaName}`,peer)).status,200);
  await submit('/settings',peer,'ออกจากระบบ',{});
  console.log('PASS private project metadata, details and legacy upload restricted; follower access allowed');
  assert.equal((await projectForm('incorrect')).headers.get('location'),'/p/qa-project?error=wrongpass');
  assert.equal(await count('projects'),1);
  assert.equal((await projectForm(replacement)).headers.get('location'),'/u/owner');
  assert.equal(await count('projects'),0);
  console.log('PASS owner project deletion required fresh current password');
  for(const proof of [undefined,'incorrect']) {
    const fields = {confirm:'owner'};
    if(proof) fields.password=proof;
    const r=await submit('/settings?s=danger',cookie,'class="danger-form"',fields);
    assert.equal(r.headers.get('location'),'/settings?s=danger&error=wrongpass');
    assert.equal(await count('users'),4);
  }
  const deleted=await submit('/settings?s=danger',cookie,'class="danger-form"',{confirm:'owner',password:replacement});
  assert.equal(deleted.headers.get('location'),'/');
  assert.deepEqual((await client.query('select id from users order by id')).rows.map(r=>r.id),['banned','demo','peer']);
  assert.equal(await count('sila_private.sessions'),0);
  console.log('PASS deletion required fresh current password and removed only the synthetic owner');
} finally {
  if(server && server.exitCode===null) { const stopped=once(server,'exit'); server.kill(); await stopped; }
  if(createdMedia) await unlink(filePath);
  await client.end(); await cluster.stop();
}
