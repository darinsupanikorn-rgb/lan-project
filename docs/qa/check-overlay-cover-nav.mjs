import fs from 'node:fs';
const target = await (await fetch('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let id = 0;
const pending = new Map(), errors = [], results = [];
socket.onmessage = event => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.reject(Error(m.error.message)); else p.resolve(m.result); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);
};
function send(method, params = {}) { return new Promise((resolve, reject) => { const key = ++id; pending.set(key, { resolve, reject }); socket.send(JSON.stringify({ id: key, method, params })); }); }
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.text); return r.result.value; }
async function ready(selector) {
  for (let i = 0; i < 60; i++) { if (await evaluate(`document.readyState==='complete' && !!document.querySelector(${JSON.stringify(selector)})`)) { await evaluate('document.fonts.ready.then(()=>true)'); return; } await new Promise(r => setTimeout(r, 200)); }
  throw Error('Not ready: ' + selector);
}
async function click(selector) {
  const point = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...point });
  await send('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...point });
  await new Promise(r => setTimeout(r, 300));
}
try {
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('silanakhon-splash','1')" });
  for (const width of [360, 390, 768, 1024, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 700 });
    await send('Page.navigate', { url: 'http://localhost:3000/' }); await ready('.hero-navigation');
    await new Promise(r => setTimeout(r, 600));
    for (const theme of ['light', 'dark']) {
      await evaluate(`document.documentElement.dataset.theme='${theme}'`);
      const count = await evaluate("document.querySelectorAll('.hero-dot').length");
      for (let slide = 0; slide < count; slide++) {
        const state = await evaluate(`(()=>{const hero=document.querySelector('.featured-project .hero').getBoundingClientRect(),nav=document.querySelector('.hero-navigation').getBoundingClientRect(),copy=[...document.querySelectorAll('.featured-copy h1,.featured-copy .what,.featured-copy .actions')].map(e=>e.getBoundingClientRect());return {overflow:document.documentElement.scrollWidth>innerWidth,inside:nav.top>=hero.top&&nav.bottom<=hero.bottom,clear:copy.every(r=>r.bottom<=nav.top),icons:document.querySelectorAll('.topbar .nav a > svg').length,title:document.querySelector('.hero h1').textContent}})()`);
        if (state.overflow || !state.inside || !state.clear || state.icons !== 4) throw Error(JSON.stringify({ width, theme, slide, ...state }));
        results.push({ width, theme, slide, ...state });
        await click('.hero-arrow.right');
        if (count > 1 && await evaluate("document.querySelector('.hero h1').textContent") === state.title) throw Error('Arrow did not change slide');
      }
      await click('.hero-dot:last-child');
      if (!await evaluate("document.querySelector('.hero-dot:last-child').getAttribute('aria-pressed')==='true'")) throw Error('Dot click failed');
      await evaluate("window.scrollTo({top:0,behavior:'instant'})");
      const heroShot = await send('Page.captureScreenshot', { format:'png' });
      fs.writeFileSync(`docs/qa/hero-overlay-${width}-${theme}.png`, Buffer.from(heroShot.data, 'base64'));
    }
    for (const path of ['/u/kant', '/u/solodev']) {
      await send('Page.navigate', { url: 'http://localhost:3000' + path }); await ready('.profile-summary');
      // Existing accounts have no cover. Exercise the conditional layout in the
      // browser only, without changing any account or database value.
      const fixture = await evaluate(`(()=>{if(document.querySelector('.profile-cover-media'))return false;const intro=document.querySelector('.profile-intro');intro.classList.add('has-cover');const cover=document.createElement('div');cover.className='profile-cover-media';cover.dataset.qaFixture='true';cover.style.background='linear-gradient(120deg,#21486b,#718e7a)';intro.prepend(cover);return true})()`);
      const state = await evaluate(`(()=>{const cover=document.querySelector('.profile-cover-media'),summary=document.querySelector('.profile-summary').getBoundingClientRect(),r=cover?.getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,hasCover:!!cover,above:!r||r.bottom<=summary.top,height:r?.height,icons:document.querySelectorAll('.topbar .nav a > svg').length}})()`);
      if (state.overflow || !state.above || state.icons !== 4 || (state.hasCover && state.height > (width < 700 ? 120 : 180))) throw Error(JSON.stringify({ width, path, ...state }));
      results.push({ width, path, fixture, ...state });
    }
    const shot = await send('Page.captureScreenshot', { format:'png' });
    fs.writeFileSync(`docs/qa/profile-banner-${width}.png`, Buffer.from(shot.data, 'base64'));
  }
  if (!results.some(r => r.hasCover)) throw Error('No profile cover exercised');
  if (errors.length) { fs.writeFileSync('docs/qa/overlay-cover-nav-errors.json', JSON.stringify(errors, null, 2)); throw Error(JSON.stringify(errors)); }
  fs.writeFileSync('docs/qa/overlay-cover-nav-results.json', JSON.stringify({ status:'verified', checkedAt:new Date().toISOString(), results, errors }, null, 2));
  console.log(JSON.stringify({ status:'verified', checks:results.length, errors }));
} finally { socket.close(); await fetch('http://127.0.0.1:9222/json/close/' + target.id); }
