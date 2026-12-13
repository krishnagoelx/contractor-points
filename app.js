/* Points — a contractor's record of what brands owe him. */
(function(){
"use strict";
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const KEY="points.v1";
const R=window.REGISTRY;
const byId=Object.fromEntries(R.map(b=>[b.id,b]));
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const todayISO=()=>new Date().toISOString().slice(0,10);
const days=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5);
const inr=n=>"₹"+Math.round(n).toLocaleString("en-IN");
const fmtDate=d=>{try{return new Date(d).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"2-digit"})}catch(e){return d}};

let S={entries:[],settings:{}};
function load(){try{const raw=localStorage.getItem(KEY);if(raw)S=Object.assign({entries:[],settings:{}},JSON.parse(raw))}catch(e){}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){toast("Storage full — export and clear old entries")}}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);

/* photos live in IndexedDB so a phone full of coupon shots does not fill localStorage */
let dbp=null;
function db(){if(dbp)return dbp;dbp=new Promise((res,rej)=>{const r=indexedDB.open("points-photos",1);
  r.onupgradeneeded=()=>r.result.createObjectStore("p");
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return dbp}
async function putPhoto(id,dataUrl){try{const d=await db();return await new Promise((res,rej)=>{const t=d.transaction("p","readwrite");t.objectStore("p").put(dataUrl,id);t.oncomplete=res;t.onerror=()=>rej(t.error)})}catch(e){}}
async function getPhoto(id){try{const d=await db();return await new Promise((res,rej)=>{const t=d.transaction("p","readonly");const q=t.objectStore("p").get(id);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}catch(e){return null}}

function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("on");clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove("on"),2600)}

/* ---------- smart read of a bill line or a note ---------- */
const ALIASES={
 ultratech:["ultratech","ultra tech","utec","utecpass","utec pass"],
 acc:["acc cement","acc suraksha","acc "],
 ambuja:["ambuja","abhimaan","rewards connect","rewardshub","adani cement"],
 jklakshmi:["jk lakshmi","jkl","vishwas"],
 dalmia:["dalmia","rcf masters","dalmia masters"],
 shree:["shree","bangur","nirman mitra"],
 asianpaints:["asian paint","asian paints","masterstroke","apcolite","royale","tractor emulsion","smartcare"],
 berger:["berger","suvidha","weathercoat","luxol"],
 nerolac:["nerolac","rrk","rishta rangon","pragati","kansai"],
 dulux:["dulux","akzo","connect india"],
 birlawhite:["birla white","white seal","wallseal","wall putty","putty"],
 indigo:["indigo paint","indigo","decor club"],
 astral:["astral","cpvc astral"],
 prince:["prince pipe","prince","udaan"],
 ashirvad:["ashirvad","experts club"],
 supreme:["supreme pipe","supreme pariwar","pariwar"],
 finolex:["finolex","super plumber"],
 gresbond:["gresbond","kajaria gresbond","tile adhesive","adhesive gresbond"],
 somany:["somany","rishtey"],
 johnson:["johnson","nayak","h&r"],
 varmora:["varmora","sankalp"],
 cera:["cera","starplumber","star plumber"],
 jaquar:["jaquar","jaquar connect"],
 hindware:["hindware","plumber no.1","samriddhi"],
 parryware:["parryware","bandhan","utsav"],
 fevicol:["fevicol","fccr","champions club","pidilite"],
 drfixit:["dr fixit","dr. fixit","fixit","cwc","waterproofing club"],
 havells:["havells","eplus","crabtree"],
 anchor:["anchor","smart saver"],
 polycab:["polycab","experts loyalty"],
 rrkabel:["rr kabel","rrkabel","rr connect"],
 legrand:["legrand","mylegrand"]
};
function guessBrand(t){
  const s=" "+t.toLowerCase()+" ";
  let best=null,bestLen=0;
  for(const id in ALIASES){
    for(const a of ALIASES[id]){
      const needle=a.trim();
      if(needle.length>2 && s.includes(" "+needle) && needle.length>bestLen){best=id;bestLen=needle.length}
    }
  }
  return best;
}
function parseSmart(t){
  const out={raw:t};
  out.brandId=guessBrand(t);
  const q=t.match(/(\d+(?:\.\d+)?)\s*(bags?|bora|bori|bucket|packs?|pieces?|pcs|coil|box|litres?|ltr|tins?|sheets?)\b/i);
  if(q)out.qty=q[1];
  const v=t.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/i);
  if(v)out.value=v[1].replace(/,/g,"");
  const code=t.match(/\b(\d[\d\s-]{5,22}\d)\b/);
  if(code)out.code=code[1].trim();
  const d=t.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
  if(d){const y=d[3]?(d[3].length===2?"20"+d[3]:d[3]):String(new Date().getFullYear());
    const iso=`${y}-${String(d[2]).padStart(2,"0")}-${String(d[1]).padStart(2,"0")}`;
    if(!isNaN(new Date(iso)))out.date=iso}
  if(!out.date){const m=t.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i);
    if(m){const mo=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(m[2].toLowerCase())+1;
      const y=new Date().getFullYear();out.date=`${y}-${String(mo).padStart(2,"0")}-${String(m[1]).padStart(2,"0")}`}}
  return out;
}

