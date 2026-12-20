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
 await new Promise(r=>setTimeout(r,700));
}

try {
 for(const width of [360,390,768,1440]) {
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<700});
  await send('Page.navigate',{url:'http://localhost:3000/'});await ready('.hero-navigation');
  await evaluate('document.fonts.ready');await new Promise(r=>setTimeout(r,600));
  for(const theme of ['light','dark']) {
   await evaluate(`document.documentElement.dataset.theme='${theme}'`);
   const state=await evaluate(`(()=>{const nav=document.querySelector('.hero-navigation').getBoundingClientRect(),hero=document.querySelector('.featured-project .hero').getBoundingClientRect(),g=document.querySelector('.game-strip');return {overflow:document.documentElement.scrollWidth,navBelow:nav.top>=hero.bottom-1,eyebrow:!!document.querySelector('.featured-project .eyebrow'),chipFont:parseFloat(getComputedStyle(document.querySelector('.q-chip')).fontSize),gameIcon:!!g.querySelector('svg'),gameBorder:getComputedStyle(g).borderLeftWidth,gameBackground:getComputedStyle(g).backgroundImage}})()`);
   if(state.overflow>width||!state.navBelow||state.eyebrow||state.chipFont<15||!state.gameIcon||state.gameBorder!=='4px')throw Error(JSON.stringify({width,theme,...state}));
   results.push({width,theme,...state});
  }
  const before=await evaluate("document.querySelector('.hero h1').textContent");await click('.hero-arrow.right');
  const after=await evaluate("document.querySelector('.hero h1').textContent");if(before===after)throw Error('Arrow failed '+width);
 }
 await click('.game-strip a');
 if(!await evaluate("location.pathname==='/game'"))throw Error('Game link failed');
 if(errors.length)throw Error(errors.join(', '));
 fs.writeFileSync('docs/qa/home-fixes-results.json',JSON.stringify({status:'verified',checkedAt:new Date().toISOString(),results,errors},null,2));
 console.log(JSON.stringify({status:'verified',checks:results.length,arrowClicks:4,gameLink:true,errors}));
} finally {socket.close();await fetch('http://127.0.0.1:9222/json/close/'+target.id);}
