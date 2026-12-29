/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-unused-expressions */
(() => {
"use strict";
/* ---------- constants ---------- */
const STATUSES = [
  {id:"idea", label:"ไอเดีย"},
  {id:"writing", label:"กำลังเขียน"},
  {id:"ready", label:"พร้อมถ่าย"},
  {id:"shot", label:"ถ่ายแล้ว"}
];
const PLATFORMS = ["TikTok","Reels","Shorts","ทุกแพลตฟอร์ม"];
const TARGETS = [15,30,45,60,90];
const PACES = [{id:"slow",label:"ช้า",th:9,en:2.2},{id:"normal",label:"ปกติ",th:11.5,en:2.6},{id:"fast",label:"เร็ว",th:14,en:3.1}];
const SEG_COLORS = ["#f3b54a","#7ea6ff","#52c9a7","#c79bff","#ff8f6b","#5fd0e6","#e6d36a","#ff7eb6"];

const TEMPLATES = [
  {id:"hvc", name:"Hook → เนื้อหา → CTA", target:30, desc:"โครงพื้นฐานที่ใช้ได้กับเกือบทุกเรื่อง ดึงให้หยุด ให้คุณค่า แล้วบอกให้ทำอะไรต่อ",
    sections:[["Hook",3,"ประโยคแรกที่ทำให้คนหยุดเลื่อน พูดถึงผลลัพธ์หรือความสงสัย"],["เนื้อหาหลัก",22,"ให้คุณค่าที่สัญญาไว้ใน Hook ให้ครบ กระชับ ไม่อ้อม"],["CTA",5,"บอกสิ่งเดียวที่อยากให้คนดูทำ เช่น กดติดตาม เซฟไว้ คอมเมนต์"]]},
  {id:"ps", name:"ปัญหา → ทางแก้", target:30, desc:"เปิดด้วยปัญหาที่คนดูเจอจริง ขยายความรู้สึก แล้วเสนอวิธีแก้",
    sections:[["Hook: ปัญหา",3,"ชี้ปัญหาที่คนดูเจอในประโยคเดียว"],["ขยายปัญหา",6,"ทำให้รู้สึกว่าใช่ เราเองก็เป็น"],["ทางแก้",14,"วิธีแก้ที่ทำตามได้ทันที"],["ผลลัพธ์",4,"ทำแล้วจะได้อะไร"],["CTA",3,"สิ่งที่อยากให้ทำต่อ"]]},
  {id:"list", name:"ลิสต์ 3 ข้อ", target:30, desc:"“3 อย่างที่…” ดูง่าย จำง่าย คนชอบเซฟ",
    sections:[["Hook",3,"บอกว่าจะมีกี่ข้อ และได้อะไร"],["ข้อ 1",7,"ข้อที่แรงที่สุดหรือคาดไม่ถึงที่สุด"],["ข้อ 2",7,""],["ข้อ 3",7,""],["ปิด + CTA",5,"สรุปหนึ่งประโยค แล้วชวนเซฟหรือติดตาม"]]},
  {id:"story", name:"Storytime", target:45, desc:"เล่าเรื่องจริง เปิดด้วยตอนจบหรือจุดพีค แล้วย้อนเล่า",
    sections:[["Hook: ตอนพีค",3,"เปิดด้วยประโยคจากจุดที่น่าตื่นเต้นที่สุด"],["ปูเรื่อง",10,"ใคร ที่ไหน เกิดอะไรขึ้นก่อน"],["จุดพลิก",15,"สิ่งที่ทำให้เรื่องเปลี่ยน"],["บทเรียน",10,"ได้เรียนรู้อะไร คนดูเอาไปใช้ยังไง"],["CTA",4,""]]},
  {id:"tut", name:"สอนทีละขั้น", target:45, desc:"How-to ที่โชว์ผลลัพธ์ก่อน แล้วสอนตามลำดับ",
    sections:[["Hook: โชว์ผลลัพธ์",3,"ให้เห็นผลงานสุดท้ายก่อน"],["สิ่งที่ต้องมี",5,"อุปกรณ์หรือสิ่งที่ต้องเตรียม"],["ขั้นที่ 1",9,""],["ขั้นที่ 2",9,""],["ขั้นที่ 3",9,""],["CTA",5,"ชวนลองทำแล้วแท็กมา"]]},
  {id:"review", name:"รีวิวสินค้า", target:60, desc:"รีวิวแบบน่าเชื่อถือ บอกทั้งข้อดีและข้อสังเกต",
    sections:[["Hook",3,"ความเห็นตรงๆ หนึ่งประโยค หรือคำถามที่คนสงสัย"],["แนะนำสินค้า",7,"คืออะไร ราคาเท่าไหร่"],["ข้อดี",18,"2–3 ข้อ พร้อมโชว์ให้เห็นจริง"],["ข้อสังเกต",12,"สิ่งที่ควรรู้ก่อนซื้อ"],["เหมาะกับใคร",12,"ใครควรซื้อ ใครไม่ควร"],["CTA",5,""]]},
  {id:"ba", name:"ก่อน / หลัง", target:30, desc:"โชว์การเปลี่ยนแปลง เหมาะกับแต่งห้อง แต่งหน้า ฟิตเนส ฯลฯ",
    sections:[["Hook: ภาพหลัง",3,"โชว์ผลลัพธ์ก่อนเลย"],["ภาพก่อน",5,"ย้อนกลับไปจุดเริ่มต้น"],["สิ่งที่ทำ",15,"เปลี่ยนอะไร ใช้อะไร ใช้เวลาเท่าไหร่"],["เผยอีกครั้ง + CTA",7,""]]},
  {id:"pov", name:"POV / สเก็ตช์", target:30, desc:"บทละครสั้นแบบ POV มีตัวละครและมุกปิด",
    sections:[["ข้อความ POV",2,"ข้อความบนจอที่ตั้งสถานการณ์"],["ฉาก 1",9,"บทพูดหรือการกระทำ"],["ฉาก 2",9,""],["มุกปิด",7,"จุดหักมุมหรือมุกที่คนดูจะแชร์"]]},
  {id:"blank", name:"เริ่มจากว่าง", target:30, desc:"มีหนึ่งช่วง เพิ่มช่วงเองได้ตามต้องการ",
    sections:[["Hook",3,""]]}
];

const HOOKS = [
  "หยุดทำ <em>___</em> ถ้ายังไม่รู้เรื่องนี้",
  "<em>3</em> อย่างที่ <em>___</em> ไม่เคยบอกคุณ",
  "ฉันลอง <em>___</em> มา 30 วัน นี่คือสิ่งที่เกิดขึ้น",
  "นี่คือเหตุผลที่ <em>___</em> ของคุณไม่เวิร์ก",
  "อย่าเพิ่งซื้อ <em>___</em> จนกว่าจะดูคลิปนี้",
  "ถ้าคุณเป็น <em>___</em> คลิปนี้สำหรับคุณ",
  "เคล็ดลับ <em>___</em> ที่ใช้เวลาไม่ถึง 10 วินาที",
  "ทุกคนทำ <em>___</em> ผิดหมด ทำแบบนี้แทน",
  "POV: <em>___</em>",
  "ไม่มีใครพูดถึงข้อเสียของ <em>___</em> เลย"
];

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = sec => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec/60) + ":" + String(sec%60).padStart(2,"0"); };
const fmt1 = sec => sec < 10 ? sec.toFixed(1) + " วิ" : Math.round(sec) + " วิ";
function toast(msg, action){ const t=$("#toast"); t.textContent=msg;
  if(action){ const b=document.createElement("button"); b.textContent=action.label; b.onclick=()=>{ t.hidden=true; action.fn(); }; t.appendChild(b); }
  t.hidden=false; clearTimeout(toast._t); toast._t=setTimeout(()=>t.hidden=true, action?5000:1800); }
function relTime(ts){
  if(!ts) return ""; const d=(Date.now()-ts)/1000;
  if(d<60) return "เมื่อสักครู่"; if(d<3600) return Math.floor(d/60)+" นาทีที่แล้ว";
  if(d<86400) return Math.floor(d/3600)+" ชม.ที่แล้ว"; if(d<86400*7) return Math.floor(d/86400)+" วันที่แล้ว";
  return new Date(ts).toLocaleDateString("th-TH",{day:"numeric",month:"short"});
}

/* Speaking time: Thai base characters (vowel/tone marks excluded) per second + Latin words per second + pauses at line breaks */
const THAI_BASE = /[ก-ะาำเ-ๆ๏-๛]/g;
function estSeconds(text, pace){
  if(!text || !text.trim()) return 0;
  const p = PACES.find(x=>x.id===pace) || PACES[1];
  const thai = (text.match(THAI_BASE) || []).length;
  const latin = (text.replace(/[฀-๿]/g," ").match(/[A-Za-z0-9]+/g) || []).length;
  const breaks = (text.trim().match(/\n+/g) || []).length;
  const pauses = (text.match(/[.!?…]/g) || []).length;
  return thai/p.th + latin/p.en + breaks*0.35 + pauses*0.2;
}

function fromTemplate(t){
  const now = Date.now();
  return { id: uid(), title: "", platform:"TikTok", target:t.target, pace:"normal", status:"idea", template:t.id,
    sections: t.sections.map(([label,sec,hint])=>({id:uid(), label, sec, hint, text:"", visual:""})),
    createdAt: now, updatedAt: now };
}
function exampleScript(){
  const s = fromTemplate(TEMPLATES[2]);
  s.title = "3 แอปจดโน้ตที่ทำให้อ่านหนังสือรู้เรื่องขึ้น";
  s.status = "writing"; s.example = true;
  const fill = [
    ["ถ้าคุณจดโน้ตเยอะแต่จำอะไรไม่ได้ ลองสามแอปนี้","ถือโทรศัพท์โชว์หน้าจอแอป ข้อความบนจอ: จดเยอะแต่จำไม่ได้?"],
    ["แอปแรก Notion ทำสรุปเป็นตารางได้ ทวนก่อนสอบง่ายมาก","อัดหน้าจอ Notion ตอนสร้างตาราง"],
    ["แอปที่สอง Anki ทำแฟลชการ์ด แล้วมันจะเตือนให้ทวนตอนที่เรากำลังจะลืม","ซูมไปที่ปุ่ม Again / Good"],
    ["แอปที่สาม GoodNotes เขียนด้วยมือบนไอแพด แต่ค้นหาลายมือได้","โชว์การค้นหาคำในลายมือ"],
    ["เซฟคลิปนี้ไว้ แล้วคอมเมนต์ว่าใช้แอปไหนอยู่","ข้อความบนจอ: เซฟไว้ก่อนสอบ"]
  ];
  s.sections.forEach((sec,i)=>{ sec.text = fill[i][0]; sec.visual = fill[i][1]; });
  return s;
}

/* ---------- state ---------- */
const state = {
  scripts: {},          // id -> script
  activeId: null,
  filter: "all",
  query: "",
  loaded: false,
  mode: "connecting",   // connecting | cloud | local | offline
  confirmDelete: false
};
const pending = {};     // id -> true while edits not yet written

/* ---------- storage ---------- */
const LS_KEY = "hookstudio.scripts.v1";
const store = {
  col: null,
  writing: {},          // id -> promise chain
  timers: {},
  async init(){
    const c = window.claude;
    if(!c || typeof c.use !== "function"){ this.useLocal(); return; }
    let db=null, user=null;
    try { [db,user] = await Promise.all([c.use("db"), c.use("user")]); } catch(e) {}
    let id = null;
    try { id = user ? await user.id() : null; } catch(e) {}
    if(!db || !id){ this.useLocal(); return; }
    this.col = db.collection("data/users/" + id);
    const timer = setTimeout(()=>{ if(!state.loaded){ state.mode="offline"; renderStoreNote(); } }, 10000);
    this.col.onSnapshot(snap => {
      for(const ch of snap.docChanges()){
        const d = ch.doc;
        if(d.id === PROFILE_ID){ if(ch.type !== "removed" && d.data()) { setProfile(JSON.parse(JSON.stringify(d.data()))); renderAI(); } continue; }
        if(ch.type === "removed"){ if(!pending[d.id]) delete state.scripts[d.id]; continue; }
        if(pending[d.id]) continue;
        const data = d.data(); if(!data) continue;
        state.scripts[d.id] = Object.assign(JSON.parse(JSON.stringify(data)), {id:d.id});
        if(d.id === state.activeId && !editorFocused()) renderEditor();
      }
      if(!snap.metadata.fromCache){ clearTimeout(timer); if(!state.loaded){ state.loaded=true; state.mode="cloud"; afterLoad(); } else { state.mode="cloud"; } }
      renderList(); renderStoreNote();
    }, err => { clearTimeout(timer); state.mode="offline"; renderStoreNote(); if(!state.loaded){ state.loaded=true; afterLoad(); } });
  },
  useLocal(){
    state.mode = "local"; loadLocalProfile();
    try { const raw = localStorage.getItem(LS_KEY); if(raw){ const arr = JSON.parse(raw); arr.forEach(s=>state.scripts[s.id]=s); } } catch(e) {}
    state.loaded = true; afterLoad(); renderStoreNote();
  },
  persistLocal(){
    try { localStorage.setItem(LS_KEY, JSON.stringify(Object.values(state.scripts).filter(s=>!s.example))); } catch(e) {}
  },
  schedule(id){
    pending[id] = true; setSaveState("saving");
    clearTimeout(this.timers[id]);
    this.timers[id] = setTimeout(()=>this.flush(id), 700);
  },
  flush(id){
    clearTimeout(this.timers[id]);
    const s = state.scripts[id]; if(!s || s.example){ delete pending[id]; return Promise.resolve(); }
    if(this.col){
      const body = JSON.parse(JSON.stringify(s)); delete body.id;
      const prev = this.writing[id] || Promise.resolve();
      const p = prev.then(()=>this.col.doc(id).set(body)).then(()=>{
        if(this.writing[id] === p){ delete pending[id]; setSaveState("saved"); }
      }).catch(e=>{
        delete pending[id];
        setSaveState("error", e && e.code === "quota_exceeded" ? "คลังเต็ม ลบบทเก่าบางบทก่อน" : "บันทึกไม่สำเร็จ ลองแก้อีกครั้ง");
      });
      this.writing[id] = p; return p;
    }
    this.persistLocal(); delete pending[id]; setSaveState("saved"); return Promise.resolve();
  },
  remove(id){
    clearTimeout(this.timers[id]); delete pending[id];
    if(this.col){ return this.col.doc(id).delete().catch(()=>toast("ลบไม่สำเร็จ")); }
    this.persistLocal(); return Promise.resolve();
  }
};
function editorFocused(){ const a=document.activeElement; return a && $("#editor").contains(a) && a !== document.body; }