/* ---------- entry store ---------- */
function addEntry(e){e.id=e.id||newId();e.created=e.created||new Date().toISOString();S.entries.unshift(e);save();return e}
function updEntry(id,patch){const e=S.entries.find(x=>x.id===id);if(e){Object.assign(e,patch);save()}return e}
function delEntry(id){S.entries=S.entries.filter(x=>x.id!==id);save()}
const active=()=>S.entries.filter(e=>e.status!=="paid");
function brandTotals(id){
  const list=S.entries.filter(e=>e.brand===id);
  const pts=list.filter(e=>e.status!=="paid").reduce((a,e)=>a+(Number(e.points)||0),0);
  const paid=list.filter(e=>e.status==="paid").reduce((a,e)=>a+(Number(e.points)||0),0);
  const value=list.reduce((a,e)=>a+(Number(e.value)||0),0);
  const waiting=list.filter(e=>["logged","submitted","stalled"].includes(e.status));
  return {list,pts,paid,value,waiting};
}

/* ---------- navigation ---------- */
function go(name){
  $$(".screen").forEach(s=>s.classList.toggle("on",s.id==="screen-"+name));
  $$(".nav button").forEach(b=>b.classList.toggle("on",b.dataset.go===name));
  window.scrollTo({top:0,behavior:"instant"});
  if(name==="home")renderHome();
  if(name==="brands")renderBrands();
  if(name==="money")renderMoney();
  if(name==="add")fillBrandSelect();
}
function openSheet(id){$(id).classList.add("on")}
function closeSheets(){$$(".sheet").forEach(s=>s.classList.remove("on"))}

/* ---------- photo capture ---------- */
let pendingPhoto=null;
function readFile(file){return new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(file)})}
async function shrink(dataUrl,max){const img=new Image();await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=dataUrl});
  const sc=Math.min(1,max/Math.max(img.width,img.height));
  const c=document.createElement("canvas");c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  return c.toDataURL("image/jpeg",0.62)}

