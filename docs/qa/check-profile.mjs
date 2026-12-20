import fs from 'node:fs';
const target = await (await fetch('http://127.0.0.1:9222/json/new?about:blank', {method:'PUT'})).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, {once:true}));
let id=0; const pending=new Map(); const errors=[];
socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.id){const request=pending.get(message.id);if(request){pending.delete(message.id);if(message.error)request.reject(new Error(message.error.message));else request.resolve(message.result);}}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text);};
function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}));});}
async function evaluate(expression){const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.text);return result.result.value;}
async function ready(selector){for(let i=0;i<60;i++){if(await evaluate(`document.readyState === 'complete' && Boolean(document.querySelector(${JSON.stringify(selector)}))`))return;await new Promise(r=>setTimeout(r,200));}throw Error('Page not ready: '+selector);}
await send('Page.enable');await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:"sessionStorage.setItem('silanakhon-splash','1')"});
const results=[];

async function click(selector) {
 const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
}
try {
 for(const width of [360,390,768,1440]) {
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<700});
  for(const path of ['/u/kant','/u/solodev','/u/kant?tab=credit','/u/kant?tab=about']) {
   await send('Page.navigate',{url:'http://localhost:3000'+path});await ready('.profile-intro');
   await evaluate('document.fonts.ready');await new Promise(r=>setTimeout(r,400));
   const state=await evaluate(`(()=>{const p=document.querySelector('.profile-clean'),avatar=p.querySelector('.avatar'),actions=p.querySelector('.prof-actions');return {scrollWidth:document.documentElement.scrollWidth,avatar:avatar.getBoundingClientRect().width,stats:p.querySelectorAll('.stats > *').length,icons:p.querySelectorAll('.profile-tab-icon').length,stars:p.querySelectorAll('.trust-row').length,actionWidths:[...actions.children].map(e=>e.getBoundingClientRect().width),cards:p.querySelectorAll('.project-card').length,brokenImages:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).length}})()`);
   if(state.scrollWidth>width || state.brokenImages || state.stats!==3 || state.icons!==4 || state.stars!==(path.includes('credit')?1:0))throw Error(JSON.stringify({path,width,...state}));
   results.push({path,width,...state});
  }
 }
 await click('.profile-tabs a[href$="tab=credit"]');await ready('#credit');
 if(!await evaluate("!!document.querySelector('#credit .trust-row')"))throw Error('Credit navigation');
 results.push({interaction:'credit-tab',passed:true});
 const username=process.env.SILA_QA_USERNAME, password=process.env.SILA_QA_PASSWORD;
 if(!username || !password)throw Error('Configure synthetic QA account credentials before running owner-profile checks');
 const ownPath='/u/'+encodeURIComponent(username);
 await send('Page.navigate',{url:'http://localhost:3000/login?next='+encodeURIComponent(ownPath)});await ready('input[name=password]');
 await evaluate(`document.querySelector('[name=username]').value=${JSON.stringify(username)};document.querySelector('[name=password]').value=${JSON.stringify(password)}`);
 await click('form:has(input[name=password]) button[type=submit]');
 try { await ready('.profile-settings'); } catch (error) { console.log(await evaluate("({url:location.pathname+location.search,text:document.querySelector('main')?.innerText.slice(0,700)})")); throw error; }
 const owner=await evaluate("({settings:document.querySelector('.profile-settings')?.getAttribute('href'),actions:[...document.querySelectorAll('.prof-actions a')].map(e=>({text:e.textContent,href:e.getAttribute('href')}))})");
 if(owner.settings!=='/settings'||!owner.actions.some(a=>a.href==='/new'))throw Error('Owner actions');
 results.push({interaction:'owner-profile',path:ownPath,...owner});
 await evaluate("document.documentElement.dataset.theme='dark'");
 results.push({theme:'dark',colors:await evaluate("({background:getComputedStyle(document.body).backgroundColor,text:getComputedStyle(document.body).color})")});
 if(errors.length)throw Error(errors.join(', '));
 fs.writeFileSync('docs/qa/profile-results.json',JSON.stringify({status:'verified',checkedAt:new Date().toISOString(),errors,results},null,2));
 console.log(JSON.stringify({status:'verified',viewports:4,pageChecks:16,interactions:results.filter(r=>r.interaction),errors},null,2));
} finally {
 await send('Network.deleteCookies',{name:'sila_session',url:'http://localhost:3000'});
 socket.close();await fetch('http://127.0.0.1:9222/json/close/'+target.id);
}