function afterLoad(){
  const list = Object.values(state.scripts);
  if(!list.length){ const ex = exampleScript(); state.scripts[ex.id] = ex; }
  if(!state.activeId || !state.scripts[state.activeId]){
    const sorted = Object.values(state.scripts).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
    state.activeId = sorted[0] && sorted[0].id;
  }
  renderAll();
}

/* ---------- mutations ---------- */
function active(){ return state.scripts[state.activeId]; }
function touch(s, structural){
  if(s.example){ delete s.example; }
  s.updatedAt = Date.now();
  if(s.status === "idea" && s.sections.some(x=>x.text.trim())) { s.status = "writing"; const sel=$("#stSel"); if(sel) sel.value="writing"; }
  store.schedule(s.id);
  renderList(); renderSide(); updateSectionTimes();
  if(structural) renderEditor();
}

/* ---------- rendering: library ---------- */
function renderFilters(){
  const all = Object.values(state.scripts);
  const counts = {all: all.length}; STATUSES.forEach(s=>counts[s.id]=all.filter(x=>x.status===s.id).length);
  $("#filters").innerHTML = [{id:"all",label:"ทั้งหมด"}].concat(STATUSES).map(f =>
    `<button class="chip" data-f="${f.id}" aria-pressed="${state.filter===f.id}">${f.label} <b>${counts[f.id]}</b></button>`).join("");
}
function renderList(){
  renderFilters();
  const q = state.query.trim().toLowerCase();
  let list = Object.values(state.scripts)
    .filter(s => state.filter==="all" || s.status===state.filter)
    .filter(s => !q || (s.title + " " + s.sections.map(x=>x.text).join(" ")).toLowerCase().includes(q))
    .sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  const el = $("#libList");
  if(!state.loaded){ el.innerHTML = `<div class="empty">กำลังโหลดคลังบท…</div>`; return; }
  if(!list.length){ el.innerHTML = `<div class="empty">${q||state.filter!=="all" ? "ไม่พบบทที่ตรงกับตัวกรอง" : "ยังไม่มีบท กด “บทใหม่จากเทมเพลต” เพื่อเริ่ม"}</div>`; return; }
  el.innerHTML = list.map(s => {
    const total = s.sections.reduce((t,x)=>t+estSeconds(x.text,s.pace),0);
    const st = STATUSES.find(x=>x.id===s.status) || STATUSES[0];
    const conf = state.confirmRow===s.id ? `<div class="row-confirm"><span>ลบ “${esc(s.title||"ยังไม่มีชื่อบท")}” ถาวร?</span><button class="btn danger sm" data-del-yes="${s.id}">ลบ</button><button class="btn sm" data-del-no>ยกเลิก</button></div>` : "";
    return `<div class="lib-row"><button class="lib-item" data-id="${s.id}" aria-current="${s.id===state.activeId}">
      <span class="t">${esc(s.title || "ยังไม่มีชื่อบท")}</span>
      <span class="m"><span class="status st-${st.id}">${st.label}</span><span class="mono">${fmt(total)} / ${fmt(s.target)}</span>${s.example?'<span class="tag-ex">ตัวอย่าง</span>':`<span>${relTime(s.updatedAt)}</span>`}</span>
    </button><button class="row-del" data-del="${s.id}" title="ลบบทนี้" aria-label="ลบบท ${esc(s.title||"ยังไม่มีชื่อบท")}">✕</button>${conf}</div>`;
  }).join("") + (state.filter==="shot" ? (state.confirmRow==="bulk"
    ? `<div class="row-confirm bulk"><span>ลบบทที่ถ่ายแล้วทั้งหมด ${list.length} บทถาวร?</span><button class="btn danger sm" data-bulk-yes>ลบทั้งหมด</button><button class="btn sm" data-del-no>ยกเลิก</button></div>`
    : `<button class="btn danger sm bulk" data-bulk>ลบบทที่ถ่ายแล้วทั้งหมด (${list.length})</button>`) : "");
}
function deleteScripts(ids){
  ids.forEach(id => { delete state.scripts[id]; store.remove(id); });
  state.confirmRow = null;
  if(!state.scripts[state.activeId]){
    const rest = Object.values(state.scripts).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
    state.activeId = rest[0] ? rest[0].id : null;
  }
  renderAll(); toast(ids.length>1 ? `ลบแล้ว ${ids.length} บท` : "ลบบทแล้ว");
}
function renderStoreNote(){
  const m = {connecting:["","กำลังเชื่อมต่อคลังบท…"], cloud:["ok","บันทึกอัตโนมัติในบัญชีของคุณ"], local:["warn","บันทึกไว้ในเบราว์เซอร์นี้เท่านั้น"], offline:["warn","เชื่อมต่อคลังบทไม่ได้ตอนนี้ ข้อมูลอาจยังไม่ล่าสุด"]}[state.mode];
  $("#storeNote").innerHTML = `<span class="dot ${m[0]}"></span><span>${m[1]}</span>`;
}

/* ---------- rendering: editor ---------- */
function setSaveState(kind, msg){
  const el = $("#saveState"); if(!el) return;
  el.innerHTML = kind==="saving" ? `<span class="dot warn"></span>กำลังบันทึก…` :
                 kind==="error" ? `<span class="dot" style="background:var(--rec)"></span>${esc(msg)}` :
                 `<span class="dot ok"></span>บันทึกแล้ว`;
}
function renderEditor(){
  const s = active(); const ed = $("#editor");
  if(!s){ ed.innerHTML = `<div class="empty" style="margin:20px">เลือกบทจากคลัง หรือสร้างบทใหม่</div>`; return; }
  state.confirmDelete = false;
  ed.innerHTML = `
    <div class="ed-head">
      <input class="title-in" id="titleIn" placeholder="ตั้งชื่อบท เช่น 3 ร้านกาแฟลับย่านอารีย์" value="${esc(s.title)}" aria-label="ชื่อบท">
      <div class="meta-row">
        <label class="field">สถานะ <select id="stSel">${STATUSES.map(x=>`<option value="${x.id}" ${x.id===s.status?"selected":""}>${x.label}</option>`).join("")}</select></label>
        <label class="field">แพลตฟอร์ม <select id="plSel">${PLATFORMS.map(x=>`<option ${x===s.platform?"selected":""}>${x}</option>`).join("")}</select></label>
        <label class="field">ความยาวเป้าหมาย <select id="tgSel">${TARGETS.map(x=>`<option value="${x}" ${x==s.target?"selected":""}>${x} วินาที</option>`).join("")}</select></label>
        <label class="field">จังหวะพูด <select id="pcSel">${PACES.map(x=>`<option value="${x.id}" ${x.id===s.pace?"selected":""}>${x.label}</option>`).join("")}</select></label>
      </div>
      <div class="actions">
        <button class="btn rec" id="tpOpen">▶ โหมดอ่านบท</button>
        <button class="btn" id="pdfBtn">ส่งออก PDF</button>
        <button class="btn" id="copyBtn">คัดลอกบท</button>
        <button class="btn" id="dupBtn">ทำสำเนา</button>
        <span class="spacer"></span>
        <span class="save-state" id="saveState">${s.example?'<span class="dot"></span>ตัวอย่าง · แก้แล้วจะบันทึกเป็นบทของคุณ':'<span class="dot ok"></span>บันทึกแล้ว'}</span>
        <span id="delWrap"><button class="btn danger sm" id="delBtn">ลบบท</button></span>
      </div>
    </div>
    <div class="sections scroll" id="sections">
      ${s.sections.map((x,i)=>sectionHTML(x,i,s.sections.length)).join("")}
      <button class="btn add-sec" id="addSec">+ เพิ่มช่วง</button>
    </div>`;
  ed.querySelectorAll("textarea").forEach(autoGrow);
  updateSectionTimes();
}
function sectionHTML(x,i,n){
  const A = secAIHTML(x);
  return `<div class="sec" data-sid="${x.id}">
    <div class="sec-head">
      <span class="sec-num">${String(i+1).padStart(2,"0")}</span>
      <input class="sec-label" data-k="label" value="${esc(x.label)}" aria-label="ชื่อช่วง">
      <span class="sec-time">เป้า <input type="number" min="1" max="120" data-k="sec" value="${x.sec}" aria-label="วินาทีเป้าหมาย"> วิ <span class="pill" data-est>0 วิ</span></span>
      <button class="icon-btn ai-btn" data-act="ai" title="ให้ AI ช่วยช่วงนี้" aria-label="ให้ AI ช่วยช่วงนี้" ${ai.avail==="yes"?"":"hidden"}>✦</button>
      <button class="icon-btn" data-act="up" ${i===0?"disabled":""} title="เลื่อนขึ้น" aria-label="เลื่อนขึ้น">↑</button>
      <button class="icon-btn" data-act="down" ${i===n-1?"disabled":""} title="เลื่อนลง" aria-label="เลื่อนลง">↓</button>
      <button class="icon-btn" data-act="del" ${n===1?"disabled":""} title="ลบช่วง" aria-label="ลบช่วง">✕</button>
    </div>${A.menu}
    <div class="sec-body">
      <div class="cell"><label for="t-${x.id}">บทพูด</label><textarea class="speak" id="t-${x.id}" data-k="text" placeholder="${esc(x.hint || "พิมพ์สิ่งที่จะพูดในช่วงนี้")}">${esc(x.text)}</textarea></div>
      <div class="cell"><label for="v-${x.id}">ภาพ / ข้อความบนจอ</label><textarea class="visual" id="v-${x.id}" data-k="visual" placeholder="มุมกล้อง, B-roll, ข้อความที่ขึ้นจอ">${esc(x.visual)}</textarea></div>
    </div>${A.box}
  </div>`;
}
function autoGrow(t){ t.style.height="auto"; t.style.height = (t.scrollHeight+2) + "px"; }
function updateSectionTimes(){
  const s = active(); if(!s) return;
  document.querySelectorAll(".sec").forEach(el => {
    const sec = s.sections.find(x=>x.id===el.dataset.sid); if(!sec) return;
    const e = estSeconds(sec.text, s.pace); const pill = el.querySelector("[data-est]");
    pill.textContent = "≈ " + fmt1(e);
    pill.className = "pill " + (e===0 ? "zero" : e > sec.sec*1.15 + 0.5 ? "over" : "ok");
  });
}

/* ---------- rendering: side panel ---------- */
function checksFor(s){
  const times = s.sections.map(x=>estSeconds(x.text,s.pace));
  const total = times.reduce((a,b)=>a+b,0);
  const first = s.sections[0], last = s.sections[s.sections.length-1];
  return [
    {ok: !!first.text.trim() && times[0] <= 3.5, label: `Hook พูดจบใน 3 วินาที <span class="mono" style="color:var(--muted)">(${first.text.trim()?fmt1(times[0]):"ว่าง"})</span>`},
    {ok: !!first.visual.trim(), label:"Hook มีภาพหรือข้อความบนจอ เผื่อคนดูแบบปิดเสียง"},
    {ok: total>0 && total <= s.target*1.1, label:`ความยาวรวมไม่เกินเป้า ${s.target} วินาที`},
    {ok: s.sections.every(x=>x.text.trim() || x.visual.trim()), label:"ทุกช่วงมีเนื้อหาแล้ว"},
    {ok: /(ติดตาม|เซฟ|คอมเมนต์|แชร์|กด|ลิงก์|ทัก|follow|save|comment)/i.test(last.text), label:"ช่วงสุดท้ายมีคำชวนให้ทำต่อ (CTA)"},
    {ok: !!s.title.trim(), label:"ตั้งชื่อบทแล้ว"}
  ];
}
function renderSide(){
  const s = active(); const side = $("#sideStats");
  if(!s){ side.innerHTML = ""; return; }
  const times = s.sections.map(x=>estSeconds(x.text,s.pace));
  const total = times.reduce((a,b)=>a+b,0);
  const scale = Math.max(total, s.target) || 1;
  const over = total > s.target*1.1;
  const checks = checksFor(s); const passed = checks.filter(c=>c.ok).length;
  side.innerHTML = `
    <section class="card" aria-labelledby="tH">
      <h2 id="tH">เวลาโดยประมาณ</h2>
      <div class="big-time"><span class="v mono" style="color:${over?"var(--warn)":"var(--fg)"}">${fmt(total)}</span><span class="of">จากเป้า ${fmt(s.target)}</span></div>
      <div class="timeline" role="img" aria-label="สัดส่วนเวลาแต่ละช่วงเทียบกับเป้า">
        ${s.sections.map((x,i)=>`<div class="seg" style="width:${times[i]/scale*100}%;background:${SEG_COLORS[i%SEG_COLORS.length]}" title="${esc(x.label)} ${fmt1(times[i])}"></div>`).join("")}
        <div class="target" style="left:calc(${s.target/scale*100}% - 2px)" title="เป้า ${s.target} วิ"></div>
      </div>
      <div class="tl-legend">
        ${s.sections.map((x,i)=>`<div><i style="background:${SEG_COLORS[i%SEG_COLORS.length]}"></i><span>${esc(x.label)}</span><span>${fmt1(times[i])} / ${x.sec}</span></div>`).join("")}
      </div>
      <p class="sub">${over ? `ยาวเกินเป้าประมาณ ${Math.round(total - s.target)} วินาที ลองตัดคำเชื่อมหรือรวมประโยค` : total===0 ? "เริ่มพิมพ์บทพูด แล้วเวลาจะคำนวณให้ทันที" : `เหลือเวลาอีกราว ${Math.max(0,Math.round(s.target-total))} วินาที`}<br>คำนวณจากจังหวะพูด “${(PACES.find(p=>p.id===s.pace)||PACES[1]).label}”</p>
    </section>
    <section class="card" aria-labelledby="cH">
      <h2 id="cH">เช็กก่อนถ่าย <span class="mono" style="color:var(--muted);font-weight:400;font-size:13px">${passed}/${checks.length}</span></h2>
      <ul class="checks">${checks.map(c=>`<li class="${c.ok?"pass":"fail"}"><span class="ic">${c.ok?"✓":""}</span><span>${c.label}</span></li>`).join("")}</ul>
    </section>
    <section class="card" aria-labelledby="hH">
      <h2 id="hH">สูตร Hook</h2>
      <p class="sub">คลิกเพื่อใส่ในช่วงแรก แล้วแทนที่ ___ ด้วยเรื่องของคุณ</p>
      <div class="hooks">${HOOKS.map((h,i)=>`<button class="hook" data-hook="${i}">${h}</button>`).join("")}</div>
    </section>`;
}
function renderAll(){ renderList(); renderEditor(); renderSide(); renderAI(); }