function initAdd(){
  fillBrandSelect();
  $("#f-date").value=todayISO();
  $("#btn-photo").onclick=()=>$("#photo-input").click();
  $("#photo-input").onchange=async ev=>{
    const f=ev.target.files&&ev.target.files[0];if(!f)return;
    const raw=await readFile(f);pendingPhoto=await shrink(raw,900);
    const p=$("#photo-preview");p.src=pendingPhoto;p.style.display="block";
    toast("Photo kept with this entry");
  };
  $("#btn-parse").onclick=()=>{
    const t=$("#smart").value.trim();if(!t){toast("Paste a line first");return}
    const p=parseSmart(t);
    if(p.brandId)$("#f-brand").value=p.brandId;
    if(p.qty)$("#f-qty").value=p.qty;
    if(p.value)$("#f-value").value=p.value;
    if(p.code)$("#f-code").value=p.code;
    if(p.date)$("#f-date").value=p.date;
    const hint=$("#add-hint");hint.style.display="block";
    const b=p.brandId?byId[p.brandId]:null;
    hint.innerHTML=b
      ? `<b>${esc(b.brand)} · ${esc(b.programme)}</b><br>${esc(b.earn)}<br><span class="tiny">Read it wrong? Change the brand above.</span>`
      : "No brand recognised. Pick the brand yourself, then save.";
  };
  $("#btn-save").onclick=async()=>{
    const brand=$("#f-brand").value;
    if(!brand){toast("Pick a brand");return}
    const e=addEntry({
      brand,product:$("#f-product").value.trim(),qty:$("#f-qty").value.trim(),
      value:$("#f-value").value.replace(/[^\d.]/g,""),code:$("#f-code").value.trim(),
      points:$("#f-points").value.replace(/[^\d.]/g,""),dealer:$("#f-dealer").value.trim(),
      date:$("#f-date").value||todayISO(),status:$("#f-status").value,photo:!!pendingPhoto
    });
    if(pendingPhoto){await putPhoto(e.id,pendingPhoto);pendingPhoto=null}
    ["#f-product","#f-qty","#f-value","#f-code","#f-points","#f-dealer"].forEach(s=>$(s).value="");
    $("#photo-preview").style.display="none";$("#smart").value="";$("#add-hint").style.display="none";
    $("#f-date").value=todayISO();$("#f-status").value="logged";
    toast("Saved");go("home");
  };
}
function fillBrandSelect(){
  const sel=$("#f-brand");if(sel.options.length)return;
  const cats=[...new Set(R.map(b=>b.cat))];
  sel.innerHTML='<option value="">Choose brand</option>'+cats.map(c=>
    `<optgroup label="${esc(c)}">`+R.filter(b=>b.cat===c).map(b=>`<option value="${b.id}">${esc(b.brand)} — ${esc(b.programme)}</option>`).join("")+"</optgroup>").join("");
}

/* ---------- home ---------- */
function renderHome(){
  const act=active();
  const brandsInPlay=new Set(act.map(e=>e.brand));
  const cashKnown=act.filter(e=>e.brand==="gresbond").reduce((a,e)=>a+(Number(e.points)||0),0);
  const totalPoints=act.reduce((a,e)=>a+(Number(e.points)||0),0);
  const waiting=act.filter(e=>["logged","submitted","stalled"].includes(e.status)).length;
  $("#home-total").textContent=cashKnown>0?inr(cashKnown):(totalPoints>0?totalPoints+" pts":"₹0");
  $("#home-total-sub").textContent=totalPoints>0
    ? (cashKnown>0?`plus ${totalPoints-cashKnown} points in other brands`:`${brandsInPlay.size} brand${brandsInPlay.size===1?"":"s"} · cash value set by each brand's catalogue`)
    : "Nothing logged yet. Add the first coupon and this becomes a running account.";
  $("#stat-waiting").textContent=waiting;
  $("#stat-brands").textContent=brandsInPlay.size;

  const acts=computeActions();
  $("#actions-count").textContent=acts.length?acts.length+" open":"";
  if(!S.entries.length){
    $("#home-actions").innerHTML=`<div class="empty">Nothing logged yet.<br><br>Photograph the coupon in your pocket, or type the code, and this list starts working.</div>
      <button class="btn primary" style="margin-top:4px" data-act="addfirst">Log the first one</button>`;
    $("#home-recent").innerHTML=`<div class="empty">No entries yet.</div>`;
    return;
  }
  $("#home-actions").innerHTML=acts.length?acts.map((a,i)=>`
    <div class="todo"><div class="n">${i+1}</div><div style="flex:1">
      <div style="font-weight:600;font-size:14.5px">${a.title}</div>
      <div class="why">${a.why}</div>
      <button class="btn sm ${i===0?"primary":""}" style="margin-top:9px" data-act="${a.key}" data-brand="${a.brand||""}">${a.cta}</button>
    </div></div>`).join(""):`<div class="empty">Nothing urgent. Every code you have logged is credited or already paid.<br><br>Log the next purchase as you make it and this list fills itself.</div>`;

  const recent=act.slice(0,5);
  $("#home-recent").innerHTML=recent.length?recent.map(e=>{
    const b=byId[e.brand]||{brand:e.brand,ini:"?",color:"#888"};
    return `<div class="ledger"><span class="tag" style="background:${b.color}22;color:${b.color}">${esc(b.ini)}</span>
      <div><div style="font-weight:560">${esc(b.brand)} <span class="muted">${esc(e.product||"")}</span></div>
      <div class="tiny muted">${fmtDate(e.date)} · ${statusLabel(e.status)}</div></div>
      <div class="d">${e.points?e.points+" pts":(e.value?inr(Number(e.value)):"")}</div></div>`;
  }).join(""):`<div class="empty">No entries yet.</div>`;
}
function statusLabel(s){return {logged:"code with me",submitted:"sent, awaiting credit",credited:"credited",stalled:"stuck, no credit",paid:"paid out"}[s]||s}

