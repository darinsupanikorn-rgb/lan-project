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
 for(const width of [360,390,768,1440,1920]) {
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<700});
  await send('Page.navigate',{url:'http://localhost:3000/'});await ready('.category-pages button');
  await evaluate("document.querySelector('.category-gallery').scrollIntoView({block:'center',behavior:'instant'})");
  await new Promise(r=>setTimeout(r,800));
  const initial=await evaluate("({overflow:document.documentElement.scrollWidth,tiles:document.querySelectorAll('.category-tile').length,pages:document.querySelectorAll('.category-pages button').length,previousDisabled:document.querySelector('.category-prev').disabled,broken:[...document.querySelectorAll('.category-tile img')].filter(i=>i.complete&&!i.naturalWidth).length})");
  if(initial.overflow>width||initial.tiles!==8||initial.pages<2||!initial.previousDisabled||initial.broken)throw Error(JSON.stringify({width,initial}));
  await click('.category-next');
  const advanced=await evaluate("document.querySelector('.category-track').scrollLeft > 0 && !document.querySelector('.category-prev').disabled");
  if(!advanced)throw Error('Next failed '+width);
  await click('.category-pages button:last-child');
  const last=await evaluate("(()=>{const t=document.querySelector('.category-track');return {end:Math.abs(t.scrollWidth-t.clientWidth-t.scrollLeft)<3,disabled:document.querySelector('.category-next').disabled}})()");
  if(!last.end||!last.disabled)throw Error('Last page failed '+width+' '+JSON.stringify(last));
  await click('.category-pages button:first-child');
  const reset=await evaluate("document.querySelector('.category-track').scrollLeft < 3");
  if(!reset)throw Error('First page failed');
  results.push({width,...initial,next:advanced,last,reset});
 }
 await click('.category-tile');
 const destination=await evaluate("decodeURIComponent(location.pathname)");
 if(!destination.startsWith('/c/'))throw Error('Category navigation failed');
 if(errors.length)throw Error(errors.join(', '));
 fs.writeFileSync('docs/qa/category-results.json',JSON.stringify({status:'verified',checkedAt:new Date().toISOString(),results,destination,errors},null,2));
 console.log(JSON.stringify({status:'verified',results,destination,errors},null,2));
} finally {socket.close();await fetch('http://127.0.0.1:9222/json/close/'+target.id);}
