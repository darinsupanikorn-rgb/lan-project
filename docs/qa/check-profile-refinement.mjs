import fs from 'node:fs';
const target = await (await fetch('http://127.0.0.1:9222/json/new?about:blank', {method:'PUT'})).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => socket.addEventListener('open', r, {once:true}));
let id=0; const pending=new Map(), results=[], errors=[];
socket.onmessage=e=>{const m=JSON.parse(e.data); if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);};
const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}));});
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
async function ready(){for(let n=0;n<80;n++){if(await evaluate("document.readyState==='complete'&&!!document.querySelector('.profile-summary')")){await evaluate('document.fonts.ready.then(()=>true)');return;}await new Promise(r=>setTimeout(r,150));}throw Error('Profile not ready');}
try {
  await send('Page.enable');await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"sessionStorage.setItem('silanakhon-splash','1')"});
  for(const width of [360,390,768,1187,1440]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:743,deviceScaleFactor:1,mobile:width<700});
    for(const theme of ['light','dark']){
      await send('Page.navigate',{url:'http://localhost:3000/u/solodev'});await ready();
      await evaluate(`document.documentElement.dataset.theme='${theme}'`);
      for(const cover of [true]){
        await evaluate(`Promise.all([...document.querySelectorAll('.profile-cover-media img')].map(img=>img.decode())).then(()=>true)`);
        const edgeCheck=await evaluate(`(()=>{const media=document.querySelector('.profile-cover-media'),image=media?.querySelector('img');return {count:document.querySelectorAll('.profile-cover-media').length,fixture:!!document.querySelector('[data-qa-fixture]'),after:media?getComputedStyle(media,'::after').content:null,afterBackground:media?getComputedStyle(media,'::after').backgroundImage:null,filter:image?getComputedStyle(image).filter:null,mask:image?getComputedStyle(image).maskImage:null,loaded:!!image&&image.naturalWidth>0}})()`);
        if(edgeCheck.count!==1||edgeCheck.fixture||edgeCheck.after!=='none'||edgeCheck.afterBackground!=='none'||edgeCheck.filter!=='none'||!edgeCheck.loaded||!edgeCheck.mask.includes('linear-gradient'))throw Error(JSON.stringify(edgeCheck));
        await evaluate("window.scrollTo({top:0,behavior:'instant'})");
        const state=await evaluate(`(()=>{const rect=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom}};return {overflow:document.documentElement.scrollWidth>innerWidth,main:rect('.profile-clean'),cover:rect('.profile-cover-media'),summary:rect('.profile-summary'),avatar:rect('.prof-head .avatar'),name:rect('.name-row'),stats:rect('.profile-clean .stats'),bio:rect('.profile-clean .bio'),actions:rect('.prof-actions'),tabs:rect('.profile-tabs'),projects:rect('#projects'),columns:getComputedStyle(document.querySelector('#projects .grid')).gridTemplateColumns,mask:document.querySelector('.profile-cover-media img')?getComputedStyle(document.querySelector('.profile-cover-media img')).maskImage:null,bg:getComputedStyle(document.body).backgroundColor,editHit:!document.querySelector('.cover-edit')||(()=>{const e=document.querySelector('.cover-edit'),r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e})()}})()`);
        if(state.overflow||!state.editHit||state.actions.y<state.bio.bottom|| (cover&&(state.cover.y!==state.main.y||state.cover.width!==state.main.width||state.name.y<state.cover.bottom-25)))throw Error(JSON.stringify({width,theme,cover,state}));
        results.push({width,theme,source:'actual-account-cover',fixture:false,edgeCheck,...state});
        const shot=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(`docs/qa/profile-bottom-fade-${width}-${theme}-actual-cover.png`,Buffer.from(shot.data,'base64'));
      }
    }
  }
  fs.writeFileSync('docs/qa/profile-refinement-results.json',JSON.stringify({status:errors.length?'failed':'passed',checkedAt:new Date().toISOString(),scope:'Actual uploaded cover only; exactly one cover. No fixtures or account mutations. Earlier cover-fixture/no-cover screenshots are superseded and incorrectly labeled.',results,errors},null,2));
  if(errors.length)throw Error(JSON.stringify(errors));
  console.log(JSON.stringify({status:'passed',checks:results.length,errors}));
}finally{socket.close();await fetch('http://127.0.0.1:9222/json/close/'+target.id);}