function computeActions(){
  const out=[];const now=new Date().toISOString().slice(0,10);
  const byBrand={};
  active().forEach(e=>{(byBrand[e.brand]=byBrand[e.brand]||[]).push(e)});

  // 1. money stuck: sent or flagged stalled and no credit
  Object.entries(byBrand).forEach(([id,list])=>{
    const stuck=list.filter(e=>e.status==="stalled"||(e.status==="submitted"&&days(e.filedOn||e.date,now)>21));
    if(stuck.length){
      const pts=stuck.reduce((a,e)=>a+(Number(e.points)||0),0);
      const oldest=Math.max(...stuck.map(e=>days(e.date,now)));
      out.push({key:"chase",brand:id,title:`Chase ${byId[id]?byId[id].brand:id}: ${stuck.length} purchase${stuck.length>1?"s":""} uncredited`,
        why:`Oldest is ${oldest} days old${pts?` · ${pts} points`:` · ${inr(stuck.reduce((a,e)=>a+(Number(e.value)||0),0))} of bills`}. A written chase with dates and codes is what moves these.`,
        cta:"Write the chase"});
    }
  });
  // 2. codes sitting unsent
  Object.entries(byBrand).forEach(([id,list])=>{
    const sitting=list.filter(e=>e.status==="logged"&&days(e.date,now)>7);
    if(sitting.length){
      const b=byId[id]||{brand:id};
      out.push({key:"route",brand:id,title:`${sitting.length} code${sitting.length>1?"s":""} with you, not sent to ${b.brand}`,
        why:`Sitting ${Math.max(...sitting.map(e=>days(e.date,now)))} days. ${b.programme?b.programme+" closes schemes on its own dates, so a code left in a drawer is the most common way this money is lost.":"Send them."}`,
        cta:"See the route"});
    }
  });
  // 3. photo but no code
  const noCode=active().filter(e=>e.photo&&!e.code);
  if(noCode.length)out.push({key:"nocode",brand:noCode[0].brand,title:`${noCode.length} photo${noCode.length>1?"s":""} with no code written down`,
    why:"The photo is the proof but the code is the claim. Open the entry, read the code off the photo and type it in.",
    cta:"Open the first one"});
  // 4. financial year end
  const m=new Date().getMonth()+1;
  if((m===2||m===3)&&active().length){
    out.push({key:"fy",brand:"",title:"Redeem before 31 March",
      why:"The Indian financial year closes on 31 March. Programmes that measure redemption by the year, like Asian Paints, reset their eligibility then. Take what is redeemable now rather than in April.",
      cta:"See balances"});
  }
  // 5. weekly check
  if(!out.length&&active().length)out.push({key:"check",brand:"",title:"Sunday check: open each app once",
    why:"Ten minutes, once a week: open each brand app, note the balance, and log anything the dealer billed to the wrong number while you still remember the bill.",
    cta:"Open the brand list"});
  return out.slice(0,5);
}