/* ---------- events: library ---------- */
$("#libList").addEventListener("click", e => {
  const t = e.target;
  if(t.closest("[data-del]")){ state.confirmRow = t.closest("[data-del]").dataset.del; return renderList(); }
  if(t.closest("[data-del-no]")){ state.confirmRow = null; return renderList(); }
  if(t.closest("[data-del-yes]")) return deleteScripts([t.closest("[data-del-yes]").dataset.delYes]);
  if(t.closest("[data-bulk]")){ state.confirmRow = "bulk"; return renderList(); }
  if(t.closest("[data-bulk-yes]")) return deleteScripts(Object.values(state.scripts).filter(x=>x.status==="shot").map(x=>x.id));
  const b = t.closest(".lib-item"); if(!b) return;
  if(state.activeId && pending[state.activeId]) store.flush(state.activeId);
  state.activeId = b.dataset.id; renderAll();
});
$("#filters").addEventListener("click", e => { const b=e.target.closest(".chip"); if(!b) return; state.filter=b.dataset.f; state.confirmRow=null; renderList(); });
$("#search").addEventListener("input", e => { state.query = e.target.value; renderList(); });

/* ---------- events: templates ---------- */
function renderTemplates(){
  $("#tplGrid").innerHTML = TEMPLATES.map(t => {
    const tot = t.sections.reduce((a,x)=>a+x[1],0);
    return `<button class="tpl" data-t="${t.id}">
      <span class="n">${esc(t.name)}</span>
      <span class="d">${esc(t.desc)}</span>
      <span class="bar">${t.sections.map((x,i)=>`<i style="flex:${x[1]};background:${SEG_COLORS[i%SEG_COLORS.length]}"></i>`).join("")}</span>
      <span class="steps">${t.sections.map(x=>esc(x[0])).join(" → ")}<br><span class="mono">${t.target} วินาที</span></span>
    </button>`; }).join("");
}
function openTpl(){ renderTemplates(); $("#tplModal").hidden=false; $("#tplGrid .tpl").focus(); }
function closeTpl(){ $("#tplModal").hidden=true; }
$("#newBtn").addEventListener("click", openTpl);
$("#tplClose").addEventListener("click", closeTpl);
$("#tplModal").addEventListener("click", e => { if(e.target.id==="tplModal") closeTpl(); });
$("#tplGrid").addEventListener("click", e => {
  const b = e.target.closest(".tpl"); if(!b) return;
  const t = TEMPLATES.find(x=>x.id===b.dataset.t); const s = fromTemplate(t);
  state.scripts[s.id] = s; state.activeId = s.id; state.filter = "all";
  closeTpl(); store.flush(s.id); renderAll(); $("#titleIn").focus();
});

/* ---------- events: editor ---------- */
const ed = $("#editor");
ed.addEventListener("input", e => {
  const s = active(); if(!s) return; const t = e.target;
  if(t.id === "titleIn"){ s.title = t.value; return touch(s); }
  const secEl = t.closest(".sec"); if(!secEl) return;
  const sec = s.sections.find(x=>x.id===secEl.dataset.sid); const k = t.dataset.k; if(!sec||!k) return;
  if(k === "sec"){ const v = parseInt(t.value,10); if(!(v>0)) return; sec.sec = Math.min(120,v); }
  else sec[k] = t.value;
  if(t.tagName === "TEXTAREA") autoGrow(t);
  touch(s);
});
ed.addEventListener("change", e => {
  const s = active(); if(!s) return; const t = e.target;
  if(t.id === "stSel") s.status = t.value;
  else if(t.id === "plSel") s.platform = t.value;
  else if(t.id === "tgSel") s.target = parseInt(t.value,10);
  else if(t.id === "pcSel") s.pace = t.value;
  else return;
  touch(s); updateSectionTimes();
});
ed.addEventListener("click", e => {
  const s = active(); if(!s) return;
  const secEl = e.target.closest(".sec"); const sid = secEl && secEl.dataset.sid;
  if(sid){
    const t = e.target, st = ai.sec[sid], x = s.sections.find(y=>y.id===sid);
    if(t.closest("[data-act=ai]")){ ai.secMenu = ai.secMenu===sid ? null : sid; return renderEditor(); }
    if(t.closest("[data-ai-close]")){ ai.secMenu = null; return renderEditor(); }
    const m = t.closest("[data-ai-mode]"); if(m) return rewriteSection(sid, m.dataset.aiMode);
    if(st){
      if(t.closest("[data-ai-stop]")){ st.ctl && st.ctl.abort(); return; }
      if(t.closest("[data-ai-retry]")) return rewriteSection(sid, st.mode);
      if(t.closest("[data-ai-discard]")){ delete ai.sec[sid]; return renderEditor(); }
      if(t.closest("[data-ai-dislike]")){ addFeedback("section", st.text, false); delete ai.sec[sid]; renderEditor(); return toast("AI จำไว้แล้วว่าไม่ใช่สไตล์คุณ"); }
      if(t.closest("[data-ai-accept]") && x){ const before = x.text; x.text = st.text; delete ai.sec[sid];
        pushCapped(profile.edits, {ai:x.text, sid:s.id, secId:sid, at:Date.now()}, 15); addFeedback("section", x.text, true);
        touch(s, true); return toast("ใช้ข้อความใหม่แล้ว", {label:"ย้อนกลับ", fn:()=>{ x.text = before; touch(s,true); }}); }
    }
  }
  const act = e.target.closest("[data-act]");
  if(act && act.dataset.act !== "ai"){
    const id = act.closest(".sec").dataset.sid; const i = s.sections.findIndex(x=>x.id===id);
    if(act.dataset.act==="up" && i>0) [s.sections[i-1],s.sections[i]] = [s.sections[i],s.sections[i-1]];
    else if(act.dataset.act==="down" && i<s.sections.length-1) [s.sections[i+1],s.sections[i]] = [s.sections[i],s.sections[i+1]];
    else if(act.dataset.act==="del" && s.sections.length>1) s.sections.splice(i,1);
    return touch(s, true);
  }
  const id = e.target.closest("button") && e.target.closest("button").id;
  if(id === "addSec"){ s.sections.push({id:uid(), label:"ช่วงใหม่", sec:5, hint:"", text:"", visual:""}); touch(s,true);
    const all = ed.querySelectorAll(".sec .sec-label"); const last = all[all.length-1]; last.focus(); last.select(); }
  if(id === "copyBtn") copyScript(s);
  if(id === "dupBtn"){ const c = JSON.parse(JSON.stringify(s)); c.id = uid(); delete c.example; c.title = (s.title||"ยังไม่มีชื่อบท") + " (สำเนา)"; c.status="idea"; c.createdAt=c.updatedAt=Date.now(); c.sections.forEach(x=>x.id=uid()); state.scripts[c.id]=c; state.activeId=c.id; store.flush(c.id); renderAll(); toast("ทำสำเนาแล้ว"); }
  if(id === "tpOpen") openTP();
  if(id === "pdfBtn") openPdf();
  if(id === "delBtn"){ $("#delWrap").innerHTML = `<span class="confirm">ลบบทนี้ถาวร? <button class="btn danger sm" id="delYes">ลบ</button><button class="btn sm" id="delNo">ยกเลิก</button></span>`; }
  if(id === "delNo"){ $("#delWrap").innerHTML = `<button class="btn danger sm" id="delBtn">ลบบท</button>`; }
  if(id === "delYes") deleteScripts([s.id]);

});
$("#side").addEventListener("click", e => {
  const h = e.target.closest("[data-hook]"); if(!h) return;
  const s = active(); if(!s) return;
  const txt = HOOKS[+h.dataset.hook].replace(/<\/?em>/g,"");
  const first = s.sections[0];
  first.text = first.text.trim() ? first.text.replace(/\s*$/,"") + "\n" + txt : txt;
  touch(s, true);
  const ta = document.getElementById("t-"+first.id);
  if(ta){ ta.focus(); const p = ta.value.lastIndexOf("___"); if(p>=0) ta.setSelectionRange(p,p+3); }
});

function plainText(s){
  const lines = [s.title || "ยังไม่มีชื่อบท", `${s.platform} · เป้า ${s.target} วินาที`, ""];
  s.sections.forEach((x,i)=>{
    lines.push(`[${i+1}] ${x.label} (${x.sec} วิ)`);
    if(x.text.trim()) lines.push(x.text.trim());
    if(x.visual.trim()) lines.push("ภาพ/ข้อความบนจอ: " + x.visual.trim());
    lines.push("");
  });
  return lines.join("\n");
}
function copyScript(s){
  const text = plainText(s);
  const fallback = () => { const ta=document.createElement("textarea"); ta.value=text; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select(); let ok=false; try{ok=document.execCommand("copy");}catch(e){} ta.remove(); toast(ok?"คัดลอกบทแล้ว":"คัดลอกไม่ได้ในหน้าต่างนี้"); };
  try { navigator.clipboard.writeText(text).then(()=>toast("คัดลอกบทแล้ว"), fallback); } catch(e){ fallback(); }
}

/* ---------- teleprompter ---------- */
const tp = { playing:false, y:0, last:0, elapsed:0, raf:0, wake:null, counting:false };
const PREFS_KEY = "hookstudio.tp.v1";
function loadPrefs(){ try{ const p = JSON.parse(localStorage.getItem(PREFS_KEY)||"{}");
  if(p.speed) $("#tpSpeed").value=p.speed; if(p.size) $("#tpSize").value=p.size;
  $("#tpMirror").checked=!!p.mirror; $("#tpSync").checked=!!p.sync; if(p.countdown===false) $("#tpCountdown").checked=false; }catch(e){} }
