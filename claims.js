/* Guided claim + claim record. Runs on the phone, in the user's own apps.
   No automation, no login of ours: it tells him what a code is worth, puts the
   code on the clipboard, opens the brand's own page, and records what happened. */
(function(){
"use strict";
const $=s=>document.querySelector(s);
const q=(sel,root)=>(root||document).querySelector(sel);
const R=window.REGISTRY||[];
const byId=Object.fromEntries(R.map(b=>[b.id,b]));
const today=()=>new Date().toISOString().slice(0,10);
const daysFrom=d=>Math.round((Date.now()-new Date(d+"T00:00:00").getTime())/864e5);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const load=()=>{try{return JSON.parse(localStorage.getItem("points.v1")||"{}")}catch(e){return{}}};
const save=s=>localStorage.setItem("points.v1",JSON.stringify(s));
const LABEL={logged:"not filed",submitted:"filed",credited:"credited",stalled:"stuck",paid:"paid"};
const PILL={logged:"grey",submitted:"warn",credited:"ok",stalled:"bad",paid:"ok"};

/* ---------- shared photo intake ---------- */
function idbGet(){
  return new Promise(res=>{
    const r=indexedDB.open("points-share",1);
    r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("p"))r.result.createObjectStore("p")};
    r.onsuccess=()=>{try{
      const t=r.result.transaction("p","readwrite");const st=t.objectStore("p");const g=st.get("pending");
      g.onsuccess=()=>{const v=g.result;if(v)st.delete("pending");t.oncomplete=()=>res(v);t.onerror=()=>res(v)};
      g.onerror=()=>res(null);
    }catch(e){res(null)}};
    r.onerror=()=>res(null);
  });
}
async function intake(){
  const v=await idbGet();
  if(!v||!window.PointsBridge)return;
  if(v.blob){
    const fr=new FileReader();
    fr.onload=async()=>{
      let src=fr.result;
      try{
        const img=new Image();
        await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=src});
        const sc=Math.min(1,900/Math.max(img.width,img.height));
        const c=document.createElement("canvas");
        c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);
        c.getContext("2d").drawImage(img,0,0,c.width,c.height);
        src=c.toDataURL("image/jpeg",0.62);
      }catch(_){/* keep the original if the canvas refuses */}
      window.PointsBridge.setPhoto(src);window.PointsBridge.go("add");
      toast("Photo from the share sheet is in");
    };
    fr.readAsDataURL(v.blob);
  }else if(v.text){
    const t=$("#smart"); if(t){t.value=v.text; window.PointsBridge.go("add"); setTimeout(()=>$("#btn-parse").click(),300); toast("Text from the share sheet is in")}
  }
}
function toast(m){const t=$("#toast");if(!t)return;t.textContent=m;t.classList.add("on");clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove("on"),2600)}

/* ---------- claim sheet ---------- */
function openClaim(id){
  const s=load(); const e=(s.entries||[]).find(x=>x.id===id); if(!e)return;
  const b=byId[e.brand]||{brand:e.brand,programme:"",links:[],pays:"",lands:"",threshold:""};
  const filed=e.filedOn||"";
  const since=filed?daysFrom(filed):null;
  const link=(b.links||[])[0];
  const sheet=document.createElement("div");
  sheet.className="sheet on"; sheet.id="claim-sheet";
  sheet.innerHTML=`<div class="bg" data-x></div><div class="panel"><div class="grab"></div>
    <div class="row"><div><h2>${esc(b.brand)}</h2><div class="muted small">${esc(b.programme||"")}</div></div>
      <div style="margin-left:auto"><span class="pill ${PILL[e.status]||"grey"}">${LABEL[e.status]||e.status}</span></div></div>
    <div class="kv">
      <b>What you hold</b><div>${e.code?esc(e.code):"no code written down"}${e.product?" · "+esc(e.product):""}${e.value?" · bill ₹"+esc(e.value):""}</div>
      <b>Worth</b><div>${e.points?esc(e.points)+" points":(b.pays?esc(b.pays):"set by the brand")}</div>
      <b>Lands in</b><div>${esc(b.lands||"see the brand app")}</div>
      ${filed?`<b>Filed</b><div>${esc(filed)} · ${since} day${since===1?"":"s"} ago</div>`:""}
    </div>
    <div class="btns" style="margin-top:14px">
      ${e.code?`<button class="btn" id="c-copy">Copy the code</button>`:""}
      ${link?`<a class="btn primary" href="${esc(link.u)}" target="_blank" rel="noopener">Open ${esc(b.brand)} to file it</a>`:""}
      <button class="btn amber" id="c-filed">I filed it today</button>
      <div class="grid2">
        <button class="btn sm" id="c-credited">It got credited</button>
        <button class="btn sm" id="c-stuck">It is stuck</button>
      </div>
    </div>
    <p class="tiny muted" style="margin-top:10px">Nothing is sent from here and nothing signs in for you. You file it in your own account; this only keeps the date so the chase timer is real.</p>
  </div>`;
  document.body.appendChild(sheet);
  const close=()=>sheet.remove();
  sheet.querySelector("[data-x]").onclick=close;
  const upd=(st,extra)=>{const s2=load();const e2=(s2.entries||[]).find(x=>x.id===id);if(!e2)return;
    Object.assign(e2,{status:st},extra||{});save(s2);close();render();window.PointsBridge&&window.PointsBridge.refresh&&window.PointsBridge.refresh();toast("Recorded: "+LABEL[st])};
  const copy=q("#c-copy",sheet); if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(e.code);toast("Code copied")}catch(_){toast("Press and hold the code to copy")}};
  q("#c-filed",sheet).onclick=()=>upd("submitted",{filedOn:filed||today()});
  q("#c-credited",sheet).onclick=()=>upd("credited",{filedOn:filed||today(),creditedOn:today()});
  q("#c-stuck",sheet).onclick=()=>upd("stalled",{filedOn:filed||today()});
}