/* ---------- brands ---------- */
let catFilter="All";
function renderBrands(){
  const cats=["All",...[...new Set(R.map(b=>b.cat))]];
  $("#cat-chips").innerHTML=cats.map(c=>`<button class="chip ${c===catFilter?"on":""}" data-cat="${c}">${c}</button>`).join("");
  $("#cat-chips").onclick=e=>{const c=e.target.dataset.cat;if(!c)return;catFilter=c;renderBrands()};
  const q=($("#brand-search").value||"").toLowerCase().trim();
  const list=R.filter(b=>(catFilter==="All"||b.cat===catFilter)&&
    (!q||(b.brand+" "+b.programme+" "+b.cat+" "+b.who).toLowerCase().includes(q)));
  $("#brand-list").innerHTML=list.map(b=>{
    const t=brandTotals(b.id);
    return `<div class="brandrow" data-brand="${b.id}">
      <div class="ini" style="background:${b.color}">${esc(b.ini)}</div>
      <div style="flex:1;min-width:0">
        <div class="t">${esc(b.brand)}</div>
        <div class="p">${esc(b.programme)}</div>
        <div class="tiny muted" style="margin-top:4px">${esc(b.pays)} · ${esc(b.lands)}</div>
      </div>
      <div class="v">${t.pts?`<b class="mono">${t.pts}</b><div class="tiny muted">pts</div>`:`<span class="tiny muted">—</span>`}</div>
    </div>`}).join("")||`<div class="empty">No brand matches that.</div>`;
  $("#registry-line").textContent=`${R.length} programmes across cement, paint, pipes, tiles, sanitary, adhesives and electrical. Each one read on the brand's own page on 14 Dec 2026.`;
  $("#registry-foot").textContent="Thresholds and payouts are what each brand publishes. Where a brand does not publish its minimum, the row says so rather than guessing.";
  $("#brand-list").onclick=e=>{const row=e.target.closest("[data-brand]");if(row)openBrand(row.dataset.brand)};
}

function openBrand(id){
  const b=byId[id];if(!b)return;
  const t=brandTotals(id);
  $("#sheet-brand-body").innerHTML=`
    <div class="row"><div class="ini" style="background:${b.color};width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:#fff;font-weight:700">${esc(b.ini)}</div>
      <div><h2>${esc(b.brand)}</h2><div class="muted small">${esc(b.programme)}</div></div></div>
    <div class="kv">
      <b>Who</b><div>${esc(b.who)}</div>
      <b>How you earn</b><div>${esc(b.earn)}</div>
      <b>Pays</b><div>${esc(b.pays)}</div>
      <b>Money lands</b><div>${esc(b.lands)}</div>
      <b>Minimum</b><div>${esc(b.threshold)}</div>
      ${b.care?`<b>Care line</b><div>${esc(b.care)}</div>`:""}
      <b>In your book</b><div>${t.pts?t.pts+" points not yet paid":(t.list.length?"nothing live":"nothing yet")}</div>
    </div>
    <h3 style="margin-top:16px">The route, step by step</h3>
    <ol class="steps">${b.how.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>
    <div class="btns" style="margin-top:16px">
      ${b.links.map(l=>`<a class="btn" href="${l.u}" target="_blank" rel="noopener">${esc(l.t)}</a>`).join("")}
      <button class="btn ghost" data-add="${b.id}">Log a purchase with ${esc(b.brand)}</button>
      ${t.waiting.length?`<button class="btn amber" data-chase="${b.id}">Chase ${t.waiting.length} uncredited</button>`:""}
    </div>
    <div class="src">Checked ${esc("14 Dec 2026")} · ${esc(b.conf)}<br>Source: <a href="${b.src}" target="_blank" rel="noopener">${esc(b.src)}</a></div>`;
  openSheet("#sheet-brand");
}