function savePrefs(){ try{ localStorage.setItem(PREFS_KEY, JSON.stringify({speed:$("#tpSpeed").value,size:$("#tpSize").value,mirror:$("#tpMirror").checked,sync:$("#tpSync").checked,countdown:$("#tpCountdown").checked})); }catch(e){} }
function openTP(){
  const s = active(); if(!s) return;
  if(pending[s.id]) store.flush(s.id);
  loadPrefs();
  const parts = s.sections.filter(x=>x.text.trim());
  $("#tpText").innerHTML = parts.length ? parts.map(x=>`<div class="tp-sec-label">${esc(x.label)}</div><p class="tp-para">${esc(x.text.trim())}</p>`).join("") + `<div style="height:80vh"></div>`
    : `<p class="tp-para" style="color:#6c6f88">ยังไม่มีบทพูด ออกไปพิมพ์บทก่อนแล้วกลับมาใหม่</p>`;
  const total = s.sections.reduce((a,x)=>a+estSeconds(x.text,s.pace),0);
  tp.total = total;
  $("#tpTotal").textContent = "/ ≈ " + fmt(total);
  $("#tp").hidden = false; applyTPStyle(); resetTP();
  try { navigator.wakeLock && navigator.wakeLock.request("screen").then(w=>tp.wake=w).catch(()=>{}); } catch(e){}
  $("#tpPlay").focus();
}
function closeTP(){
  pauseTP(); $("#tp").hidden = true; tp.counting=false; $("#tpCount").hidden=true;
  try{ tp.wake && tp.wake.release(); }catch(e){} tp.wake=null;
  try{ document.fullscreenElement && document.exitFullscreen(); }catch(e){}
}
function applyTPStyle(){
  $("#tpText").style.fontSize = $("#tpSize").value + "px";
  $("#tpSpeedV").textContent = $("#tpSpeed").value;
  $("#tpSpeed").disabled = $("#tpSync").checked;
  positionTP();
}
function positionTP(){
  const view = $("#tpView"); const startY = view.clientHeight*0.3;
  const m = $("#tpMirror").checked ? " scaleX(-1)" : "";
  $("#tpText").style.transform = `translateY(${startY - tp.y}px)` + m;
}
function syncSpeed(){
  // px/sec so that spoken text finishes at its estimated duration
  const h = $("#tpText").scrollHeight - $("#tpView").clientHeight*0.8;
  return tp.total > 0 ? Math.max(10, h / tp.total) : 40;
}
function step(t){
  if(!tp.playing) return;
  const dt = (t - tp.last)/1000; tp.last = t;
  const pxs = $("#tpSync").checked ? syncSpeed() : (+$("#tpSpeed").value) * 9;
  tp.y += pxs*dt; tp.elapsed += dt;
  const maxY = $("#tpText").scrollHeight - $("#tpView").clientHeight*0.8;
  if(tp.y >= maxY){ tp.y = maxY; positionTP(); pauseTP(); updateClock(); return; }
  positionTP(); updateClock();
  tp.raf = requestAnimationFrame(step);
}
function updateClock(){ $("#tpClock").textContent = fmt(tp.elapsed); }
function playTP(){
  if(tp.playing || tp.counting) return;
  const go = () => { tp.playing=true; $("#tp").classList.add("playing"); $("#tpPlay").textContent="❚❚ หยุด"; tp.last=performance.now(); tp.raf=requestAnimationFrame(step); };
  if($("#tpCountdown").checked && tp.y === 0){
    tp.counting = true; let n = 3; const c = $("#tpCount"); c.hidden=false; c.textContent=n;
    const iv = setInterval(()=>{ if(!tp.counting){ clearInterval(iv); c.hidden=true; return; } n--; if(n<=0){ clearInterval(iv); c.hidden=true; tp.counting=false; go(); } else c.textContent=n; }, 1000);
  } else go();
}
function pauseTP(){ tp.playing=false; cancelAnimationFrame(tp.raf); $("#tp").classList.remove("playing"); $("#tpPlay").textContent="▶ เล่นต่อ"; }
function resetTP(){ pauseTP(); tp.counting=false; $("#tpCount").hidden=true; tp.y=0; tp.elapsed=0; positionTP(); updateClock(); $("#tpPlay").textContent="▶ เริ่ม"; }
$("#tpPlay").addEventListener("click", ()=> tp.playing ? pauseTP() : playTP());
$("#tpRestart").addEventListener("click", resetTP);
$("#tpExit").addEventListener("click", closeTP);
["tpSpeed","tpSize","tpMirror","tpSync","tpCountdown"].forEach(id => $("#"+id).addEventListener("input", ()=>{ applyTPStyle(); savePrefs(); }));
$("#tpFull").addEventListener("click", ()=>{ try{ const p = document.fullscreenElement ? document.exitFullscreen() : $("#tp").requestFullscreen(); p && p.catch && p.catch(()=>toast("เต็มจอไม่ได้ในหน้าต่างนี้")); }catch(e){ toast("เต็มจอไม่ได้ในหน้าต่างนี้"); } });
$("#tpView").addEventListener("wheel", e => { e.preventDefault(); tp.y = Math.max(0, tp.y + e.deltaY*0.6); positionTP(); }, {passive:false});
window.addEventListener("resize", ()=>{ if(!$("#tp").hidden) positionTP(); });
document.addEventListener("keydown", e => {
  if(!$("#tp").hidden){
    if(e.key===" "){ e.preventDefault(); tp.playing ? pauseTP() : playTP(); }
    else if(e.key==="Escape") closeTP();
    else if(e.key==="ArrowUp"||e.key==="ArrowDown"){ e.preventDefault(); const r=$("#tpSpeed"); r.value = +r.value + (e.key==="ArrowUp"?1:-1); applyTPStyle(); savePrefs(); }
    return;
  }
  if(!$("#tplModal").hidden && e.key==="Escape") closeTpl();
});
document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="hidden") Object.keys(pending).forEach(id=>store.flush(id)); });

/* ---------- AI: style mirror + writing help ---------- */
const PROFILE_ID = "_profile";
const PROFILE_LS = "hookstudio.profile.v1";
const ai = { sample:null, avail:"pending", busy:false, ctl:null, out:null, secMenu:null, sec:{}, topic:"", notesOpen:false };
let profile = { summary:"", traits:[], phrases:[], hookStyle:"", ctaStyle:"", avoid:[], notes:"", liked:[], disliked:[], edits:[], learnedAt:0, learnedCount:0 };
const profileWrite = { chain: Promise.resolve() };

function setProfile(p){ profile = Object.assign({ summary:"", traits:[], phrases:[], hookStyle:"", ctaStyle:"", avoid:[], notes:"", liked:[], disliked:[], edits:[], learnedAt:0, learnedCount:0 }, p||{}); }
function saveProfile(){
  if(store.col){
    const body = JSON.parse(JSON.stringify(profile));
    profileWrite.chain = profileWrite.chain.then(()=>store.col.doc(PROFILE_ID).set(body)).catch(()=>toast("บันทึกกระจกสะท้อนไม่สำเร็จ"));
  } else { try { localStorage.setItem(PROFILE_LS, JSON.stringify(profile)); } catch(e){} }
}
function loadLocalProfile(){ try { const r = localStorage.getItem(PROFILE_LS); if(r) setProfile(JSON.parse(r)); } catch(e){} }
function pushCapped(arr, item, cap){ arr.unshift(item); if(arr.length>cap) arr.length = cap; }
function addFeedback(kind, text, good){
  text = (text||"").trim(); if(!text) return;
  const list = good ? profile.liked : profile.disliked;
  if(list.some(x=>x.text===text)) return;
  pushCapped(list, {kind, text, at:Date.now()}, 25);
  saveProfile(); renderAI();
}
function userScripts(){ return Object.values(state.scripts).filter(s=>!s.example && s.sections.some(x=>x.text.trim())).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)); }
function newSinceLearn(){ return userScripts().filter(s=>(s.updatedAt||0) > (profile.learnedAt||0)).length; }
function scriptDigest(s, max){
  let t = `ชื่อบท: ${s.title||"(ไม่มีชื่อ)"} | ${s.platform} | ${s.target} วิ\n` + s.sections.filter(x=>x.text.trim()).map(x=>`- ${x.label}: ${x.text.trim()}`).join("\n");
  return t.length > max ? t.slice(0,max) + "…" : t;
}
function sectionNow(scriptId, secId){ const s = state.scripts[scriptId]; const x = s && s.sections.find(y=>y.id===secId); return x ? x.text.trim() : null; }

function styleContext(){
  const p = profile, L = [];
  if(p.summary){
    L.push("สไตล์การเขียนของเจ้าของบท (สรุปจากบทเก่าของเขา):\n" + p.summary);
    if(p.traits.length) L.push("ลักษณะเด่น: " + p.traits.map(t=>`${t.label}: ${t.value}`).join(" / "));
    if(p.phrases.length) L.push("คำหรือวลีที่ใช้บ่อย: " + p.phrases.join(", "));
    if(p.hookStyle) L.push("แนว Hook ที่ชอบ: " + p.hookStyle);
    if(p.ctaStyle) L.push("แนว CTA ที่ชอบ: " + p.ctaStyle);
    if(p.avoid.length) L.push("สิ่งที่ไม่ใช่สไตล์เขา: " + p.avoid.join(", "));
  } else {
    const ex = userScripts().slice(0,2).map(s=>scriptDigest(s,700));
    if(ex.length) L.push("ตัวอย่างบทที่เจ้าของเขียนเอง ให้เลียนแบบน้ำเสียงนี้:\n" + ex.join("\n\n"));
  }
  if(p.notes.trim()) L.push("โน้ตจากเจ้าของบท (สำคัญที่สุด ทำตามเสมอ):\n" + p.notes.trim());
  if(p.liked.length) L.push("ตัวอย่างที่เจ้าของชอบ:\n" + p.liked.slice(0,8).map(x=>"• "+x.text).join("\n"));
  if(p.disliked.length) L.push("ตัวอย่างที่เจ้าของบอกว่าไม่ใช่สไตล์เขา (ห้ามเขียนแบบนี้):\n" + p.disliked.slice(0,6).map(x=>"• "+x.text).join("\n"));
  return L.length ? L.join("\n\n") : "ยังไม่มีข้อมูลสไตล์ ให้เขียนแบบเป็นกันเอง กระชับ เหมาะกับคลิปสั้นภาษาไทย";
}
function paceNote(s){ const p = PACES.find(x=>x.id===s.pace)||PACES[1]; return `จังหวะพูดประมาณ ${p.th} ตัวอักษรไทยต่อวินาที`; }
function aiError(e){
  const c = e && e.code;
  if(c === "cancelled") return null;
  if(c === "not_granted"){ ai.avail = "denied"; return "ยังไม่ได้อนุญาตให้หน้านี้ใช้ Claude เปิดหน้านี้ใหม่แล้วกดอนุญาตเมื่อระบบถาม"; }
  if(c === "rate_limited") return "เรียกใช้ถี่เกินไป รอสักครู่แล้วลองใหม่";
  if(c === "refused") return "AI ไม่ตอบคำขอนี้ ลองปรับหัวข้อหรือเนื้อหา";
  if(c === "prompt_too_large") return "ข้อมูลยาวเกินไป ลองลดความยาวบท";
  if(c === "session_expired") return "เซสชันหมดอายุ เปิดหน้านี้ใหม่อีกครั้ง";
  return "AI ตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้ง";
}
function initAI(){
  const c = window.claude;
  if(!c || typeof c.use !== "function"){ ai.avail = "no"; renderAI(); return; }
  c.use("sample").then(fn => { ai.sample = fn; ai.avail = fn ? "yes" : "no"; renderAI(); if(fn && !editorFocused()) renderEditor(); }).catch(()=>{ ai.avail="no"; renderAI(); });
}

/* learn: build the mirror from the user's own scripts, edits of AI text, and feedback */
async function learnStyle(){
  const scripts = userScripts();
  if(!scripts.length){ toast("เขียนบทของคุณเองสักบทก่อน แล้วค่อยให้ AI เรียนรู้"); return; }
  const samples = scripts.slice(0,12).map(s=>scriptDigest(s,1200)).join("\n\n---\n\n");
  const edits = profile.edits.map(e=>({ai:e.ai, now:sectionNow(e.sid, e.secId)})).filter(e=>e.now && e.now!==e.ai.trim()).slice(0,8);
  const prompt = `คุณคือผู้ช่วยวิเคราะห์สไตล์การเขียนบทคลิปสั้นภาษาไทย ทำหน้าที่เป็น "กระจกสะท้อน" ของเจ้าของบท
อ่านบทที่เขาเขียนเอง แล้วสรุปว่าเขาเขียนแนวไหน ให้ละเอียดพอที่ AI ตัวอื่นจะเขียนให้เหมือนเขาได้
ดูเรื่อง: น้ำเสียง, ความยาวประโยค, สรรพนามที่ใช้เรียกตัวเองและคนดู, คำลงท้าย, คำแสลงหรือคำติดปาก, การใช้ภาษาอังกฤษปน, วิธีเปิด Hook, วิธีปิด/CTA, หัวข้อที่ชอบทำ, จังหวะการเล่า

บทของเจ้าของ (ล่าสุดก่อน):
${samples}
${edits.length ? `\nตอนที่ AI เขียนให้แล้วเจ้าของแก้เอง (สัญญาณสำคัญมาก ว่าเขาไม่ชอบอะไรและชอบแบบไหน):\n${edits.map(e=>`AI เขียน: ${e.ai}\nเจ้าของแก้เป็น: ${e.now}`).join("\n\n")}` : ""}
${profile.liked.length ? `\nสิ่งที่เจ้าของกดชอบ:\n${profile.liked.slice(0,10).map(x=>"• "+x.text).join("\n")}` : ""}
${profile.disliked.length ? `\nสิ่งที่เจ้าของกดว่าไม่ใช่สไตล์:\n${profile.disliked.slice(0,10).map(x=>"• "+x.text).join("\n")}` : ""}
${profile.notes.trim() ? `\nโน้ตที่เจ้าของบอกเกี่ยวกับตัวเอง:\n${profile.notes.trim()}` : ""}
${profile.summary ? `\nสรุปสไตล์ครั้งก่อน (ปรับปรุงจากนี้ อย่าทิ้งสิ่งที่ยังจริงอยู่):\n${profile.summary}` : ""}

ตอบเป็น JSON เท่านั้น ภาษาไทยทั้งหมด พูดกับเจ้าของบทโดยตรงด้วยคำว่า "คุณ":
{"summary":"3-5 ประโยค อธิบายสไตล์ของเขาแบบเจาะจง มีตัวอย่างคำจริงจากบท",
 "traits":[{"label":"หัวข้อสั้น เช่น น้ำเสียง","value":"คำอธิบายสั้นๆ ไม่เกิน 8 คำ"}] (4-6 ข้อ),
 "phrases":["คำหรือวลีที่เขาใช้บ่อย สูงสุด 8"],
 "hookStyle":"1 ประโยค","ctaStyle":"1 ประโยค",
 "avoid":["สิ่งที่ไม่ใช่สไตล์เขา สูงสุด 5"]}`;
  ai.busy = "learn"; renderAI();
  ai.ctl = new AbortController();
  try{
    const r = await ai.sample.json(prompt, {signal:ai.ctl.signal, cache:false});
    profile.summary = String(r.summary||"").trim();
    profile.traits = Array.isArray(r.traits) ? r.traits.filter(t=>t&&t.label).slice(0,6).map(t=>({label:String(t.label),value:String(t.value||"")})) : [];
    profile.phrases = Array.isArray(r.phrases) ? r.phrases.map(String).slice(0,8) : [];
    profile.hookStyle = String(r.hookStyle||""); profile.ctaStyle = String(r.ctaStyle||"");
    profile.avoid = Array.isArray(r.avoid) ? r.avoid.map(String).slice(0,5) : [];
    profile.learnedAt = Date.now(); profile.learnedCount = scripts.length;
    saveProfile(); toast("อัปเดตกระจกสะท้อนแล้ว");
  } catch(e){ const m = aiError(e); if(m) toast(m); }
  ai.busy = false; ai.ctl = null; renderAI();
}