/* ---------- claim record on the Money screen ---------- */
function render(){
  const s=load(); const list=(s.entries||[]).filter(e=>e.status!=="paid");
  const host=$("#screen-money"); if(!host)return;
  let box=$("#claims-box");
  if(!box){box=document.createElement("div");box.id="claims-box";box.style.marginTop="16px";host.insertBefore(box,host.children[1]||null)}
  const stuck=list.filter(e=>e.filedOn&&e.status!=="credited"&&daysFrom(e.filedOn)>=21);
  box.innerHTML=`<div class="section" style="margin-top:0"><h2>Claim record</h2><span class="muted">${list.length} open</span></div>
    <div class="card">
      ${stuck.length?`<div class="note" style="margin:0 0 12px">${stuck.length} claim${stuck.length>1?"s":""} filed over three weeks ago and still not credited. Those are the ones worth a written chase.</div>`:""}
      ${list.length?list.map(e=>{
        const b=byId[e.brand]||{brand:e.brand};
        const since=e.filedOn?daysFrom(e.filedOn):null;
        return `<div class="ledger"><div style="min-width:0">
          <div style="font-weight:600;font-size:14px">${esc(b.brand)} <span class="pill ${PILL[e.status]||"grey"}" style="margin-left:4px">${LABEL[e.status]||e.status}</span></div>
          <div class="tiny muted">${e.code?esc(e.code)+" · ":""}${since===null?"not filed yet":since+" day"+(since===1?"":"s")+" since filed"}</div></div>
          <div class="d"><button class="iconbtn" data-claim="${e.id}">Claim</button></div></div>`}).join("")
        :`<div class="empty">Nothing open. Log a purchase and its claim appears here.</div>`}
    </div>`;
  box.onclick=ev=>{const id=ev.target.dataset.claim;if(id)openClaim(id)};
}

/* ---------- scan-first entry point ---------- */
function scanButton(){
  const home=$("#screen-home"); if(!home||$("#scan-cta"))return;
  const card=document.createElement("div");card.className="card";card.id="scan-cta";card.style.marginTop="12px";
  card.innerHTML=`<div class="row"><div style="flex:1">
      <div style="font-weight:650">Scan a coupon</div>
      <div class="tiny muted">Share a photo into Points from any app, or open the camera here.</div></div>
      <button class="btn sm primary" id="scan-go">Camera</button></div>`;
  const target=home.querySelector("#home-actions"); target?home.insertBefore(card,target.parentNode.children[1]):home.appendChild(card);
  $("#scan-go").onclick=()=>{window.PointsBridge.go("add");setTimeout(()=>$("#btn-photo").click(),250)};
}

document.addEventListener("DOMContentLoaded",function(){
  setTimeout(function(){
    scanButton(); render(); intake();
    document.querySelectorAll(".nav button").forEach(b=>b.addEventListener("click",()=>setTimeout(render,120)));
    if("serviceWorker" in navigator){navigator.serviceWorker.register("sw.js").catch(()=>{})}
  },900);
});
})();