/* ---------- money ---------- */
function renderMoney(){
  const ids=[...new Set(S.entries.map(e=>e.brand))];
  $("#money-list").innerHTML=ids.length?ids.map(id=>{
    const b=byId[id]||{brand:id,ini:"?",color:"#888",pays:"",lands:""};
    const t=brandTotals(id);
    return `<div class="card" style="margin-bottom:10px">
      <div class="row"><div>
        <div style="font-weight:650">${esc(b.brand)}</div>
        <div class="tiny muted">${esc(b.programme||"")}</div></div>
        <div style="margin-left:auto;text-align:right"><b class="mono" style="font-size:19px">${t.pts||0}</b><div class="tiny muted">points</div></div>
      </div>
      ${t.list.length?`<div class="bar"><i style="width:${Math.round((t.list.length-t.waiting.length)/t.list.length*100)}%"></i></div>
      <div class="tiny muted" style="margin-top:6px">${t.list.length-t.waiting.length} of ${t.list.length} credited</div>`:""}
      <div class="row spread" style="margin-top:9px">
        <div class="tiny muted">${esc(b.lands||"")}</div>
        <button class="btn sm" data-brand="${id}">Open</button>
      </div></div>`}).join(""):`<div class="card empty">Nothing logged yet. Add a purchase and each brand gets its own line here.</div>`;
  $("#money-list").onclick=e=>{const b=e.target.dataset.brand;if(b)openBrand(b)};
  const all=S.entries;
  $("#ledger-count").textContent=all.length?all.length+" entries":"";
  $("#ledger").innerHTML=all.length?all.map(e=>{
    const b=byId[e.brand]||{brand:e.brand,ini:"?",color:"#888"};
    return `<div class="ledger"><span class="tag" style="background:${b.color}22;color:${b.color}">${esc(b.ini)}</span>
      <div style="min-width:0"><div style="font-weight:560">${esc(b.brand)} <span class="muted tiny">${esc(e.product||"")}</span></div>
      <div class="tiny muted">${fmtDate(e.date)} · ${esc(e.dealer||"no dealer")}${e.code?" · "+esc(e.code):""} · ${statusLabel(e.status)}</div></div>
      <div class="d"><button class="iconbtn" data-entry="${e.id}">edit</button></div></div>`}).join(""):`<div class="empty">Empty.</div>`;
  $("#ledger").onclick=e=>{const id=e.target.dataset.entry;if(id)editEntry(id)};
}
function editEntry(id){
  const e=S.entries.find(x=>x.id===id);if(!e)return;
  const next={logged:"submitted",submitted:"credited",credited:"paid",stalled:"submitted",paid:"paid"}[e.status];
  const label={submitted:"Mark sent",credited:"Mark credited",paid:"Mark paid",logged:"Mark with me"}[next];
  if(confirm(`${byId[e.brand]?byId[e.brand].brand:e.brand} · ${e.product||"purchase"}\n\nOK to change status to: ${statusLabel(next)}?`)){updEntry(id,{status:next});renderMoney();renderHome();toast("Updated")}
}