async function genHooks(){
  const s = active(); if(!s) return;
  const topic = (ai.topic || s.title || "").trim();
  if(!topic){ toast("ใส่หัวข้อคลิปก่อน"); $("#aiTopic") && $("#aiTopic").focus(); return; }
  const prompt = `คุณเป็นผู้ช่วยเขียนบทคลิปสั้นภาษาไทย (${s.platform}) ที่เขียนในสไตล์ของเจ้าของบทเท่านั้น

${styleContext()}

หัวข้อคลิป: ${topic}
${s.sections.some(x=>x.text.trim()) ? "เนื้อหาบทตอนนี้:\n" + scriptDigest(s,1200) : ""}

คิด Hook (ประโยคแรกของคลิป) 5 แบบที่ต่างกันจริงๆ แต่ละแบบพูดจบในไม่เกิน 3 วินาที (${paceNote(s)}) ใช้น้ำเสียงและคำแบบเจ้าของบท
ตอบเป็น JSON เท่านั้น: {"hooks":[{"text":"Hook","why":"ทำไมถึงหยุดคนดูได้ ไม่เกิน 12 คำ"}]}`;
  await runOut("hooks", prompt, r => (r.hooks||[]).filter(h=>h&&h.text).slice(0,5).map(h=>({text:String(h.text), why:String(h.why||"")})));
}
async function genDraft(){
  const s = active(); if(!s) return;
  const topic = (ai.topic || s.title || "").trim();
  if(!topic){ toast("ใส่หัวข้อคลิปก่อน"); $("#aiTopic") && $("#aiTopic").focus(); return; }
  const p = PACES.find(x=>x.id===s.pace)||PACES[1];
  const secs = s.sections.map((x,i)=>`${i+1}. ${x.label} — ประมาณ ${x.sec} วินาที (ราว ${Math.round(x.sec*p.th)} ตัวอักษรไทย)${x.hint?` — ${x.hint}`:""}${x.text.trim()?` — ตอนนี้เขียนไว้ว่า: ${x.text.trim()}`:""}`).join("\n");
  const prompt = `คุณเป็นผู้ช่วยเขียนบทคลิปสั้นภาษาไทย (${s.platform}, ยาวรวม ${s.target} วินาที) ที่เขียนในสไตล์ของเจ้าของบทเท่านั้น

${styleContext()}

หัวข้อคลิป: ${topic}
โครงบทมี ${s.sections.length} ช่วง:
${secs}

เขียนบทพูดทุกช่วงให้พอดีเวลา เป็นภาษาพูดที่ออกเสียงได้ลื่น และเสนอภาพหรือข้อความบนจอสั้นๆ ของแต่ละช่วง
ตอบเป็น JSON เท่านั้น: {"sections":[{"text":"บทพูด","visual":"ภาพ/ข้อความบนจอ"}]} จำนวน ${s.sections.length} รายการเรียงตามลำดับ`;
  await runOut("draft", prompt, r => (r.sections||[]).slice(0, s.sections.length).map(x=>({text:String(x&&x.text||""), visual:String(x&&x.visual||"")})));
}
async function runOut(type, prompt, map){
  const s = active();
  ai.out = {type, sid:s.id, loading:true, items:[]}; ai.busy = type; renderAI();
  ai.ctl = new AbortController();
  try{
    const r = await ai.sample.json(prompt, {signal:ai.ctl.signal, cache:false});
    ai.out = {type, sid:s.id, loading:false, items:map(r||{})};
    if(!ai.out.items.length) ai.out.error = "AI ไม่ได้ส่งผลลัพธ์กลับมา ลองใหม่อีกครั้ง";
  } catch(e){ const m = aiError(e); ai.out = m ? {type, sid:s.id, loading:false, items:[], error:m} : null; }
  ai.busy = false; ai.ctl = null; renderAI();
}

const SEC_MODES = [
  {id:"mine", label:"เขียนใหม่สไตล์ฉัน", ask:"เขียนช่วงนี้ใหม่ให้เป็นสไตล์ของเจ้าของบทที่สุด"},
  {id:"short", label:"สั้นลง", ask:"ตัดให้สั้นลงราว 30% โดยใจความเหมือนเดิม"},
  {id:"punch", label:"ปังขึ้น", ask:"ทำให้แรงขึ้น ดึงดูดขึ้น มีจังหวะมากขึ้น"},
  {id:"casual", label:"เป็นกันเองขึ้น", ask:"ทำให้เป็นภาษาพูดเป็นกันเองขึ้น เหมือนคุยกับเพื่อน"},
  {id:"clear", label:"เข้าใจง่ายขึ้น", ask:"ทำให้เข้าใจง่ายขึ้น ประโยคสั้นลง ไม่ใช้ศัพท์ยาก"}
];
async function rewriteSection(secId, modeId){
  const s = active(); if(!s) return; const x = s.sections.find(y=>y.id===secId); if(!x) return;
  const mode = SEC_MODES.find(m=>m.id===modeId);
  const p = PACES.find(q=>q.id===s.pace)||PACES[1];
  const prompt = `คุณเป็นผู้ช่วยเขียนบทคลิปสั้นภาษาไทย (${s.platform}) ที่เขียนในสไตล์ของเจ้าของบทเท่านั้น

${styleContext()}

ทั้งบทตอนนี้ (เพื่อให้เข้าใจบริบท):
${scriptDigest(s,1500)}

ช่วงที่ต้องแก้: "${x.label}" ควรยาวประมาณ ${x.sec} วินาที (ราว ${Math.round(x.sec*p.th)} ตัวอักษรไทย)
${x.text.trim() ? "ข้อความเดิม:\n" + x.text.trim() : "ช่วงนี้ยังว่าง ให้เขียนขึ้นใหม่" + (x.hint?` (แนวทาง: ${x.hint})`:"")}

คำสั่ง: ${mode.ask}
ตอบเฉพาะบทพูดใหม่ของช่วงนี้เท่านั้น ไม่ต้องมีคำอธิบาย ไม่ใส่เครื่องหมายคำพูดครอบ`;
  ai.secMenu = null;
  const st = ai.sec[secId] = {loading:true, text:"", mode:modeId, sid:s.id, ctl:new AbortController()};
  renderEditor();
  try{
    const r = await ai.sample(prompt, {signal:st.ctl.signal, cache:false, onText:({text})=>{ st.text = text; const el = document.getElementById("aitxt-"+secId); if(el) el.textContent = text; }});
    st.text = r.text.trim().replace(/^["“”]+|["“”]+$/g,"");
  } catch(e){ const m = aiError(e); if(!m){ delete ai.sec[secId]; renderEditor(); return; } st.error = m; }
  st.loading = false; st.ctl = null;
  if(state.activeId === st.sid) renderEditor();
}
function secAIHTML(x){
  const menu = ai.secMenu===x.id ? `<div class="sec-ai-menu">${SEC_MODES.map(m=>`<button class="btn sm" data-ai-mode="${m.id}">${m.label}</button>`).join("")}<button class="btn sm ghost" data-ai-close>ปิด</button></div>` : "";
  const st = ai.sec[x.id]; if(!st) return {menu, box:""};
  const box = `<div class="sec-ai-box">
    <div class="ai-label">✦ ${esc((SEC_MODES.find(m=>m.id===st.mode)||{}).label||"AI")}</div>
    ${st.error ? `<div class="ai-err">${esc(st.error)}</div>` : `<div class="txt" id="aitxt-${x.id}">${st.text ? esc(st.text) : '<span class="thinking"><span class="spin"></span>กำลังคิด…</span>'}</div>`}
    <div class="sug-act">
      ${st.loading ? `<button class="btn sm" data-ai-stop>หยุด</button>` :
        `${st.error?"":`<button class="btn primary sm" data-ai-accept>ใช้อันนี้</button>`}<button class="btn sm" data-ai-retry>ลองใหม่</button>${st.error?"":`<button class="btn sm" data-ai-dislike title="บอก AI ว่าไม่ใช่สไตล์คุณ">👎 ไม่ใช่สไตล์ฉัน</button>`}<button class="btn sm ghost" data-ai-discard>ปิด</button>`}
    </div></div>`;
  return {menu, box};
}

function renderAI(){
  const el = $("#aiCard"); if(!el) return;
  const s = active();
  if(ai.avail === "no" || ai.avail === "denied"){
    el.innerHTML = `<section class="card ai"><h2>✦ AI ผู้ช่วย</h2><p class="sub">${ai.avail==="denied" ? "ยังไม่ได้อนุญาตให้หน้านี้ใช้ Claude เปิดหน้านี้ใหม่แล้วกดอนุญาตเมื่อระบบถาม" : "AI ใช้ได้เฉพาะตอนเปิด Hook Studio ผ่านลิงก์บน Claude ไฟล์ที่ดาวน์โหลดไว้ในเครื่องใช้ AI ไม่ได้"}</p></section>`;
    return;
  }
  const n = newSinceLearn(), total = userScripts().length;
  const busy = ai.busy, dis = (busy || ai.avail!=="yes") ? "disabled" : "";
  const p = profile;
  const mirror = p.summary ? `
      <p>${esc(p.summary)}</p>
      ${p.traits.length ? `<div class="traits">${p.traits.map(t=>`<span class="trait"><b>${esc(t.label)}</b> ${esc(t.value)}</span>`).join("")}</div>` : ""}
      ${p.phrases.length ? `<div class="note-ai">คำติดปาก: ${p.phrases.map(esc).join(" · ")}</div>` : ""}`
    : `<p class="note-ai">ยังไม่รู้จักสไตล์คุณ ${total ? `คุณมีบทอยู่ ${total} บทแล้ว กด “เรียนรู้สไตล์ฉัน” ได้เลย` : "เขียนบทของคุณเองสัก 1–2 บท แล้วกด “เรียนรู้สไตล์ฉัน”"}</p>`;
  let out = "";
  const o = ai.out && s && ai.out.sid === s.id ? ai.out : null;
  if(o){
    if(o.loading) out = `<div class="thinking"><span class="spin"></span>${o.type==="hooks"?"กำลังคิด Hook…":"กำลังร่างบท อาจใช้เวลาสักครู่…"} <button class="btn sm" data-ai-stopout>หยุด</button></div>`;
    else if(o.error) out = `<div class="ai-err">${esc(o.error)}</div>`;
    else if(o.type === "hooks") out = o.items.map((h,i)=>{
      const liked = p.liked.some(x=>x.text===h.text), dis2 = p.disliked.some(x=>x.text===h.text);
      return `<div class="sug"><div>${esc(h.text)}</div>${h.why?`<div class="why">${esc(h.why)}</div>`:""}
      <div class="sug-act"><button class="btn primary sm" data-use-hook="${i}">ใช้เป็น Hook</button>
      <button class="btn sm fb" data-fb-hook="${i}" data-good="1" aria-pressed="${liked}" title="ใช่สไตล์ฉัน">👍</button>
      <button class="btn sm fb" data-fb-hook="${i}" data-good="0" aria-pressed="${dis2}" title="ไม่ใช่สไตล์ฉัน">👎</button></div></div>`; }).join("") + `<button class="btn sm" data-ai="hooks" ${dis}>คิดชุดใหม่</button>`;
    else if(o.type === "draft") out = `<div class="draft">${o.items.map((d,i)=>`<div class="sug"><div class="ai-label">${esc((s.sections[i]||{}).label||"ช่วง "+(i+1))}</div><div>${esc(d.text)}</div>${d.visual?`<div class="why">ภาพ: ${esc(d.visual)}</div>`:""}</div>`).join("")}</div>
      <div class="sug-act"><button class="btn primary sm" data-draft="empty">เติมเฉพาะช่องที่ว่าง</button><button class="btn sm" data-draft="all">แทนที่ทั้งบท</button><button class="btn sm" data-ai="draft" ${dis}>ร่างใหม่</button><button class="btn sm ghost" data-ai-clear>ปิด</button></div>`;
  }
  el.innerHTML = `<section class="card ai" aria-labelledby="aiH">
    <h2 id="aiH">✦ AI ผู้ช่วย</h2>
    <div class="mirror">
      <div class="mirror-head"><span>กระจกสะท้อนสไตล์คุณ</span>${p.learnedCount?`<span class="note-ai">จาก ${p.learnedCount} บท</span>`:""}</div>
      ${mirror}
      <div class="ai-row">
        <button class="btn sm" data-ai="learn" ${dis}>${busy==="learn" ? '<span class="spin"></span> กำลังเรียนรู้…' : (p.summary?"อัปเดต":"เรียนรู้สไตล์ฉัน")}${n && p.summary ? ` <span class="badge">${n} ใหม่</span>` : ""}</button>
        <button class="btn sm ghost" data-ai-notes aria-expanded="${ai.notesOpen}">บอก AI เพิ่ม</button>
      </div>
      ${ai.notesOpen ? `<label class="note-ai" for="aiNotes">เล่าเรื่องตัวเองให้ AI จำ เช่น “แทนตัวเองว่าเรา เรียกคนดูว่าแก ไม่ใช้คำหยาบ”</label><textarea id="aiNotes" class="ai-in" rows="4">${esc(p.notes)}</textarea><div class="ai-row"><button class="btn primary sm" data-ai-savenotes>บันทึกโน้ต</button></div>` : ""}
      ${p.liked.length || p.disliked.length || p.edits.length ? `<div class="note-ai">AI จำไว้แล้ว: ชอบ ${p.liked.length} · ไม่ชอบ ${p.disliked.length} · ที่คุณแก้เอง ${p.edits.length}</div>` : ""}
    </div>
    <label class="note-ai" for="aiTopic">หัวข้อคลิป</label>
    <input id="aiTopic" class="ai-in" placeholder="${esc(s && s.title || "เช่น 3 ร้านกาแฟลับย่านอารีย์")}" value="${esc(ai.topic)}">
    <div class="ai-row">
      <button class="btn primary sm" data-ai="hooks" ${dis}>คิด Hook 5 แบบ</button>
      <button class="btn sm" data-ai="draft" ${dis}>ร่างบททั้งบท</button>
    </div>
    <p class="note-ai">หรือกดปุ่ม ✦ ที่หัวแต่ละช่วงเพื่อให้ AI แก้เฉพาะช่วงนั้น</p>
    ${out ? `<div class="ai-out">${out}</div>` : ""}
  </section>`;
}

