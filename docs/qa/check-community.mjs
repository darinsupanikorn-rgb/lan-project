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
try {
for(const width of [360,390,1440]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<700});
 for(const [path,selector] of [['/','.featured-project'],['/u/kant','.profile-clean'],['/u/kant?tab=credit','#credit'],['/u/kant?tab=about','#about'],['/u/solodev','.profile-clean'],['/apps','.project-card']]){
  await send('Page.navigate',{url:'http://localhost:3000'+path});await ready(selector);
  await evaluate('document.fonts.ready');
  await new Promise(r=>setTimeout(r,250));
  const state=await evaluate(`(()=>{const p=document.querySelector('.profile-clean');return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,heading:document.querySelector('main h1')?.textContent,stars:document.querySelectorAll('.trust-row').length,cover:!!p?.querySelector('.prof-cover'),cards:document.querySelectorAll('.project-card').length,brokenImages:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.getAttribute('src')),profileFont:p?getComputedStyle(p.querySelector('h1')).fontSize:null,avatarWidth:p?.querySelector('.avatar')?.getBoundingClientRect().width,visibleOverflow:[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>${width}+1&&!e.closest('.h-track,.category-browse')}).slice(0,5).map(e=>e.className)}})()`);
  if(state.scrollWidth>width)throw Error('Horizontal overflow '+path+' '+JSON.stringify(state));
  if(state.brokenImages.length)throw Error('Broken images '+JSON.stringify(state.brokenImages));
  results.push({path,width,...state});
  if(path==='/'){
   const before=await evaluate("document.querySelector('.featured-copy h1').textContent");
   const point=await evaluate("(()=>{const r=document.querySelector('[aria-label=\"ผลงานถัดไป\"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
   await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
   await new Promise(r=>setTimeout(r,400));
   const after=await evaluate("document.querySelector('.featured-copy h1').textContent");
   if(before===after)throw Error('Featured next did not change project');
   results.push({width,interaction:'featured-next',passed:before!==after});
  }
 }
}
await send('Page.navigate',{url:'http://localhost:3000/u/kant'});await ready('.profile-clean');
async function click(selector){const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});}
await click('.profile-tabs a[href$="tab=credit"]');await ready('#credit');
results.push({interaction:'credit-tab',passed:await evaluate("!!document.querySelector('#credit .trust-row') && document.querySelector('.profile-tabs a[aria-current=page]').textContent.includes('เครดิต')")});
await send('Page.navigate',{url:'http://localhost:3000/'});await ready('.hero-search');
await click('.hero-search input');await send('Input.insertText',{text:'Math Battle'});await click('.hero-search button');await ready('main');
for(let i=0;i<50;i++){if(await evaluate("location.pathname === '/search'"))break;await new Promise(r=>setTimeout(r,200));}
const searchPassed=await evaluate("location.pathname === '/search' && new URLSearchParams(location.search).get('q') === 'Math Battle'");
if(!searchPassed)throw Error('Search navigation failed');results.push({interaction:'search-submit',passed:searchPassed});
await evaluate("document.documentElement.dataset.theme='dark'");
results.push({theme:'dark',colors:await evaluate("({background:getComputedStyle(document.body).backgroundColor,text:getComputedStyle(document.body).color})")});
if(errors.length)throw Error('Browser exceptions: '+errors.join(', '));
fs.writeFileSync('docs/qa/community-results.json',JSON.stringify({status:'verified',checkedAt:new Date().toISOString(),errors,results},null,2));
console.log(JSON.stringify({status:'verified',pages:18,carouselClicks:3,browserExceptions:errors.length,results},null,2));
}finally{socket.close();await fetch('http://127.0.0.1:9222/json/close/'+target.id);}