/* ---------- chase ---------- */
function chaseFor(id){
  const b=byId[id]||{brand:id,programme:"",care:"",lands:""};
  const t=brandTotals(id);
  const list=(t.waiting.length?t.waiting:t.list).slice().sort((a,c)=>(a.date<c.date?-1:1));
  const name=S.settings.name||"[your name]";
  const phone=S.settings.phone||"[your mobile]";
  const site=S.settings.site||"[your site / area]";
  const lines=list.map(e=>`- ${fmtDate(e.date)} · ${e.product||"purchase"}${e.qty?" "+e.qty:""}${e.value?" · bill "+inr(Number(e.value)):""}${e.code?" · code "+e.code:""}${e.dealer?" · dealer "+e.dealer:""}${e.points?" · "+e.points+" pts":""}`);
  const totalPts=list.reduce((a,e)=>a+(Number(e.points)||0),0);
  const totalVal=list.reduce((a,e)=>a+(Number(e.value)||0),0);
  return `To: ${b.brand}${b.care?" care ("+b.care+")":""}
Subject: ${b.programme||"Loyalty"} points not credited — ${name}, ${site}

Hello,

I am ${name}, a contractor working in ${site}. My registered mobile number with you is ${phone}. I am writing about purchases that have not been credited to my account.

${lines.join("\n")}

That is ${list.length} purchase${list.length>1?"s":""}${totalVal?" worth "+inr(totalVal):""}${totalPts?", "+totalPts+" points":""}.

Please credit the points, or tell me exactly what is missing from my side and I will send it. If a bill was entered against the wrong number, I have the bill copy and the dealer's name above.

Please reply with a reference number for this complaint.

Thank you,
${name}
${phone}`;
}
function openChase(id){
  $("#chase-text").textContent=chaseFor(id);
  const b=byId[id]||{brand:id,care:""};
  $("#chase-foot").textContent=`Written from your own entries. ${b.care?"Care line on file: "+b.care+". ":""}Nothing is sent from here: copy it and send it yourself, so the brand answers you and not an app.`;
  openSheet("#sheet-chase");
}

/* ---------- data, settings, demo ---------- */
const DEMO=[
 {brand:"ultratech",product:"OPC 53 grade",qty:"40 bags",value:"15200",code:"8871 2043 55",points:"",dealer:"Sharma Traders",date:iso(-46),status:"stalled"},
 {brand:"asianpaints",product:"Apcolite Premium Emulsion",qty:"6 buckets",value:"17400",code:"AP-99213",points:"1200",dealer:"Colour Point",date:iso(-38),status:"credited"},
 {brand:"gresbond",product:"Gresbond tile adhesive",qty:"20 bags",value:"7600",code:"GR 55120",points:"380",dealer:"Bala Ji Tiles",date:iso(-21),status:"credited"},
 {brand:"berger",product:"Weathercoat",qty:"4 buckets",value:"9200",code:"BG 7741",points:"240",dealer:"Colour Point",date:iso(-12),status:"submitted"},
 {brand:"havells",product:"Wire 1.5 sq mm",qty:"8 coils",value:"11200",code:"HV 338210",points:"560",dealer:"Goel Electricals",date:iso(-9),status:"logged"},
 {brand:"fevicol",product:"Fevicol SH 20kg",qty:"5 packs",value:"5400",code:"8891234",points:"150",dealer:"Sharma Traders",date:iso(-3),status:"logged"}
];
function iso(off){const d=new Date();d.setDate(d.getDate()+off);return d.toISOString().slice(0,10)}
function settingsHTML(){
  return `<div class="card" style="margin:14px 0">
    <div class="tiny muted">Used only to write chase messages in your name.</div>
    <label class="f"><span>Your name</span><input id="s-name" placeholder="Krishna" value="${esc(S.settings.name||"")}"></label>
    <div class="grid2">
      <label class="f"><span>Mobile with the brands</span><input id="s-phone" inputmode="tel" placeholder="98xxxxxxx" value="${esc(S.settings.phone||"")}"></label>
      <label class="f"><span>Site / area</span><input id="s-site" placeholder="Raj Nagar, Ghaziabad" value="${esc(S.settings.site||"")}"></label>
    </div>
    <button class="btn sm" id="s-save" style="margin-top:12px">Save details</button>
  </div>`;
}
function initData(){
  const panel=$("#sheet-data .panel");
  const h2=panel.querySelector("h2");
  const holder=document.createElement("div");holder.id="settings-holder";
  h2.insertAdjacentElement("afterend",holder);
  holder.innerHTML=settingsHTML();
  holder.addEventListener("click",e=>{
    if(e.target.id!=="s-save")return;
    S.settings={name:$("#s-name").value.trim(),phone:$("#s-phone").value.trim(),site:$("#s-site").value.trim()};
    save();toast("Saved");
  });
  $("#btn-export").onclick=()=>{
    const blob=new Blob([JSON.stringify(S,null,2)],{type:"application/json"});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);
    a.download="points-backup-"+todayISO()+".json";a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  };
  $("#btn-import").onclick=()=>$("#import-input").click();
  $("#import-input").onchange=async ev=>{
    const f=ev.target.files[0];if(!f)return;
    try{const j=JSON.parse(await f.text());
      if(!Array.isArray(j.entries))throw new Error("not a Points backup");
      if(S.entries.length&&!confirm("Replace the entries on this phone with the backup?"))return;
      S={entries:j.entries,settings:j.settings||{}};save();go("home");toast("Backup loaded");
    }catch(err){toast("That file did not read as a backup")}
  };
  $("#btn-demo").onclick=()=>{
    if(S.entries.length&&!confirm("Add 6 example entries to your book? You can erase them later."))return;
    DEMO.forEach(e=>addEntry(Object.assign({},e)));
    closeSheets();go("home");toast("Example entries added");
  };
  $("#btn-wipe").onclick=()=>{
    if(!confirm("Erase every entry on this phone?"))return;
    if(!confirm("Really erase? There is no undo."))return;
    S={entries:[],settings:S.settings};save();closeSheets();go("home");toast("Erased");
  };
}