$("#aiCard").addEventListener("input", e => { if(e.target.id==="aiTopic") ai.topic = e.target.value; });
$("#aiCard").addEventListener("click", e => {
  const t = e.target, s = active();
  const a = t.closest("[data-ai]");
  if(a && !a.disabled){ const k = a.dataset.ai; if(k==="learn") learnStyle(); if(k==="hooks") genHooks(); if(k==="draft") genDraft(); return; }
  if(t.closest("[data-ai-stopout]")){ ai.ctl && ai.ctl.abort(); return; }
  if(t.closest("[data-ai-clear]")){ ai.out = null; renderAI(); return; }
  if(t.closest("[data-ai-notes]")){ ai.notesOpen = !ai.notesOpen; renderAI(); if(ai.notesOpen) $("#aiNotes").focus(); return; }
  if(t.closest("[data-ai-savenotes]")){ profile.notes = $("#aiNotes").value; ai.notesOpen = false; saveProfile(); renderAI(); toast("AI จำโน้ตนี้แล้ว"); return; }
  const fb = t.closest("[data-fb-hook]");
  if(fb && ai.out){ const h = ai.out.items[+fb.dataset.fbHook]; addFeedback("hook", h.text, fb.dataset.good==="1"); return; }
  const use = t.closest("[data-use-hook]");
  if(use && ai.out && s){
    const h = ai.out.items[+use.dataset.useHook]; const first = s.sections[0]; const before = first.text;
    first.text = h.text; pushCapped(profile.edits, {ai:h.text, sid:s.id, secId:first.id, at:Date.now()}, 15);
    addFeedback("hook", h.text, true);
    touch(s, true);
    toast("ใส่เป็น Hook แล้ว", before.trim() ? {label:"ย้อนกลับ", fn:()=>{ first.text = before; touch(s,true); }} : null);
    return;
  }
  const dr = t.closest("[data-draft]");
  if(dr && ai.out && s && ai.out.type==="draft"){
    const onlyEmpty = dr.dataset.draft === "empty"; const backup = JSON.parse(JSON.stringify(s.sections));
    ai.out.items.forEach((d,i)=>{ const x = s.sections[i]; if(!x) return;
      if(!onlyEmpty || !x.text.trim()){ x.text = d.text; pushCapped(profile.edits, {ai:d.text, sid:s.id, secId:x.id, at:Date.now()}, 15); }
      if(d.visual && (!onlyEmpty || !x.visual.trim())) x.visual = d.visual; });
    saveProfile(); ai.out = null; touch(s, true); renderAI();
    toast("ใส่ร่างลงบทแล้ว", {label:"ย้อนกลับ", fn:()=>{ s.sections = backup; touch(s,true); }});
  }
});

