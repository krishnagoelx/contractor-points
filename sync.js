/* Points sync — Supabase accounts (mobile + PIN). Loaded after app.js.
   Nothing here runs until the user taps Connect. If it fails, the app keeps
   working exactly as before, locally. */
(function(){
"use strict";
const URL_="https://phrvbgsrphliofmjiiel.supabase.co";
const KEY="sb_publishable_0NygMfSr7TJEUomgjAEYhw_Jm2dEJ5d";
const AKEY="points.auth";
const $=s=>document.querySelector(s);
let auth=null, busy=false;

const readAuth=()=>{try{return JSON.parse(localStorage.getItem(AKEY)||"null")}catch(e){return null}};
const writeAuth=a=>{auth=a;try{a?localStorage.setItem(AKEY,JSON.stringify(a)):localStorage.removeItem(AKEY)}catch(e){}};
const emailFor=m=>m.replace(/\D/g,"").slice(-10)+"@plumberpoints.in";
const state=()=>{try{return JSON.parse(localStorage.getItem("points.v1")||"{}")}catch(e){return{}}};

async function api(path,opt){
  const o=Object.assign({headers:{}},opt||{});
  o.headers["apikey"]=KEY;
  o.headers["Content-Type"]="application/json";
  if(auth&&auth.access_token)o.headers["Authorization"]="Bearer "+auth.access_token;
  const r=await fetch(URL_+path,o);
  const t=await r.text();
  let j=null; try{j=t?JSON.parse(t):null}catch(e){}
  if(!r.ok){
    const msg=(j&&(j.msg||j.message||j.error_description||j.error_code))||("HTTP "+r.status);
    const err=new Error(msg); err.status=r.status; throw err;
  }
  return j;
}

async function signUp(mobile,pin){
  const j=await api("/auth/v1/signup",{method:"POST",body:JSON.stringify({email:emailFor(mobile),password:"pts-"+pin})});
  const s=j&&j.session?j.session:(j&&j.access_token?j:null);
  if(!s)throw new Error("Account made, but no session returned. Email confirmation is still on for this project.");
  writeAuth({access_token:s.access_token,refresh_token:s.refresh_token,user_id:(s.user&&s.user.id)||(j.user&&j.user.id),mobile});
}
async function signIn(mobile,pin){
  const j=await api("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email:emailFor(mobile),password:"pts-"+pin})});
  writeAuth({access_token:j.access_token,refresh_token:j.refresh_token,user_id:j.user&&j.user.id,mobile});
}
async function refresh(){
  if(!auth||!auth.refresh_token)return false;
  try{
    const j=await api("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:JSON.stringify({refresh_token:auth.refresh_token})});
    writeAuth(Object.assign({},auth,{access_token:j.access_token,refresh_token:j.refresh_token}));
    return true;
  }catch(e){return false}
}

const row=e=>({id:e.id,brand:e.brand,product:e.product||null,qty:e.qty||null,
  value:e.value?Number(e.value):null,code:e.code||null,points:e.points?Number(e.points):null,
  dealer:e.dealer||null,entry_date:e.date||null,status:e.status||null,photo:!!e.photo,
  updated_at:new Date().toISOString()});

async function push(){
  if(!auth||busy)return;busy=true;
  try{
    const s=state(); const rows=(s.entries||[]).map(row);
    if(rows.length){
      await api("/rest/v1/cp_entries?on_conflict=id",{method:"POST",
        headers:{"Prefer":"resolution=merge-duplicates"},
        body:JSON.stringify(rows)});
    }
    const st=s.settings||{};
    if(st.name||st.phone||st.site){
      await api("/rest/v1/cp_profiles?on_conflict=user_id",{method:"POST",
        headers:{"Prefer":"resolution=merge-duplicates"},
        body:JSON.stringify([{user_id:auth.user_id,name:st.name||null,phone:st.phone||null,site:st.site||null,updated_at:new Date().toISOString()}])});
    }
    note("Synced "+rows.length+" entr"+(rows.length===1?"y":"ies"));
  }catch(e){
    if(e.status===401){const ok=await refresh();if(ok){busy=false;return push()}}
    note("Sync failed: "+e.message,true);
  }finally{busy=false}
}

async function pull(){
  if(!auth)return;
  try{
    const rows=await api("/rest/v1/cp_entries?select=*&order=updated_at.desc&limit=500");
    const s=state(); const local=s.entries||[];
    const have=new Set(local.map(e=>e.id));
    let added=0;
    (rows||[]).forEach(r=>{
      if(have.has(r.id))return;
      local.push({id:r.id,brand:r.brand,product:r.product||"",qty:r.qty||"",value:r.value||"",
        code:r.code||"",points:r.points||"",dealer:r.dealer||"",date:r.entry_date||"",
        status:r.status||"logged",photo:!!r.photo,created:r.updated_at});
      added++;
    });
    if(added){s.entries=local;localStorage.setItem("points.v1",JSON.stringify(s));note("Pulled "+added+" from your account")}
    else note("Nothing new on the server");
  }catch(e){note("Pull failed: "+e.message,true)}
}

function note(msg,bad){
  const el=$("#sync-note"); if(!el)return;
  el.textContent=msg; el.style.color=bad?"#a3251c":"#12503a";
}

/* wrap the app's own save so every change pushes */
const origSet=Storage.prototype.setItem;
let t=null;
Storage.prototype.setItem=function(k,v){
  origSet.call(this,k,v);
  if(k==="points.v1"&&auth){clearTimeout(t);t=setTimeout(push,900)}
};

function ui(){
  const holder=$("#settings-holder"); if(!holder||$("#sync-box"))return;
  const box=document.createElement("div");
  box.id="sync-box"; box.className="card"; box.style.margin="14px 0";
  box.innerHTML=`
    <div style="font-weight:640;font-size:15px">Your account</div>
    <div class="tiny muted" style="margin-top:4px">One account, every phone. Mobile number and a six digit PIN, nothing else. A real OTP needs an SMS sender, which costs money per message; that is not switched on.</div>
    <div id="sync-signed" style="display:none">
      <div class="tiny" style="margin-top:10px;color:#12503a" id="sync-who"></div>
      <div class="btns grid2" style="margin-top:10px">
        <button class="btn sm" id="sync-now">Sync now</button>
        <button class="btn sm ghost" id="sync-out">Sign out</button>
      </div>
      <div class="tiny" id="sync-note" style="margin-top:8px"></div>
    </div>
    <div id="sync-form">
      <div class="grid2">
        <label class="f"><span>Mobile</span><input id="sync-mobile" inputmode="numeric" placeholder="10 digit number"></label>
        <label class="f"><span>6 digit PIN</span><input id="sync-pin" inputmode="numeric" maxlength="6" placeholder="••••••"></label>
      </div>
      <div class="btns grid2">
        <button class="btn sm primary" id="sync-in">Sign in</button>
        <button class="btn sm" id="sync-up">Create account</button>
      </div>
      <div class="tiny" id="sync-note2" style="margin-top:8px"></div>
    </div>`;
  holder.parentNode.insertBefore(box,holder.nextSibling);
  const show=()=>{
    const on=!!auth;
    $("#sync-signed").style.display=on?"block":"none";
    $("#sync-form").style.display=on?"none":"block";
    if(on)$("#sync-who").textContent="Signed in as +91 "+auth.mobile;
  };
  $("#sync-up").onclick=async()=>{
    const m=$("#sync-mobile").value.replace(/\D/g,""),p=$("#sync-pin").value.replace(/\D/g,"");
    if(m.length<10||p.length!==6){$("#sync-note2").textContent="Need a 10 digit number and a 6 digit PIN.";return}
    $("#sync-note2").textContent="Working…";
    try{await signUp(m,p);show();await push();$("#sync-note2").textContent=""}
    catch(e){$("#sync-note2").textContent=e.message}
  };
  $("#sync-in").onclick=async()=>{
    const m=$("#sync-mobile").value.replace(/\D/g,""),p=$("#sync-pin").value.replace(/\D/g,"");
    if(m.length<10||p.length!==6){$("#sync-note2").textContent="Need a 10 digit number and a 6 digit PIN.";return}
    $("#sync-note2").textContent="Working…";
    try{await signIn(m,p);show();await pull();await push();$("#sync-note2").textContent=""}
    catch(e){$("#sync-note2").textContent=e.message}
  };
  $("#sync-now").onclick=()=>{pull().then(push)};
  $("#sync-out").onclick=()=>{writeAuth(null);show()};
  show();
}

document.addEventListener("DOMContentLoaded",function(){
  auth=readAuth();
  setTimeout(ui,600);
});
})();