/* ---------- wiring ---------- */
function init(){
  load();
  $$(".nav button").forEach(b=>b.onclick=()=>go(b.dataset.go));
  $("#btn-menu").onclick=()=>openSheet("#sheet-data");
  $$("[data-close]").forEach(el=>el.onclick=closeSheets);
  $("#brand-search").oninput=renderBrands;
  $("#home-actions").addEventListener("click",e=>{
    const btn=e.target.closest("[data-act]");if(!btn)return;
    const {act,brand}=btn.dataset;
    if(act==="addfirst")go("add");
    else if(act==="chase"&&brand)openChase(brand);
    else if(act==="route"&&brand)openBrand(brand);
    else if(act==="nocode"){
      const e2=active().find(x=>x.photo&&!x.code);
      if(e2){openBrand(e2.brand);toast("Edit the entry at the bottom of Money to add its code")}
    }
    else if(act==="fy")go("money");
    else go("brands");
  });
  $("#sheet-brand").addEventListener("click",e=>{
    const add=e.target.dataset.add,ch=e.target.dataset.chase;
    if(add){closeSheets();go("add");$("#f-brand").value=add;return}
    if(ch){closeSheets();openChase(ch)}
  });
  $("#btn-copy").onclick=async()=>{
    const t=$("#chase-text").textContent;
    try{await navigator.clipboard.writeText(t);toast("Copied")}
    catch(e){const r=document.createRange();r.selectNodeContents($("#chase-text"));
      const sel=getSelection();sel.removeAllRanges();sel.addRange(r);toast("Selected, press copy")}
  };
  $("#btn-share").onclick=async()=>{
    const t=$("#chase-text").textContent;
    if(navigator.share){try{await navigator.share({text:t})}catch(e){}}
    else{try{await navigator.clipboard.writeText(t);toast("Copied, paste it into WhatsApp")}catch(e){toast("Press and hold to copy")}}
  };
  initAdd();initData();
  const h=(location.hash||"").replace("#","");
  go(["add","brands","money"].includes(h)?h:"home");
}
window.PointsBridge={
  go:go,
  setPhoto:d=>{pendingPhoto=d;const p=$("#photo-preview");if(p){p.src=d;p.style.display="block"}},
  refresh:()=>{renderHome();if($("#screen-money").classList.contains("on"))renderMoney()},
  entries:()=>S.entries
};
document.addEventListener("DOMContentLoaded",init);
})();