/* ---------- PDF export for clients ---------- */
const PDF_FONTS = `@font-face{font-family:PDAnuphan;font-weight:400;font-style:normal;src:url(data:font/woff2;base64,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) format("woff2");unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC}@font-face{font-family:PDAnuphan;font-weight:400;font-style:normal;src:url(data:font/woff2;base64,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) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}@font-face{font-family:PDAnuphan;font-weight:600;font-style:normal;src:url(data:font/woff2;base64,d09GMgABAAAAAB60ABAAAAAARXgAAB5TAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGlAbjC4ciAIGYD9TVEFUKgCBdBEICthExHkLgg4AATYCJAOEFAQgBYQ6B4w1DAcbgjlVRoaNA4A2/gdFROVocVGU7clA8v9lAndIZ+GBBIWBIAALTJpxGlugWCez7Asv12zEJup+RkGRt9q0sPjWdAbFKUB70lWMPEZDI4lJFK1FRXb3Ac0BgZDkgIR5haSZ1AtFqNCply8c0XYNz2+z9z9hoBgYiZR0f/jQBoqAGBiAIApmoOgiwu2ianWxu971oi6qvY2e4p7tvYMs4sBCKWlSzSgqwAR+vrwulQ4KeuetiGA4TOISrDjZ6/fachC4wx5kwjXGmOMD8tdN4zeU77nyQEfnjP+F10M4Y8tj+Pm5SvthONd2cpwSjlwhS+yIVDVQ9iX8JwPLWebLHNFkD9I5BFVUDOgAPSl2lYS6slZXsZC+8NQvp6U9+Y38HoS7oiTG1GVmOXZQS6vyHCiiWhESIeMiZHQmRsv46luLl4gx3BkVY0zq9UZReiiKlorffu71nBsEB3Ma01QwzLvHcHXhPmPRmBg43MXwAkaUjAvyzYQF4YMIiUGktCB+a2BAYMAhwGYwmN8k4AVrUMAgU+YBAWyk1wtz9Xq9D9BuoYkhQHv2hfpBASxAXQeDwFQC80XkeOKhsSHAWEQtqLgnrvWgAMiBWfYpVf6Y1qzZ1q/OhvhlwcsFyQSB+pPhgjoAm1VPSfKTBeEhAP4Fv4Mffe1TV533jte96JSnPep+d7rZin127CErNlkjacqIuIgurTzqQfOhYQXN24cfNNuxRtB8fAhB83hvAM2negxUN9kitS9StaG6HZjZi9gf9cbAH+xOHuoN7OnAQ+3z6FPtS2Ee6q38z73Z/qVrwN82BPzDHbWfGDaY99QT5qM9xB8fLdFoDwvzavfb00MLMyWF+WX3Rp8aonA9CU7Mr3i8V+/rDfvFAI+ZlC9pWdVuIiAMGjJeNeF9hmKF8wpDF+8h2Iw5WECkg5ohA6BskkU17dfb4ktDnDFHH2XE4YYRcleALHxvJJo3WeQ5T8WDp/arrobshG5N3imR2qCWDSOMymghhSmDiLlcJVe4lsO4Kv2HBSXdRREapzT6LaFwrZKWESLXawmfy7UKVtMHMLAWkNZII0XyR6Rlcvmd/MY1ORVQJssA/ZeQW9LYjv2SUoD5t0VJRE1LjgX4FvANn/XPpLuuBCVMBdynTfON8wMQ0A4NkTL6FMmNHCfaYAm5MWE8U6Ee9/WiamONIepIwxc2MxR2Z8tSECKUDsFgFfwJfgbfhhmpz33oovfCD7HOeNlz8LFrftyD7nbrlDnqgF1j8F7UllFbZ9GMx4HH2qCGASBSMoVJWSRXV2msshk8lb7PKKAS6qVBitAiQovke64xSAnXWxhq4P+8XlXBq/oapqKsVI9IQt0FLFzXWQMonhRw+Z1ymRJEzOU6+1GlbMt9uLqME9ZCSVhPzgMceiY2A2xu4NCv3CA91oEBbsFHfdU5ZL1jMwhG8hiwSuo3xg5R8w8BYkKXS3zggcERUPAY6I8BogHj1O+Si8L3Xe0FF4XpkcS2yMjtscxyHRIwi/ALRoTxiEAD+MnAaZWlRbtOQUlRMXEDhoxYMN4EaqXykBQqxiem9u17mw7dwiJXtShlybJps+ZBlJkrX4Giyvdcxa9VQJeQHr36JQwaNmbchElTRy7GPzIbcyo3x5ci33rUFnH1ymBAaCD5gADa0nj+YgBvS0uXhQFnnQJQynx4jItBw8CEKbc0ZLWkhdsPI0qgeSpqKr2tGDMZLGwhpiZLaFXrzEzWepOjLVB1LqZ3Y9LBA0al80ztUNvNlffk7auk7isUwKrlQSi758U9tUIK+JFdkMXIiJMxQMYQGSOUXNi5DYsZdjzgIre60QoL091lIfiR0I7Bq/CgTLdbscsGSTyyfez0ymBVKJIr0zJY0hJYUAqs0yJYOwg2712w40k+ZILvMs4HjNFWABsVeIkuJCf0YCo4Hlz0j11VplbtAjp1CQrdGElTEl4RTJhYAUFcF62HbcOtFQ5o7/GBwJ01c7eWmTztPcAj4I+Af0zAcyjnwICu/QCMe2I9FmgvQLvSjgGOwYAq88CuywIOgZ9+pG8CAscYFB+wFm7FjXWzhXF9sWF9DDgiFwYRhcnNng8Mn+gYYjYxd2Es2qVxaVsCVYAlBRHTmHlL9WJc3Es7brHw/1xVlKmyem2V+hUDwK9pAPDLsZ1TuOwFsI0WcBcwHFh4x6Vk5BSUVDS0fHT89JAhh5H6MKc0MzBCmZhZePUOsTF6aW/i5tkhoa7L4XnrtspmAHwMLE8B26+A9wFP3qThSosKut2nMGBQEmYY9mJyGKYYTZ+8kvq0NMCbGxeS8LXvhoHUNbquEzKu9OQPbDqWgsAUkZmyAipfY441liEIozSDkSFVqstpjGJ+cVERiZSbW10s5DIYitwCJpNJqqBmFGFJBRkVtBSqzhDnpIlZb20SufC+lSpi8fhaLFsqL66ozBmdyKaTy7BZ2MxZOjahrNpKbAX2HoAyylnMHG4TsVnP4iyRdOJXg070UiTS9aSXYUlYQlo2PqxkEBQkIyGm6DFEBezyiZ0s7M7/4Y3UxO9Oohq6CKolxFbTPLv3CjU4eJvhtcS5lJZWknNsgvevYT98zlBFOjquKpWIQswgb/+PGSfh1lYPFTXwuxJJd8mQ0QMkKiklmlD1GE+fz9oo3qGLmbtJnQjaHWaDkCgONr4SvVR1SuvBIXg8moRIfLYGj+3DrMBsaYCbDVNHkxFoGHaZPa8wqtJW0ywM277w8o5g+jbM/n1m0+uYui1SOSAWSrVQqu/qYBeJ8Jvsm4pt1GfK1PgQnIGjBLJxJ1rn/Kiy9jVCqCoRxL35WcyY0xMnUUYeoqfhIp6K6LxiFY3w/pX9Gwx+gmoqgRh9F4EGpv5V9YWiPm6gONdhpF157iczycxBNwGV5M7lx+uQaVHzyPx7WU0HrD9fePggjII9v4GBPWJKavG5ef/7ppdvX9HupmdktG+RValgrVoLaTDLBHY0yXfYxYSfaqBkbMY5Ytes2FtyzqBSKWoyD+0m2XTuK72kEiWPkm2FaogvvAEtxW9lBixxT51pSxQmBCOaxgCSPTIxlgPSVOZoRuE2N1TkbpRPI9iq//GRCYjlTVrJZ6vpDF963hNezS66YfZPM0zM2G69+NffWhBjTgvolaQBR0H/FfMOngza0tDc1yEau77xQQQkHnOCxGfBWGUZU/T2AUEsgpLEYr89cYlKuGtAMr5kkcudoeOXFLTsGC4ThK/cgWng5LATAOdn5aPEnxBJ6b+bI1AIUJuMUOGJ/mjAq34e9YoyADnw+PHjotnBwP8OxrTKw6gZjwRN7UklBbSIA0crZC4KKVMBgH3ORxtkB4vDb2ZiQjOx5ISpt8NQk2n9yZr4nLUVYJ3p0yTtgAu1u+m5/fUDdv8d2fRK5PE6gihrhMbC7G96TsTAYGPIPN8Jcsjo3nNiwi4T8RExnrG/OPOercgcGsW8m8LUVCdF/z0bN3yBnVIjWbJ1HBX+mqk5s/1spj2YsQXdFoHCNablc7IIv2tXxSfVqZCuUjoa09sz0zWSs0VOV4O0mj8UIVyWO91gjUI0N0ftBcH/BiKEQHFGb0Xp6LFZYgQSNVOj2maWGum8SJ+aYasckgp0len1fAmlLGX8V7iKkNsYjJk6B4R1T1dgRmmTgjX2I3ki2kbpnHEZV29iRJI7wY+QSEqhQCd2iLJUkxFQKFLAmKsYlG8l64OjsbE8eRFv332cuSj24AntVFLi7TKSVRKFgX94xOW+XKjaM9fT3ZLLFdgj1eC4yUbqWMQnbsEZ4Z2v8gyBw8i6zEJR9+GIRP+uVxgz662rtiADv3d81xsH8rYJyHdofvlNRleR2FsuhCIOX/9nRgAjLKst9/Owo1m9wNWNT1XlCDW8cr7AAnXg/xYM/ObbY//WHBFdTJkttiVKfvQrnCOe5Sp6HheXmaOhZx9Vvc0SxElGO+Ma1Y1d5NcUmauQGPa7hLPebCoijm9RjaT/grkl9K5mJHXGt0bfAcL1aRXt6YYm/mYNwexL6NjtT97Hw7o2fA5hxbkH36WMrAOBUR614fPVp87kiuxVAuVGLoAxlm4Y0RVci+kb7bROgJPfFU4YF8uOwpHhicE+t4AotEFW/QZjs8XYh3fsLnCO3UdJUrtGn1j7L125NconRu3QSdlxKSHWjK2eyq6iwH6n2AbimO6SPGNogMichz61uAB7n+TcUF0hjuN7lfmAcId6RyLX8BemcMJxWCnavp9/W/IRpK8+Wb125L9EecuulNTwntuvpW7GeuXlwuK9aRnvVdZevcbaXZTOr+W9e43UYTbZgr4p9Ht5yVxIWqDdC98sf99Xz2xQP/qP+lE/9Xg7FQcaVgSVTedwG4V1utigon5uLjnSsRRGEFSnvagpOdj661XnXaCc4ArJBB2IRHjpeUVFaTwyaIhI05ike+7OozONB6oom8TVQ6nQVGwU8Aiu4Ph7fFMyslLJxNnfY7AfEjj6PKQXruUTRwfYzRlpbrr6rGgZWkJ9//UcHSPJ5MzMfHKkIxVC3lJrTiGj2BN7ZfRhGRW6g7IF1GzsDEdaH4AfaA1HOjemZuibvXk2K2yz5nk307fj7rtNyhiSU6E7KetAimBzIl/jAqk3hNsTtk3lTKw/n8V6SOCIeYp+qconjozx7F/+Wk8lUPnWSsWzaPvSVLRtEJy8Vb84dy6Xz3U0nO+K9+iQOvvekDjZpbGD08qvahMBpu9RwTEn01GxfVGS0OrMBjnKdrmdcELZmJrdtTsmXRPTNwEMweZ01TUjvT7JAxIzI6eijFFRvZ99Z5KnsQuW3bXVY/rAbHJ8BGiiNr4kiJfadKAM4TXFxJVlnBCORPVr4j7rj/30WJjuolA2oswScQmH2J3JsMqUS3mcmVu/ws0K2h1VA/1DQIb6muJhASMewvplm82C46WNDLAUr74iomv/EEPFXqRnd6fTGGg5T9+jF3CrAm8d6vu58zEC+4jrflxgPmz4SKO9rEo/2OpZdaKBWJPVajPn849ZlbhF4UhyZnx6LjlyZ/kXv5Tw9urjqZSF2VbDB1OnPQl1vsdpMHMktNdS9Fb8Su1hjtTOZvqMhwwfqUFRKjQ+fzem9Xu5pZ98UT6ZElplnT1iMEdwdUv5sYb1Jm2q14WFmdGZF9dWhvhgFWUjyhhIBRv4sZAUHPzQ48CG5UqtT/4p7i8ERfWGi+rio76HM07zEEGvg++MOlHu7CPncHu5I2tmphbmkiOSpYeaBTbmOTo9EBNWbA5X64qXtCh/VGCB05d4FrHeg54hlJQGFZgG5JYB2jaYWzNlZXqa6MYaA+YTKjj9LM8iRqDo8I4wSBuNCdiYTU0MZES0cVRf1STamb4XKIzL84ZQ1KLjWWnj35pCCZVL2lh87HvhTFtYsdxnbFj6UmTW7se2nHxHGO6NFVrD2tLywngZZdCo2ZbxvJRVncfwBXuBS49dXvxuBt6o3NzO093/Mqk4Ye9dP/YAikhVWpfnntRBendx3q/o/ZEnT5a/CO4kcAj62M/QpqW5Wguss1AqTbqe+h+R0gTP3aXlrEkcCGwOa52w2imvZ3Ld6JXyc7+U8tamKXK2ogSpnY+nquV2w0dqXVJFx2ZnrM0p+QremEIWA/ijriMgrzGsFs2GD8zdsDw5PT/akeowaFC1Wm8xd0kS/7LKhkGWO6jhLicORLd2GVywwSVtZArc6O6lGdpGc67BASMOKs2qD9cT9OwEeEtxmHccpSqWZyb5NyMVNvyk028XHH6VdMRAI5Lqxt0/sips6RrrH0x1GK/JyRE1JQnIBEeMPHB6bKn/UqW8TMSbxI9kXfpPQnBNBGJKT+HFIW8NZguRIiVRinfmoRluXnWtOjwaBtcI/u6x/sGlDsNPcrKPTUmmlHxej4z8AOQEb0whHvK5l7q5LYTq6v9i3O6U2yca6lUMDxSmqi687v56ldUejAW9s0/BNfbYIrJ24jFYLL57WrsbZ56AIXZTKmvd+KPwlYA1jfpZ9im4+9R01ynM0HvWrd8duA8DKbCUUjMcW29fotbRxNtncXuzdjczasnNSXXw2GRbouKWr43i+wCMEyTfD63gAikkNU/hRKrk19FoaioaGAQMQn1cpAygedwK1MbIxP1Wd42CFdyhjUWi2eUd8+T88IiYOVHGsB7FvsxyCO4R/binLr2GLWIVVJVo8IpNDSy2WYKoGjqrVfaoqNJbc/Q5JvN0Jfk53/4AobHF4R/vAnedVYVzhk1R1yXhbT5WuVX+saWKwZ2gfZNXX4JfT7SOmrbji6OO2mj/1KA2Rakx1lk4D/4gZoPlYWWLXo4KXA2OT0aQpvGJRHy8qLXH71UIa9uZlkOdezjPVuaSF6uVcfDIWVXJFOPbw7HK2VUMnMSb3jJOGGXb9CyCVULDqLPcmRBtPLC+Sqq2omNGtVXKW90zLClFh2rcY9P79u+f2g8cbcPJhSm5t/zDKVbA2JYK3FZsJPHwI5eoZJqR0hzsBUqCq1+t7K/tWOriHChnMAh3crrmO2oV/X3qOlZCmgDrBpQtOv+RxofTrWqhRCCqyxgqbAv7vUphbWe1fXfnHs5DlblVg9XK+N2XJGSakeoLRjP4AbwYYTxjJHesUXJKTRdw9xj9ta8nH1bcIpwv3gho7s7OYajNqmM0NKyk4TSPjtxfZXr9M2xjSc2c4ezuQBJTtRnIditsmIoc1WWaqoNL+wJz/+ia1+4RIeVOFHhIA6CSMLQ4EUvT3afqi3QXIts0Gg1qSKI6p1a07dNB5dvjZs9i6vDWPckb6EAYTI31piNH1Bc1anYh7cy//MzhxvvDq/lSyqqGqhuCQfB0nQ5FUNcs6Dwx/Ay9eZMAe168W8B/BnE7P4mpXZFEb2jZ3zrRnhsvW6uWsyrYMrVGxq5gydUmUn5hIYlUQOpuIB+8gyKo7vnUe+0J8Gvds9BDfr/yK+3G4NTA1ngJ1pJrXDN0b0jIb3cx1wRb+cIsqpdCf/2GuOQug7ta0xLtbBDQ7Pe1fLpJvn1yjtbR+6zGf7FfxAMDZ3+lNqu/DiYA72yd4i0B5zXEW/dLr7qufyARdoMSQm3CrJ3z+rSzfbq2bl5r1ufVzr36orJT+iByUiY9iQT1p8Cd1HpNW2/1gFlydzFVNinJYyV5pRFmRzjcYVF198rsQ8mFaT17sj7WCjiz8cHplenb2JZnGIcYr1nYK5WZJApMIZWXdzeHDBbEZBA12z2u85jz3voW//z0yGAKnNL+dfRxt6+93ewSZuM2jykMRqt1+0wf/XYK+T3qt4kvGafJ5PcZWGsElNQljOrJxib1RMJYt39ivANFEf1W6b1av+ZeaS/uZYtcgZHdooyEunKrqPcxWL2gZHRx+3yTcrRVLxmc75xJNC/aHffrWvQ3+ofH1XJ2KUem1tA5pWyGGiVhCguwpAJ9NgpJgERAw3x1k0rhVbQFm9KZK2LFjfqgLqVkZt8xKIJH6G/gWrKPcnv69ix6NXMJs4VP90dBd7tH6xDl4N4c5cn19nptEoUg093jDzklgSDP2TtC+6Cw8HLlW30vMc4UFb3ByHJGwEW8qgHljNU3a4JkHXX3f/MB2f36ELPqjlwMa1NXLdlKL1tLk5lCWpXa7Ez3GH0anblRj3/oZi44ZkJQ3f/1djcqs6kfvOeG/iPLkercvIzygprIOT7Tc4+FmJ9JOognN9LKy39TjO3zlYhvix0x0Rtt1RIQasJvW/+zsDbQ3uSNBr2+KFp9J532NI9hJtsVgSQy2ozbvu5noSBC91TalS1JBBSTbH2odsTp1I70obZmrdWvcXIvt85p1GjbVenc2hp0mpnFFrAJTBZBXvGr4P8Wd7Cz3h3t8hpDbOYBGr2ZUnWW3pbfGOcehJkHQ4Zd7k4z+4GPtsJVh6eoh+HKeG8z8C+Qyxezc2SwpWCRXFH5GIsS4yF1TKpDSmzztvlvwtykaaCynHqKO6NPfsxr6Gh3qwRSy1P5IrShu568RQQU+RMv7XmpN9RL8XYGXFYUvQs/Zq66SakQ+OqlUiRx79mmR5pue5haajSWUEqM4lLqbT1N97h34+5choVaRTcxcsG9G8xmg5U/5r7QDR7YYGlGx91PP/ivbHhp5iVAwOy4JXYL2LLhzOgZwNzQXxdERCyu6qYnu0HWZzsCVp+S/TgsOLLND84F1nQGFcK0PzdD27pA2Wb9txLxd48ehO5aOykZaY7nnbrlHcojn2Xlni5m2X2eeQ/I/G2HIiTkR0K/QXQpEIZcHXnbRxcesJZmU/LZprqacA34ZINqRSI8OMaElN4K0aSrP//B5aXnHjmdnbO3iG731UXqAP4N/3/+h2yfRD8BxPGX0KvoEeUDHQ+AvG1iq9lgjncv+0Du+A4u8opuyLPGBT7fILKajZahyEIjCC9It0mlq/IPnBcKHIUF9oK0c6Vo2V/ErLdzSmtETE8FeUYB0R0weH9BMi+Rfiu/5DhL2hTlQklpL2UYyv/MLq0qtZEgKaucvvPKX4Fkg8Hn0pbJGvwNviZvswn8uqH73m4Q2dDZ2wl+mZ3KvoladFXfelP+iI82GC7rwNENSohVwoKVqvznTc3b0V2m6yKSfi0g/UbKJ5EK8oF3vfSF16IXpMfRLaD7DX3Xjbmfbg39LDcPY8KSLhbti9ei3yPL9XO9cwr6E+OtethDrcNtS2nk7Ap2QBWjbyuylZTYiooU3ZUrwKaP2P5KErmZzbGRSZV25KfYDIHGZklfPnLwEGudO+hW5MpT4N5xC+oOk8k0D/iKwXmGI1e264XPCBH5/uAOzj1c8NU452RZIcveRpIV0C11rYGyB7jgnzO+Vd9D9gjdlNqOYldxPy8v78jqpXQLswQpjpc7eXT1croZqL+uY3Q+E5cD3ve8E4v7Z6w0kdFXVRUBxU/CQruZ5bBJwKmitDOb9GcAzAQQANaCtTQZWUeno0PafijGNaTjvXZI96fWDP+K0kb4bwOc5aK297bj/7q+947jM/hlu49vLGXh41/Mc5GEy6fnjLgbaO/2V/kl3Vf4tlQfDuF8nkct89QwMoa7elzzo6GdxY3zp+7HKkO4ejdqWb2VUaXDPQtgaU9DPRtr58zr4eQc/R/pGMzXAD8d+vIAfv7RKlitzM39ydEEWAsGEODkT6pPQ6hqwJmdJn1jLqJ0o8L7R3oYkpkqD0bTHC2paQE7rbJEOPUQJCTJgby30E3o5l02izOgAXvMtcp3H/HeaWsNEjUgww21jWusmneNqikeB2xTl/kZac8TlTImrM42qkhYXojp/Q3VdoJ66b3Gr7oIta0czampm6TO0PYWaW9MazpICuaZuyDzM8DmuZ4ehKfuR2QGapqoX8RQ5neAbTLsStC6wNZb0FTYU5tI8Q5pF9eD0x10vgdwE/p+hYmIdpYrseqEuKo9PMB8B1idAUoN5A7PSbzD+DFnfBpw3PhC4gfQP0VVmgeEZ7khBT5tvAWcjY9YRI6zPCu5osJP4fk8OhUuDOZgPgaoMDy346MY7ysOr96FGqjg06ia1uoH854FAd5ih6OFBUmsafpfmx2AAY0MAHzhmowQig8jjOidiKG08h5rizhllhSfI6hED9yYi6hC85RxFkZQGwZkgc+VLaL6Tx4uJniDDpKaw+8DIkyGTBrRJ2TI1KHWEeO0RESLEVFor9ChbDmgX4+q46wQnjL9LFbmc0Ed9aMcM66fVhSyM8MV8X3RrNOgUQPby0pWPYuYSXkrZMyRTSksK9nNGtuHawopMQlNUJ9aiT5eSN2ey2FxUT2kJkNlQs7V3qZg79cqpt/086QwoR7DBol4GRIxvvoi0txXIQmimicOWGpbm7X4174FOOW1wBAGwkI4CA+lQelQBpQJEaAsKBsiQjlQbvKSH1IKUriZIsVKlCpTrkIlsioUVDR0DNWYWNg4uHj4BIRExCSkZOQUlFTUNLR09BAGRigTMwsrGzsHpxq16tSnc2nQyK2Jh5dPM78Wrdq0C+jQqUu3oJCwHhFRvWL69ItLGDBoyLARo8aMmzBpyrQZs+bMS1qwKGXJsjXoDt/wWHQqmjY51C9+gByCERTDCZKimXD/3u9eLZ/4O+j/ztTyyKZ2g5CF+z/FEQHBCIrhBEnRDJfX2EAAQnCQ7MEyjKB0Jhc1DbmZOW1Jwy1AUnSY82DrjFYBOUOAGhwEQAhG5MkVAEIwgmI4Uc8pmEpa1WKtNbO1sKwjkU+E/380H55+8MhG/zftNqLyyEwynRlJpSuj6EZLhmkMxEd+3Pwxw4c9cyFymSMRzVAsw/DH6vj9Ym977stkJkv6YbwtsDxZZNJBPrLPtETu+/yWnvg4J3OK/jZjon8gEv19zM8zQz2TE1Hh72fU+9obvO+9dC53zfO0X38ZBwAA) format("woff2");unicode-range:U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC}@font-face{font-family:PDAnuphan;font-weight:600;font-style:normal;src:url(data:font/woff2;base64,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) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}`;
const PAGE_W = 794, PAGE_H = 1123, PAGE_PAD = 56, FOOT_H = 30;
const DOC_CSS = `
.pd-page{width:${PAGE_W}px;height:${PAGE_H}px;background:#fff;color:#1d1c22;font-family:PDAnuphan,"Leelawadee UI",Tahoma,sans-serif;font-size:13px;line-height:1.6;padding:${PAGE_PAD}px ${PAGE_PAD}px 0;box-sizing:border-box;position:relative;overflow:hidden}
.pd-page *{box-sizing:border-box}
.pd-body{height:${PAGE_H - PAGE_PAD - FOOT_H - 18}px;overflow:hidden;display:flex;flex-direction:column;gap:16px}
.pd-eyebrow{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;text-transform:uppercase;color:#7a7686;border-bottom:2px solid #1d1c22;padding-bottom:8px}
.pd-eyebrow b{color:#1d1c22;font-weight:600}
.pd-title{font-size:26px;font-weight:600;line-height:1.3;margin:4px 0 0}
.pd-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 20px;font-size:12.5px}
.pd-meta div{display:grid;gap:1px}
.pd-meta span{font-size:10.5px;text-transform:uppercase;color:#7a7686}
.pd-note{border-left:3px solid #e0a43c;background:#fbf6ec;padding:10px 14px;font-size:12.5px;white-space:pre-wrap}
.pd-note span{display:block;font-size:10.5px;text-transform:uppercase;color:#9a7a3a;margin-bottom:2px}
.pd-table{width:100%;border-collapse:collapse;table-layout:fixed}
.pd-table th{font-size:11px;text-transform:uppercase;color:#7a7686;font-weight:400;text-align:left;padding:6px 10px;border-bottom:1px solid #1d1c22}
.pd-table td{vertical-align:top;padding:10px;border-bottom:1px solid #dddae3;white-space:pre-wrap;overflow-wrap:anywhere}
.pd-sec{font-weight:600}
.pd-sec small{display:block;font-weight:400;color:#7a7686;font-size:11.5px;font-variant-numeric:tabular-nums}
.pd-speak{font-size:14px;line-height:1.7}
.pd-vis{color:#4a4756;font-size:12.5px}
.pd-cmt{background:#fafafc}
.pd-total{display:flex;justify-content:flex-end;gap:18px;font-size:12px;color:#4a4756}
.pd-total b{color:#1d1c22;font-weight:600}
.pd-foot{position:absolute;left:${PAGE_PAD}px;right:${PAGE_PAD}px;bottom:${FOOT_H - 8}px;display:flex;justify-content:space-between;font-size:10.5px;color:#9a97a5;border-top:1px solid #e6e3ec;padding-top:8px}
`;
const pdf = { lib:null, downloads:null, opts:null, pages:[], blobBusy:false };
const PDF_PREFS = "hookstudio.pdf.v1";

function pdfPrefs(){ try{ return JSON.parse(localStorage.getItem(PDF_PREFS)||"{}"); }catch(e){ return {}; } }
function savePdfPrefs(p){ try{ localStorage.setItem(PDF_PREFS, JSON.stringify(p)); }catch(e){} }
function thaiDate(d){ return d.toLocaleDateString("th-TH",{day:"numeric",month:"long",year:"numeric"}); }
function loadScript(src){ return new Promise((res,rej)=>{ const s=document.createElement("script"); s.src=src; s.onload=res; s.onerror=()=>rej(new Error("load")); document.head.appendChild(s); }); }
async function getJsPDF(){
  if(window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
  await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
  return window.jspdf.jsPDF;
}
(function injectDocStyle(){ const st=document.createElement("style"); st.textContent = PDF_FONTS + DOC_CSS; document.head.appendChild(st); })();

function readPdfForm(){
  return { client:$("#pdClient").value.trim(), author:$("#pdAuthor").value.trim(), version:$("#pdVersion").value.trim(),
    note:$("#pdNote").value.trim(), visual:$("#pdVisual").checked, times:$("#pdTimes").checked, comments:$("#pdComments").checked };
}
function docHeaderHTML(s, o, total){
  const meta = [
    ["ลูกค้า", o.client || "—"], ["แพลตฟอร์ม", s.platform], ["ความยาว", `ประมาณ ${Math.round(total)} วินาที (เป้า ${s.target})`],
    ["วันที่", thaiDate(new Date())], ["ผู้เขียนบท", o.author || "—"], ["เวอร์ชัน", o.version || "—"]
  ];
  return `<div class="pd-eyebrow"><b>บทคลิปสั้น</b><span>${esc(s.platform)} · ${s.sections.length} ช่วง</span></div>
    <h1 class="pd-title">${esc(s.title || "ยังไม่มีชื่อบท")}</h1>
    <div class="pd-meta">${meta.map(([k,v])=>`<div><span>${k}</span>${esc(v)}</div>`).join("")}</div>
    ${o.note ? `<div class="pd-note"><span>หมายเหตุถึงลูกค้า</span>${esc(o.note)}</div>` : ""}`;
}
function colgroup(o){
  const cols = ["16%"]; const rest = 84;
  if(o.visual && o.comments) cols.push("38%","26%","20%");
  else if(o.visual) cols.push("50%","34%");
  else if(o.comments) cols.push("58%","26%");
  else cols.push("84%");
  return `<colgroup>${cols.map(w=>`<col style="width:${w}"/>`).join("")}</colgroup>`;
}
function theadHTML(o){ return `<thead><tr><th>ช่วง</th><th>บทพูด</th>${o.visual?"<th>ภาพ / ข้อความบนจอ</th>":""}${o.comments?"<th>ความเห็นลูกค้า</th>":""}</tr></thead>`; }
function rowHTML(x, i, s, o){
  const t = estSeconds(x.text, s.pace);
  return `<tr><td class="pd-sec">${i+1}. ${esc(x.label)}${o.times?`<small>≈ ${Math.max(1,Math.round(t))} วินาที</small>`:""}</td>
    <td class="pd-speak">${esc(x.text.trim()) || '<span style="color:#b3b0bd">—</span>'}</td>
    ${o.visual?`<td class="pd-vis">${esc(x.visual.trim())}</td>`:""}${o.comments?`<td class="pd-cmt"></td>`:""}</tr>`;
}
/* lay rows into A4 pages by measuring real heights */
function buildPdfPages(s, o){
  const meas = $("#pdMeasure"); meas.innerHTML = "";
  const total = s.sections.reduce((a,x)=>a+estSeconds(x.text,s.pace),0);
  const pages = [];
  const newPage = first => {
    const pg = document.createElement("div"); pg.className = "pd-page";
    pg.innerHTML = `<div class="pd-body">${first ? docHeaderHTML(s,o,total) : ""}<table class="pd-table">${colgroup(o)}${theadHTML(o)}<tbody></tbody></table></div><div class="pd-foot"><span></span><span></span></div>`;
    meas.appendChild(pg); pages.push(pg); return pg;
  };
  let pg = newPage(true);
  const fits = p => { const b = p.querySelector(".pd-body"); return b.scrollHeight <= b.clientHeight + 1; };
  s.sections.forEach((x,i) => {
    const tb = pg.querySelector("tbody"); tb.insertAdjacentHTML("beforeend", rowHTML(x,i,s,o));
    if(!fits(pg) && tb.rows.length > 1){ tb.lastElementChild.remove(); pg = newPage(false); pg.querySelector("tbody").insertAdjacentHTML("beforeend", rowHTML(x,i,s,o)); }
  });
  const totalHTML = `<div class="pd-total"><span>รวม <b>${s.sections.length}</b> ช่วง</span><span>เวลาโดยประมาณ <b>${Math.round(total)}</b> วินาที</span></div>`;
  pg.querySelector(".pd-body").insertAdjacentHTML("beforeend", totalHTML);
  if(!fits(pg)){ pg.querySelector(".pd-total").remove(); pg = newPage(false); pg.querySelector("table").remove(); pg.querySelector(".pd-body").insertAdjacentHTML("beforeend", totalHTML); }
  pages.forEach((p,i)=>{ const f = p.querySelectorAll(".pd-foot span"); f[0].textContent = (s.title||"บทคลิป") + (o.client?` · ${o.client}`:""); f[1].textContent = `หน้า ${i+1} / ${pages.length}`; });
  return pages;
}
async function refreshPdfPreview(){
  const s = active(); if(!s) return;
  try { await Promise.all([document.fonts.load('400 16px PDAnuphan','กขค abc'), document.fonts.load('600 16px PDAnuphan','กขค abc')]); } catch(e){}
  const o = readPdfForm(); pdf.opts = o;
  const pages = buildPdfPages(s, o);
  const pv = $("#pdPreview"); pv.innerHTML = "";
  pages.forEach(p => { const w = document.createElement("div"); w.className = "pd-thumb"; w.appendChild(p.cloneNode(true)); pv.appendChild(w); });
  $("#pdCount").textContent = `${pages.length} หน้า A4`;
  pdf.pages = pages;
}
let pdfTimer;
function schedulePreview(){ clearTimeout(pdfTimer); pdfTimer = setTimeout(refreshPdfPreview, 250); }

function openPdf(){
  const s = active(); if(!s) return;
  if(pending[s.id]) store.flush(s.id);
  const p = pdfPrefs();
  $("#pdAuthor").value = p.author || ""; $("#pdClient").value = s.client || "";
  $("#pdVersion").value = s.version || "ร่างที่ 1"; $("#pdNote").value = s.clientNote || "";
  $("#pdVisual").checked = p.visual !== false; $("#pdTimes").checked = p.times !== false; $("#pdComments").checked = !!p.comments;
  $("#pdStatus").textContent = "";
  $("#pdfModal").hidden = false; refreshPdfPreview(); $("#pdClient").focus();
}
function closePdf(){ $("#pdfModal").hidden = true; $("#pdMeasure").innerHTML = ""; }

async function rasterize(pageEl){
  const xml = new XMLSerializer().serializeToString(pageEl);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}"><foreignObject x="0" y="0" width="${PAGE_W}" height="${PAGE_H}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${PDF_FONTS}${DOC_CSS}</style>${xml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const scale = 2, c = document.createElement("canvas");
  c.width = PAGE_W*scale; c.height = PAGE_H*scale;
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0,0,c.width,c.height);
  ctx.scale(scale,scale);
  ctx.drawImage(img,0,0);
  await new Promise(r=>setTimeout(r,60));          // let embedded fonts settle, then draw again
  ctx.fillRect(0,0,PAGE_W,PAGE_H); ctx.drawImage(img,0,0);
  return c.toDataURL("image/jpeg", 0.92);
}
function pdfFileName(s, o){
  const base = (s.title || "บทคลิป").replace(/[\\/:*?"<>|]+/g," ").trim().slice(0,80) || "บทคลิป";
  return base + (o.version ? ` - ${o.version.replace(/[\\/:*?"<>|]+/g," ")}` : "") + ".pdf";
}
async function exportPdf(){
  const s = active(); if(!s || pdf.blobBusy) return;
  const btn = $("#pdGo"), st = $("#pdStatus");
  pdf.blobBusy = true; btn.disabled = true; st.textContent = "กำลังสร้าง PDF…";
  const o = readPdfForm();
  s.client = o.client; s.version = o.version; s.clientNote = o.note; touch(s);
  savePdfPrefs({author:o.author, visual:o.visual, times:o.times, comments:o.comments});
  try{
    await refreshPdfPreview();
    const JsPDF = await getJsPDF();
    const doc = new JsPDF({unit:"pt", format:"a4", compress:true});
    for(let i=0;i<pdf.pages.length;i++){
      st.textContent = `กำลังสร้างหน้า ${i+1} / ${pdf.pages.length}…`;
      const data = await rasterize(pdf.pages[i]);
      if(i) doc.addPage();
      doc.addImage(data, "JPEG", 0, 0, 595.28, 841.89);
    }
    doc.setProperties({title: s.title || "บทคลิป", author: o.author || ""});
    const blob = doc.output("blob"), name = pdfFileName(s, o);
    if(pdf.downloads){
      try { await pdf.downloads.save({filename:name, data:blob}); st.textContent = "บันทึก PDF แล้ว"; }
      catch(e){ st.textContent = e && e.code==="declined" ? "ยกเลิกการบันทึกแล้ว" : e && e.code==="rate_limited" ? "มีหน้าต่างบันทึกเปิดอยู่ ลองอีกครั้งในอีกสักครู่" : "บันทึกไฟล์ในหน้านี้ไม่ได้"; }
    } else {
      const url = URL.createObjectURL(blob); const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 4000);
      st.textContent = "ดาวน์โหลด PDF แล้ว ดูในโฟลเดอร์ Downloads";
    }
  } catch(e){
    st.textContent = e && e.message==="load" ? "โหลดตัวสร้าง PDF ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่" : "สร้าง PDF ไม่สำเร็จ ลองใหม่อีกครั้ง";
  }
  pdf.blobBusy = false; btn.disabled = false;
}
$("#pdfModal").addEventListener("input", e => { if(e.target.closest(".pd-form")) schedulePreview(); });
$("#pdfModal").addEventListener("click", e => { if(e.target.id==="pdfModal" || e.target.closest("#pdClose")) closePdf(); if(e.target.closest("#pdGo")) exportPdf(); });
document.addEventListener("keydown", e => { if(e.key==="Escape" && !$("#pdfModal").hidden) closePdf(); });
if(window.claude && typeof window.claude.use === "function"){ window.claude.use("downloads").then(d=>{ pdf.downloads = d; }).catch(()=>{}); }

/* ---------- boot ---------- */
renderList(); renderEditor(); renderStoreNote();
store.init();
initAI();
})();
