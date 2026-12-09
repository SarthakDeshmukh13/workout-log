/* Workout Log: installable, offline, data kept on this device (localStorage). */
(function(){
"use strict";
var LS_KEY='workout-log-v1';
var DEFAULT_SPLITS=[
  {id:'btsh',name:'Back, Tricep, Shoulder',machines:['Lat Pulldown','Seated Cable Row','T-Bar Row','Chest-Supported Row Machine','Assisted Pull-up Machine','Straight-Arm Cable Pulldown','Back Extension','Tricep Pushdown (Cable)','Overhead Cable Tricep Extension','Tricep Dip Machine','Shoulder Press Machine','Lateral Raise Machine','Reverse Pec Deck (Rear Delt)','Cable Face Pull','Smith Machine Shoulder Press']},
  {id:'legs',name:'Legs',machines:['Leg Press','Hack Squat','Smith Machine Squat','Leg Extension','Seated Leg Curl','Lying Leg Curl','Hip Thrust Machine','Glute Kickback Machine','Hip Abductor','Hip Adductor','Standing Calf Raise','Seated Calf Raise']},
  {id:'chbi',name:'Chest, Bicep',machines:['Chest Press Machine','Incline Chest Press Machine','Decline Chest Press Machine','Pec Deck (Fly)','Cable Crossover','Smith Machine Bench Press','Preacher Curl Machine','Bicep Curl Machine','Cable Bicep Curl','Cable Hammer Curl (Rope)']}
];
var BODY=[['neck','Neck'],['chestIn','Chest, lat spread / inhaled'],['chestEx','Chest, exhaled'],['upperAb','Upper abdomen (solar plexus)'],['lowerAb','Lower abdomen (love handles)'],['waist','Waist'],['hips','Hips'],['thighL','Thigh, left'],['thighR','Thigh, right'],['calves','Calves'],['ankles','Ankles'],['biceps','Biceps, flexed'],['forearms','Forearms'],['wrist','Wrist'],['weight','Weight','kg']];

function freshState(){return{v:1,savedAt:0,lastBackup:0,splits:JSON.parse(JSON.stringify(DEFAULT_SPLITS)),sessions:[],body:{v2:1,entries:[]}};}
function normalize(o){
  if(!o||typeof o!=='object'||!Array.isArray(o.splits)||!Array.isArray(o.sessions))return null;
  o.v=1;
  if(!o.body||!Array.isArray(o.body.entries))o.body={v2:1,entries:[]};
  o.body.v2=1;
  o.splits.forEach(function(sp){if(!Array.isArray(sp.machines))sp.machines=[];});
  o.sessions.forEach(function(s){if(!Array.isArray(s.entries))s.entries=[];s.entries.forEach(function(e){if(!Array.isArray(e.sets))e.sets=[];e.sets.forEach(function(z,i){if(z.t===undefined){z.t=(+z.weight>0)?1:0;if(!z.t&&i>0)z.weight=e.sets[i-1].weight;}});});});
  return o;
}
var S=null, storageOK=true;
try{S=normalize(JSON.parse(localStorage.getItem(LS_KEY)||'null'));}catch(e){storageOK=false;}
if(!S)S=freshState();

function cascade(e,si){var z=e.sets[si];z.t=1;for(var j=si+1;j<e.sets.length;j++){var y=e.sets[j];if(y.t)break;y.reps=z.reps;y.weight=z.weight;}}

var root=document.getElementById('root');
var toastEl=document.getElementById('toast');
var fileIn=document.getElementById('restore-file');
var ui={view:'list',sid:null};
var mode='local', saveErr=false, toastTimer=null, undoFn=null, XLSXP=null, dragging=false, askedPersist=false;
var touch=window.matchMedia&&window.matchMedia('(pointer:coarse)').matches;

/* ---------- helpers ---------- */
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function uid(){return Math.random().toString(36).slice(2,9);}
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function today(){return iso(new Date());}
function pd(s){return new Date(s+'T00:00:00');}
function fmtLong(s){return pd(s).toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'short',year:'numeric'});}
function fmtShort(s){return pd(s).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'});}
function wd(s){return pd(s).toLocaleDateString('en-IN',{weekday:'short'});}
function monthKey(s){return pd(s).toLocaleDateString('en-IN',{month:'long',year:'numeric'});}
function n(x){return Number(x||0).toLocaleString('en-IN');}
function fw(w){w=+w||0;return String(Math.round(w*100)/100);}
function kgR(w,u){w=+w||0;return Math.round(u==='lb'?w*0.45359237:w);}
function splitById(id){for(var i=0;i<S.splits.length;i++)if(S.splits[i].id===id)return S.splits[i];return null;}
function colorOf(id){for(var i=0;i<S.splits.length;i++)if(S.splits[i].id===id)return 'var(--s'+(i%4+1)+')';return 'var(--muted)';}
function splitName(s){var sp=splitById(s.splitId);return sp?sp.name:(s.splitName||'No split');}
function cur(){for(var i=0;i<S.sessions.length;i++)if(S.sessions[i].id===ui.sid)return S.sessions[i];return null;}
function entryById(s,id){for(var i=0;i<s.entries.length;i++)if(s.entries[i].id===id)return s.entries[i];return null;}
function stats(s){var sets=0,vol=0;s.entries.forEach(function(e){e.sets.forEach(function(x){sets++;vol+=(+x.reps||0)*kgR(x.weight,e.unit);});});return{m:s.entries.length,sets:sets,vol:Math.round(vol)};}
function sorted(){return S.sessions.slice().sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:(b.createdAt||0)-(a.createdAt||0);});}
function weekStart(t){var d=pd(t);d.setDate(d.getDate()-((d.getDay()+6)%7));return iso(d);}
function lastFor(name,s){
  var key=name.trim().toLowerCase(); if(!key)return null;
  var list=sorted();
  for(var i=0;i<list.length;i++){
    var o=list[i]; if(o.id===s.id)continue;
    if(o.date>s.date||(o.date===s.date&&(o.createdAt||0)>(s.createdAt||0)))continue;
    for(var j=0;j<o.entries.length;j++){if(o.entries[j].machine.trim().toLowerCase()===key)return{date:o.date,entry:o.entries[j]};}
  }
  return null;
}
function pl(k,w){return k+' '+w+(k===1?'':'s');}
function ago(ts){if(!ts)return 'never';var d=Math.floor((Date.now()-ts)/864e5);return d<=0?'today':d===1?'yesterday':d+' days ago';}

/* ---------- saving (on this device) ---------- */
function persistLocal(){try{localStorage.setItem(LS_KEY,JSON.stringify(S));saveErr=false;}catch(e){saveErr=true;}}
function commit(){
  S.savedAt=Date.now();
  persistLocal();
  if(!askedPersist&&navigator.storage&&navigator.storage.persist){askedPersist=true;navigator.storage.persist().catch(function(){});}
  schedulePush();
  renderStatus();
}
function renderStatus(){
  var el=document.getElementById('status'); if(!el)return;
  var t='Saved on this phone',cls='pill';
  if(saveErr||!storageOK){t='Can’t save on this device';cls+=' err';}
  else if(CLOUD&&!auth){t='Not signed in';cls+=' dirty';}
  else if(CLOUD){
    if(sync.state==='syncing'||sync.state==='pending')t='Syncing…';
    else if(sync.state==='ok')t='Synced';
    else if(sync.state==='offline')t='Offline · saved on phone';
    else if(sync.state==='error'){t='Sync failed · retry';cls+=' err';}
    else t='Saved on this phone';
  }
  el.className=cls; el.textContent=t;
}

/* ---------- cloud sync (Supabase) ---------- */
var CFG=window.WL_CONFIG||{}, CLOUD=!!(CFG.supabaseUrl&&CFG.supabaseKey);
var AUTH_KEY='workout-log-auth-v1', auth=null, sync={state:'off',at:0,timer:null,busy:false,again:false};
try{auth=JSON.parse(localStorage.getItem(AUTH_KEY)||'null');}catch(e){}
if(!CLOUD)auth=null;
function saveAuth(){try{if(auth)localStorage.setItem(AUTH_KEY,JSON.stringify(auth));else localStorage.removeItem(AUTH_KEY);}catch(e){}}
function sbUrl(p){return String(CFG.supabaseUrl).replace(/\/+$/,'')+p;}
function httpErr(r,j,t){var e=new Error((j&&(j.error_description||j.msg||j.message||j.error))||t||('HTTP '+r.status));e.status=r.status;return e;}
function authReq(grant,body){
  return fetch(sbUrl('/auth/v1/token?grant_type='+grant),{method:'POST',headers:{'apikey':CFG.supabaseKey,'Content-Type':'application/json'},body:JSON.stringify(body)})
    .then(function(r){return r.text().then(function(t){var j=null;try{j=t?JSON.parse(t):null;}catch(e){}if(!r.ok)throw httpErr(r,j,t);return j;});});
}
function takeSession(j){auth={access:j.access_token,refresh:j.refresh_token,exp:Date.now()+((j.expires_in||3600)-60)*1000,uid:(j.user&&j.user.id)||(auth&&auth.uid),email:(j.user&&j.user.email)||(auth&&auth.email)};saveAuth();}
function token(force){
  if(!auth)return Promise.reject(new Error('signed out'));
  if(!force&&Date.now()<auth.exp)return Promise.resolve(auth.access);
  return authReq('refresh_token',{refresh_token:auth.refresh}).then(function(j){takeSession(j);return auth.access;},function(err){
    if(err.status===400||err.status===401){auth=null;saveAuth();sync.state='off';render();showToast('Please sign in again to keep syncing.',null);}
    throw err;
  });
}
function api(method,path,body,extra,retried){
  return token(retried===false).then(function(t){
    var h={'apikey':CFG.supabaseKey,'Authorization':'Bearer '+t,'Content-Type':'application/json'};
    for(var k in (extra||{}))h[k]=extra[k];
    return fetch(sbUrl(path),{method:method,headers:h,body:body?JSON.stringify(body):undefined});
  }).then(function(r){
    if(r.status===401&&!retried&&auth)return api(method,path,body,extra,false);
    return r.text().then(function(t){var j=null;try{j=t?JSON.parse(t):null;}catch(e){}if(!r.ok)throw httpErr(r,j,t);return j;});
  });
}
function pullCloud(){return api('GET','/rest/v1/workout_logs?select=data&user_id=eq.'+encodeURIComponent(auth.uid)).then(function(rows){return rows&&rows[0]?rows[0].data:null;});}
function pushCloud(){return api('POST','/rest/v1/workout_logs',{user_id:auth.uid,data:S,updated_at:new Date().toISOString()},{'Prefer':'resolution=merge-duplicates,return=minimal'});}
function editing(){var ae=document.activeElement;return !!(ae&&/^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)&&root.contains(ae));}
function setSync(st){sync.state=st;if(st==='ok')sync.at=Date.now();renderStatus();}
function hasData(o){return o.sessions.length+o.body.entries.length;}
/* First sync on a device: never overwrite; keep the side with more workouts and add anything missing from the other. */
function mergeStates(a,b){
  var base=a.sessions.length!==b.sessions.length?(a.sessions.length>b.sessions.length?a:b):((a.savedAt||0)>=(b.savedAt||0)?a:b);
  var other=base===a?b:a; base=JSON.parse(JSON.stringify(base));
  function addMissing(into,from){var ids={};into.forEach(function(x){ids[x.id]=1;});from.forEach(function(x){if(!ids[x.id])into.push(JSON.parse(JSON.stringify(x)));});}
  addMissing(base.sessions,other.sessions); addMissing(base.body.entries,other.body.entries);
  if(hasData(other))addMissing(base.splits,other.splits);
  base.lastBackup=Math.max(a.lastBackup||0,b.lastBackup||0); base.savedAt=Date.now();
  return base;
}
function syncedKey(){return 'workout-log-synced-'+(auth&&auth.uid);}
function syncNow(){
  if(!CLOUD||!auth)return Promise.resolve();
  clearTimeout(sync.timer);
  if(navigator.onLine===false){setSync('offline');return Promise.resolve();}
  if(sync.busy){sync.again=true;return Promise.resolve();}
  sync.busy=true; setSync('syncing');
  return pullCloud().then(function(raw){
    var cloud=normalize(raw), cs=cloud?(cloud.savedAt||0):-1, ls=S.savedAt||0, first=false;
    try{first=!localStorage.getItem(syncedKey());}catch(e){}
    if(first){
      if(editing()||dragging){sync.again=true;return;}
      if(cloud){S=mergeStates(S,cloud);persistLocal();if(ui.sid&&!cur()){ui.view='list';ui.sid=null;}render();}
      return pushCloud().then(function(){try{localStorage.setItem(syncedKey(),'1');}catch(e){}});
    }
    if(cloud&&cs>ls){
      if(editing()||dragging){sync.again=true;return;}
      if(!cloud.lastBackup)cloud.lastBackup=S.lastBackup;
      S=cloud; persistLocal(); if(ui.sid&&!cur()){ui.view='list';ui.sid=null;} render();
    }else if(!cloud||ls>cs){return pushCloud();}
  }).then(function(){setSync(sync.again?'pending':'ok');},function(err){setSync(navigator.onLine===false||!err.status?'offline':'error');try{console.warn('sync failed',err);}catch(e){}if(err.status&&Date.now()-(sync.errToast||0)>60000){sync.errToast=Date.now();showToast('Sync failed: '+String(err.message||'error').slice(0,140),null);}})
  .then(function(){sync.busy=false;if(sync.again){sync.again=false;sync.timer=setTimeout(syncNow,1500);}});
}
function schedulePush(){if(!CLOUD||!auth)return;clearTimeout(sync.timer);sync.state='pending';sync.timer=setTimeout(syncNow,1500);}
function doSignIn(fm){
  var em=fm.querySelector('#f-email').value.trim(), pw=fm.querySelector('#f-pass').value, btn=fm.querySelector('button');
  if(!em||!pw)return;
  btn.disabled=true; btn.textContent='Signing in…';
  authReq('password',{email:em,password:pw}).then(function(j){
    takeSession(j); render(); showToast('Signed in. Syncing your log…',null); return syncNow();
  },function(err){
    btn.disabled=false; btn.textContent='Sign in';
    showToast(err.status===400?'Wrong email or password.':!err.status?'Couldn’t reach the server. Check your connection.':'Couldn’t sign in: '+err.message,null);
  });
}
function signOut(){auth=null;saveAuth();clearTimeout(sync.timer);sync.state='off';render();showToast('Signed out. Your log stays on this phone.',null);}
document.addEventListener('visibilitychange',function(){if(!auth)return;if(document.visibilityState==='visible')syncNow();else if(sync.state==='pending')syncNow();});
window.addEventListener('online',function(){if(auth)syncNow();});
window.addEventListener('offline',function(){if(auth)setSync('offline');});

/* ---------- files: excel, backup, restore ---------- */
function dlLink(blob,filename){var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(url);a.remove();},4000);return 'downloaded';}
function saveFile(data,filename,mime){
  var blob=data instanceof Blob?data:new Blob([data],{type:mime});
  if(touch&&navigator.canShare&&typeof File==='function'){
    try{
      var file=new File([blob],filename,{type:mime});
      if(navigator.canShare({files:[file]}))return navigator.share({files:[file],title:filename}).then(function(){return 'shared';},function(err){return err&&err.name==='AbortError'?'cancelled':dlLink(blob,filename);});
    }catch(e){}
  }
  return Promise.resolve(dlLink(blob,filename));
}
function loadXLSX(){
  if(window.XLSX)return Promise.resolve(window.XLSX);
  if(XLSXP)return XLSXP;
  XLSXP=new Promise(function(res,rej){var sc=document.createElement('script');sc.src='vendor/xlsx.full.min.js';sc.onload=function(){window.XLSX?res(window.XLSX):rej(new Error('load'));};sc.onerror=function(){XLSXP=null;rej(new Error('load'));};document.head.appendChild(sc);});
  return XLSXP;
}
function xlsxName(s){return ('Workout '+s.date+' '+(s.title||splitName(s))).replace(/[\\/:*?"<>|]+/g,'-').slice(0,120)+'.xlsx';}
function buildWorkbook(X,list,withBody){
  var sum=[['Date','Day','Workout','Split','Machines','Sets','Total lifted (kg)']];
  var rows=[['Date','Day','Workout','Split','Machine','Set','Reps','Weight','Unit','Weight (kg, rounded)','Volume (kg)']];
  var TS=0,TV=0;
  list.forEach(function(s){
    var st=stats(s), day=pd(s.date).toLocaleDateString('en-IN',{weekday:'long'}), title=s.title||splitName(s);
    sum.push([s.date,day,title,splitName(s),st.m,st.sets,st.vol]);
    s.entries.forEach(function(e){var u=e.unit==='lb'?'lb':'kg';e.sets.forEach(function(z,i){var k=kgR(z.weight,u),r=+z.reps||0;rows.push([s.date,day,title,splitName(s),e.machine,i+1,r,+z.weight||0,u,k,r*k]);TS++;TV+=r*k;});});
  });
  sum.push([]);sum.push(['Total','',list.length+(list.length===1?' workout':' workouts'),'','',TS,TV]);
  rows.push([]);rows.push(['Total','','','',TS+' sets','','','','','',TV]);
  var wb=X.utils.book_new();
  if(withBody!==2){
    var w1=X.utils.aoa_to_sheet(sum);w1['!cols']=[{wch:12},{wch:11},{wch:30},{wch:24},{wch:10},{wch:8},{wch:17}];
    var w2=X.utils.aoa_to_sheet(rows);w2['!cols']=[{wch:12},{wch:11},{wch:30},{wch:24},{wch:30},{wch:5},{wch:6},{wch:8},{wch:5},{wch:19},{wch:12}];
    X.utils.book_append_sheet(wb,w1,'Summary');X.utils.book_append_sheet(wb,w2,'Sets');
  }
  if(withBody&&S.body.entries.length){
    var bl=bodySorted().reverse(), br=[['Date','Day'].concat(BODY.map(function(f){return f[1]+' ('+(f[2]||'in')+')';}))];
    bl.forEach(function(o){br.push([o.date,pd(o.date).toLocaleDateString('en-IN',{weekday:'long'})].concat(BODY.map(function(f){return o.m[f[0]]==null?'':o.m[f[0]];})));});
    var w3=X.utils.aoa_to_sheet(br);w3['!cols']=[{wch:12},{wch:11}].concat(BODY.map(function(){return{wch:16};}));
    X.utils.book_append_sheet(wb,w3,'Body');
  }
  return X.write(wb,{bookType:'xlsx',type:'array'});
}
function exportXlsx(list,filename,btn,withBody){
  var mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var run=function(X){return saveFile(buildWorkbook(X,list,withBody),filename,mime);};
  if(btn)btn.disabled=true;
  var p=window.XLSX?run(window.XLSX):loadXLSX().then(run);
  p.then(function(r){if(r!=='cancelled')showToast(r==='shared'?'Excel file ready':'Excel file downloaded',null);},function(){showToast('Couldn’t build the Excel file. Try again.',null);})
   .then(function(){if(btn)btn.disabled=false;});
}
function backup(){
  var json=JSON.stringify(S,null,1);
  saveFile(json,'workout-log-backup-'+today()+'.json','application/json').then(function(r){
    if(r==='cancelled')return;
    S.lastBackup=Date.now(); commit(); render(); showToast('Backup saved. Keep it in Files or iCloud Drive.',null);
  },function(){showToast('Couldn’t create the backup file.',null);});
}
fileIn.addEventListener('change',function(){
  var f=fileIn.files&&fileIn.files[0]; fileIn.value=''; if(!f)return;
  var rd=new FileReader();
  rd.onload=function(){
    var o=null; try{o=normalize(JSON.parse(rd.result));}catch(e){}
    if(!o){showToast('That file isn’t a Workout Log backup.',null);return;}
    var snap=JSON.stringify(S);
    o.lastBackup=Date.now(); S=o; commit(); go('list');
    showToast('Restored '+pl(S.sessions.length,'workout')+' and '+pl(S.body.entries.length,'measurement'),function(){S=JSON.parse(snap);commit();go('list');});
  };
  rd.onerror=function(){showToast('Couldn’t read that file.',null);};
  rd.readAsText(f);
});

/* ---------- toast / undo ---------- */
function showToast(msg,undo){
  undoFn=undo;
  toastEl.innerHTML='<span>'+esc(msg)+'</span>'+(undo?'<button type="button" id="undo">Undo</button>':'');
  toastEl.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(hideToast,6000);
}
function hideToast(){toastEl.classList.remove('show');undoFn=null;}
toastEl.addEventListener('click',function(e){if(e.target.id==='undo'&&undoFn){var f=undoFn;hideToast();f();}});
function removeWithUndo(msg,fn){
  var snap=JSON.stringify(S); fn(); commit(); render();
  showToast(msg,function(){S=JSON.parse(snap);commit();if(ui.sid&&!cur())ui.view='list';render();});
}

/* ---------- navigation ---------- */
function go(view,sid){
  ui.view=view; ui.sid=sid||null; ui.openEid=undefined; ui.addOpen=undefined; ui.bodyOpen=undefined;
  var h=view==='session'?'#w-'+sid:view==='machines'?'#machines':view==='body'?'#body':'#workouts';
  if(location.hash!==h){try{history.replaceState(null,'',h);}catch(e){location.hash=h;}}
  render(); window.scrollTo(0,0);
}
function readHash(){
  var h=location.hash.replace('#','');
  if(h.indexOf('w-')===0){ui.sid=h.slice(2);ui.view=cur()?'session':'list';if(ui.view==='list')ui.sid=null;}
  else if(h==='machines'){ui.view='machines';ui.sid=null;}
  else if(h==='body'){ui.view='body';ui.sid=null;}
  else{ui.view='list';ui.sid=null;}
}
window.addEventListener('hashchange',function(){readHash();render();});

/* ---------- views ---------- */
function header(){
  return '<header class="top"><div class="top-in"><div class="brand"><h1>Workout <span>Log</span></h1><button type="button" id="status" class="pill" data-act="syncTap"></button></div>'+
  '<nav class="tabs" aria-label="Sections"><button type="button" class="tab '+(ui.view==='list'||ui.view==='session'?'on':'')+'" data-act="home">Workouts</button><button type="button" class="tab '+(ui.view==='body'?'on':'')+'" data-act="body">Body</button><button type="button" class="tab '+(ui.view==='machines'?'on':'')+'" data-act="machines">Machines</button></nav></div></header>';
}
function viewList(){
  var t=today(), ws=weekStart(t), wk=S.sessions.filter(function(s){return s.date>=ws&&s.date<=t;});
  var ws2={sets:0,vol:0}; wk.forEach(function(s){var x=stats(s);ws2.sets+=x.sets;ws2.vol+=x.vol;});
  var h='';
  if(!auth&&S.sessions.length&&(!S.lastBackup||Date.now()-S.lastBackup>14*864e5))h+='<div class="nudge"><span>Your log is saved only on this phone. Last backup: '+esc(ago(S.lastBackup))+'.</span><button type="button" class="btn secondary" data-act="backup">Back up</button></div>';
  h+='<section><h2 class="h">Start a workout</h2><p class="hint">Logs today, '+esc(fmtLong(t))+'. You can change the date inside.</p><div class="split-btns">';
  S.splits.forEach(function(sp,i){h+='<button type="button" class="split-btn" style="--c:var(--s'+(i%4+1)+')" data-act="new" data-split="'+esc(sp.id)+'"><span class="plus">+</span><b>'+esc(sp.name)+'</b><small>'+pl(sp.machines.length,'machine')+'</small></button>';});
  h+='</div></section>';
  h+='<section><h2 class="h">This week</h2><div class="stats" style="margin-top:10px"><div class="stat"><div class="k">Workouts</div><div class="v">'+wk.length+'</div></div><div class="stat"><div class="k">Sets</div><div class="v">'+n(ws2.sets)+'</div></div><div class="stat"><div class="k">Volume kg</div><div class="v">'+n(ws2.vol)+'</div></div></div></section>';
  var list=sorted();
  h+='<section><div class="hrow"><h2 class="h">All workouts</h2>'+(list.length?'<button type="button" class="xbtn" data-act="exportAll" aria-label="Export all workouts to Excel">↓ Excel</button>':'')+'</div>';
  if(!list.length){h+='<div class="empty">No workouts logged yet. Pick a split above to start one, or restore a backup from the Machines tab.</div>';}
  var lastM='';
  list.forEach(function(s){
    var m=monthKey(s.date);
    if(m!==lastM){if(lastM)h+='</div>';h+='<div class="month">'+esc(m)+'</div><div class="wlist">';lastM=m;}
    var x=stats(s), c=colorOf(s.splitId);
    h+='<button type="button" class="wcard" style="--c:'+c+'" data-act="open" data-id="'+esc(s.id)+'"><div class="dateblock"><span class="dnum">'+pd(s.date).getDate()+'</span><span class="dday">'+esc(wd(s.date))+'</span></div><div><div class="wtitle">'+esc(s.title||splitName(s))+'</div><div class="wmeta"><span class="chip" style="--c:'+c+'">'+esc(splitName(s))+'</span><span>'+pl(x.m,'machine')+' · '+pl(x.sets,'set')+' · '+n(x.vol)+' kg</span></div></div><span class="chev" aria-hidden="true">›</span></button>';
  });
  if(lastM)h+='</div>';
  h+='</section>';
  if(list.length){var at={sets:0,vol:0};list.forEach(function(s){var y=stats(s);at.sets+=y.sets;at.vol+=y.vol;});
  h+='<section class="total" aria-label="All-time total"><div class="k">Total lifted, all workouts</div><div class="tv">'+n(at.vol)+' <span>kg</span></div><div class="ts">across '+n(at.sets)+' sets · '+pl(list.length,'workout')+'</div></section>';}
  return h;
}
function viewSession(){
  var s=cur(); if(!s){ui.view='list';return viewList();}
  var x=stats(s), c=colorOf(s.splitId), sp=splitById(s.splitId);
  var h='<div class="bar"><button type="button" class="back" data-act="home">‹ All workouts</button><span class="bar-r"><button type="button" class="xbtn" data-act="export" aria-label="Export this workout to Excel">↓ Excel</button><button type="button" class="danger-link" data-act="delSession">Delete workout</button></span></div>';
  h+='<section class="card" style="margin-top:8px">'+
    '<label class="lbl" for="f-title" style="margin-top:4px">Workout title</label><input id="f-title" class="title-in" data-field="title" value="'+esc(s.title)+'" placeholder="e.g. Heavy back day">'+
    '<div class="row2"><div><label class="lbl" for="f-date">Date</label><input id="f-date" class="field" type="date" data-field="date" value="'+esc(s.date)+'"></div>'+
    '<div><label class="lbl" for="f-split">Split</label><select id="f-split" class="field" data-field="splitId">'+
    S.splits.map(function(p){return '<option value="'+esc(p.id)+'"'+(p.id===s.splitId?' selected':'')+'>'+esc(p.name)+'</option>';}).join('')+
    (sp?'':'<option value="" selected>'+esc(s.splitName||'No split')+'</option>')+'</select></div></div>'+
    '<div class="dayline"><b>'+esc(fmtLong(s.date))+'</b> · '+pl(x.m,'machine')+' · '+pl(x.sets,'set')+' · '+n(x.vol)+' kg</div></section>';
  var used={}; s.entries.forEach(function(e){used[e.machine.trim().toLowerCase()]=1;});
  var addOpen=ui.addOpen===undefined?!s.entries.length:ui.addOpen;
  h+='<section class="card"><button type="button" class="collapser" data-act="toggleAdd" aria-expanded="'+addOpen+'"><span class="h">+ Add a machine</span><span class="chev-d" aria-hidden="true">'+(addOpen?'▴':'▾')+'</span></button>';
  if(addOpen){
    if(sp){
      h+='<p class="hint">Tap one from your '+esc(sp.name)+' list. Sets and weights copy from last time.</p><div class="chips">'+
        sp.machines.map(function(m){return '<button type="button" class="mchip'+(used[m.trim().toLowerCase()]?' used':'')+'" data-act="addEntry" data-name="'+esc(m)+'">'+esc(m)+'</button>';}).join('')+'</div>';
    }
    h+='<form class="addrow" data-form="custom"><input id="f-custom" class="field" placeholder="Other machine or exercise" aria-label="Other machine or exercise" autocomplete="off"><button class="btn" type="submit">Add</button></form>';
    if(sp)h+='<label class="check" for="f-savelib"><input type="checkbox" id="f-savelib" checked> Also save it to the '+esc(sp.name)+' list</label>';
  }
  h+='</section>';
  h+='<div class="entries">';
  var openId=ui.openEid===undefined?(s.entries.length?s.entries[s.entries.length-1].id:null):ui.openEid;
  s.entries.slice().reverse().forEach(function(e,ri){
    var i=s.entries.length-1-ri;
    var L=lastFor(e.machine,s), ev=0, u=e.unit==='lb'?'lb':'kg'; e.sets.forEach(function(z){ev+=(+z.reps||0)*kgR(z.weight,u);});
    if(e.id!==openId){
      var mx=0; e.sets.forEach(function(z){mx=Math.max(mx,+z.weight||0);});
      h+='<article class="card entry" id="e-'+esc(e.id)+'" style="--c:'+c+'"><button type="button" class="ebar" data-act="toggleEntry" data-eid="'+esc(e.id)+'" aria-expanded="false"><span class="enum">'+(i+1)+'</span><span class="ebar-main"><span class="ebar-name">'+esc(e.machine||'Untitled machine')+'</span><span class="esum">'+pl(e.sets.length,'set')+' · '+e.sets.map(function(z){return z.reps;}).join('/')+' reps · up to '+fw(mx)+' '+u+' · '+n(Math.round(ev))+' kg</span></span><span class="chev-d" aria-hidden="true">▾</span></button></article>';
      return;
    }
    h+='<article class="card entry" id="e-'+esc(e.id)+'" style="--c:'+c+'"><div class="ehead"><span class="enum">'+(i+1)+'</span><input id="f-en-'+esc(e.id)+'" class="ename" data-field="ename" data-eid="'+esc(e.id)+'" value="'+esc(e.machine)+'" aria-label="Machine name"><button type="button" class="icon-btn fold" data-act="toggleEntry" data-eid="'+esc(e.id)+'" aria-expanded="true" aria-label="Collapse '+esc(e.machine)+'">▴</button><button type="button" class="icon-btn" data-act="delEntry" data-eid="'+esc(e.id)+'" aria-label="Remove '+esc(e.machine)+'">×</button></div>';
    if(L)h+='<p class="last">Last time ('+esc(fmtShort(L.date))+'): '+L.entry.sets.map(function(z){return z.reps+'×'+fw(z.weight)+(L.entry.unit==='lb'?'lb':'kg');}).join(', ')+'</p>';
    h+='<div class="ctrls"><div><span class="lbl">Sets</span><div class="stepper"><button type="button" data-act="setsDec" data-eid="'+esc(e.id)+'" aria-label="One fewer set">−</button><output>'+e.sets.length+'</output><button type="button" data-act="setsInc" data-eid="'+esc(e.id)+'" aria-label="One more set">+</button></div></div>'+
      '<div><span class="lbl">Weight step</span><div class="seg" role="group" aria-label="Weight step for '+esc(e.machine)+'">'+[5,10,20].map(function(v){return '<button type="button" class="'+(e.step===v?'on':'')+'" data-act="step" data-v="'+v+'" data-eid="'+esc(e.id)+'" aria-pressed="'+(e.step===v)+'">'+v+' '+u+'</button>';}).join('')+'</div></div>'+
      '<div><span class="lbl">Unit</span><div class="seg" role="group" aria-label="Weight unit for '+esc(e.machine)+'">'+['kg','lb'].map(function(v){return '<button type="button" class="'+(u===v?'on':'')+'" data-act="unit" data-v="'+v+'" data-eid="'+esc(e.id)+'" aria-pressed="'+(u===v)+'">'+v+'</button>';}).join('')+'</div></div></div>';
    h+='<div class="sets"><div class="srow hdr"><span>Set</span><span>Reps</span><span>Weight ('+u+')</span><span></span></div>';
    e.sets.forEach(function(z,si){
      var a=' data-eid="'+esc(e.id)+'" data-si="'+si+'"';
      h+='<div class="srow"><span class="sn">'+(si+1)+'</span>'+
        '<div class="stepper"><button type="button" data-act="repDec"'+a+' aria-label="Fewer reps, set '+(si+1)+'">−</button><input id="f-r-'+esc(e.id)+'-'+si+'" type="number" inputmode="numeric" min="0" data-field="reps"'+a+' value="'+(z.reps||0)+'" aria-label="Reps, set '+(si+1)+'"><button type="button" data-act="repInc"'+a+' aria-label="More reps, set '+(si+1)+'">+</button></div>'+
        '<div class="stepper w"><button type="button" data-act="wDec"'+a+' aria-label="Minus '+e.step+' '+u+', set '+(si+1)+'">−'+e.step+'</button><input id="f-w-'+esc(e.id)+'-'+si+'" type="number" inputmode="decimal" min="0" step="any" data-field="weight"'+a+' value="'+fw(z.weight)+'" aria-label="Weight in '+u+', set '+(si+1)+'"><button type="button" data-act="wInc"'+a+' aria-label="Plus '+e.step+' '+u+', set '+(si+1)+'">+'+e.step+'</button></div>'+
        (e.sets.length>1?'<button type="button" class="icon-btn" data-act="delSet"'+a+' aria-label="Delete set '+(si+1)+'">×</button>':'<span></span>')+'</div>';
    });
    h+='</div><div class="etotal"><button type="button" class="ghost" data-act="setsInc" data-eid="'+esc(e.id)+'">+ Add set</button><span>'+pl(e.sets.length,'set')+' · '+n(Math.round(ev))+' kg</span></div>'+(u==='lb'?'<p class="last">Totals convert lb to kg, rounded to the nearest kg.</p>':'')+'</article>';
  });
  h+='</div>';
  h+='<section class="total" aria-label="Workout total"><div class="k">Total lifted this workout</div><div class="tv">'+n(x.vol)+' <span>kg</span></div><div class="ts">across '+pl(x.sets,'set')+' · '+pl(x.m,'machine')+'</div></section>';
  return h;
}
function viewMachines(){
  var h='<section><h2 class="h">Machines by split</h2><p class="hint">These become quick-add buttons when you log a workout, in this order. Drag ⋮⋮ to reorder. Tap any name to rename it; logged workouts update too.</p></section>';
  S.splits.forEach(function(sp,i){
    h+='<section class="card lib" style="--c:var(--s'+(i%4+1)+')"><header><span class="dot"></span><input id="f-sn-'+esc(sp.id)+'" class="sname" data-field="sname" data-spid="'+esc(sp.id)+'" value="'+esc(sp.name)+'" aria-label="Split name"><button type="button" class="danger-link" data-act="delSplit" data-spid="'+esc(sp.id)+'">Delete split</button></header>';
    h+='<ul class="mlist" data-spid="'+esc(sp.id)+'">'+sp.machines.map(function(m,mi){var a2=' data-spid="'+esc(sp.id)+'" data-i="'+mi+'"';return '<li data-i="'+mi+'"><button type="button" class="drag" aria-label="Drag to reorder '+esc(m)+'">⋮⋮</button><input id="f-mn-'+esc(sp.id)+'-'+mi+'" class="mname-in" data-field="mname"'+a2+' value="'+esc(m)+'" aria-label="Machine name" autocomplete="off"><span class="mbtns"><button type="button" class="icon-btn" data-act="delMachine"'+a2+' aria-label="Delete '+esc(m)+'">×</button></span></li>';}).join('')+'</ul>';
    if(!sp.machines.length)h+='<p class="hint">No machines yet.</p>';
    h+='<form class="addrow" data-form="addMachine" data-spid="'+esc(sp.id)+'"><input id="f-am-'+esc(sp.id)+'" class="field" placeholder="Add a machine" aria-label="Add a machine to '+esc(sp.name)+'" autocomplete="off"><button class="btn" type="submit">Add</button></form></section>';
  });
  h+='<section class="card"><h3 class="h">New split</h3><form class="addrow" data-form="addSplit"><input id="f-newsplit" class="field" placeholder="e.g. Full body" aria-label="New split name" autocomplete="off"><button class="btn" type="submit">Add split</button></form></section>';
  if(CLOUD){
    h+='<section class="card" id="account"><h3 class="h">Account &amp; sync</h3>';
    if(!auth)h+='<p class="hint">Sign in to keep your log in the cloud. It stays in sync between this app, Safari and any new phone, and still works offline at the gym.</p><form class="signin" data-form="signin"><input id="f-email" class="field" type="email" inputmode="email" autocomplete="username" autocapitalize="off" placeholder="Email" aria-label="Email"><input id="f-pass" class="field" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password"><button class="btn" type="submit">Sign in</button></form>';
    else h+='<p class="hint">Signed in as <b>'+esc(auth.email||'you')+'</b>. Changes save to this phone straight away and sync to the cloud when you’re online.'+(sync.at?' Last synced '+esc(new Date(sync.at).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}))+'.':'')+'</p><div class="datarow"><button type="button" class="btn secondary" data-act="syncNow">Sync now</button><button type="button" class="btn secondary" data-act="signOut">Sign out</button></div>';
    h+='</section>';
  }
  h+='<section class="card" id="your-data"><h3 class="h">'+(auth?'Backup file':'Your data')+'</h3><p class="hint">'+(auth?'Optional, since your log is in the cloud. ':'Your workouts and measurements are saved only on this phone. Keep a backup file in Files or iCloud Drive so nothing is lost if you delete the app or change phones. ')+'Last backup: '+esc(ago(S.lastBackup))+'.</p><div class="datarow"><button type="button" class="btn" data-act="backup">↓ Back up</button><button type="button" class="btn secondary" data-act="restore">Restore from backup</button></div></section>';
  return h;
}
function bodySorted(){return S.body.entries.slice().sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:0;});}
function bodyById(id){var r=null;S.body.entries.forEach(function(o){if(o.id===id)r=o;});return r;}
function bodyOpenId(){if(ui.bodyOpen!==undefined)return ui.bodyOpen;var l=bodySorted();return l.length?l[0].id:null;}
function addMonths(s,k){var d=pd(s),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+k);var last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return iso(d);}
function fb(v){return v==null||v===''?'—':String(Math.round(v*100)/100);}
function viewBody(){
  var list=bodySorted(), oid=bodyOpenId(), t=today();
  var h='<section><div class="hrow"><h2 class="h">Body measurements</h2>'+(list.length?'<button type="button" class="xbtn" data-act="exportBody" aria-label="Export body measurements to Excel">↓ Excel</button>':'')+'</div><p class="hint">Measurements in inches, weight in kg. Measure every 2 months.</p><div class="duebar">';
  if(list.length){var nx=addMonths(list[0].date,2), dd=Math.round((pd(nx)-pd(t))/86400000);
    h+='<span class="due'+(dd<=0?' over':'')+'">'+(dd<0?'Overdue since '+esc(fmtShort(nx)):dd===0?'Measurements due today':'Next check '+esc(fmtShort(nx))+' · in '+dd+' days')+'</span>';}
  else h+='<span></span>';
  h+='<button type="button" class="btn" data-act="bodyNew">+ New measurement</button></div></section>';
  h+='<div class="blist">';
  if(!list.length)h+='<div class="empty">No measurements yet. Tap New measurement to add your first set.</div>';
  list.forEach(function(o,idx){
    var prev=list[idx+1], m=o.m;
    if(o.id!==oid){
      var bits=[]; if(m.weight!=null)bits.push('Weight '+fb(m.weight)+' kg'); if(m.waist!=null)bits.push('Waist '+fb(m.waist)+' in'); if(m.chestIn!=null||m.chestEx!=null)bits.push('Chest '+fb(m.chestIn)+' / '+fb(m.chestEx)+' in');
      var cnt=BODY.filter(function(f){return m[f[0]]!=null;}).length;
      h+='<button type="button" class="wcard" id="b-'+esc(o.id)+'" style="--c:var(--accent)" data-act="toggleBody" data-bid="'+esc(o.id)+'" aria-expanded="false"><div class="dateblock"><span class="dnum">'+pd(o.date).getDate()+'</span><span class="dday">'+esc(pd(o.date).toLocaleDateString('en-IN',{month:'short'}))+'</span></div><div><div class="wtitle">'+esc(fmtLong(o.date))+'</div><div class="wmeta"><span>'+(bits.length?esc(bits.join(' · ')):cnt+' of '+BODY.length+' filled')+'</span></div></div><span class="chev-d" aria-hidden="true">▾</span></button>';
      return;
    }
    h+='<article class="card entry" id="b-'+esc(o.id)+'" style="--c:var(--accent)"><div class="bhead"><div><label class="lbl" for="f-bd-'+esc(o.id)+'">Date</label><input id="f-bd-'+esc(o.id)+'" class="field" type="date" data-field="bdate" data-bid="'+esc(o.id)+'" value="'+esc(o.date)+'"></div><span class="bar-r"><button type="button" class="danger-link" data-act="delBody" data-bid="'+esc(o.id)+'">Delete</button><button type="button" class="icon-btn fold" data-act="toggleBody" data-bid="'+esc(o.id)+'" aria-expanded="true" aria-label="Collapse">▴</button></span></div>';
    h+='<div class="dayline"><b>'+esc(fmtLong(o.date))+'</b>'+(prev?' · change vs '+esc(fmtShort(prev.date)):'')+'</div><div class="bgrid">';
    BODY.forEach(function(f){
      var k=f[0],u=f[2]||'in',v=m[k],pv=prev?prev.m[k]:null,d='';
      if(v!=null&&pv!=null){var df=Math.round((v-pv)*100)/100;d=df===0?'±0':(df>0?'+':'−')+Math.abs(df);}
      var fid='f-b-'+o.id+'-'+k;
      h+='<div class="bf"><label for="'+esc(fid)+'">'+esc(f[1])+'</label><div class="brow"><input id="'+esc(fid)+'" type="number" inputmode="decimal" min="0" step="any" data-field="bm" data-bid="'+esc(o.id)+'" data-k="'+k+'" value="'+(v==null?'':fb(v))+'" placeholder="'+(pv!=null?fb(pv):'')+'"><span class="u">'+u+'</span>'+(d?'<span class="d">'+d+'</span>':'')+'</div></div>';
    });
    h+='</div></article>';
  });
  h+='</div>';
  return h;
}
function inIOSSafari(){
  var ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  var standalone=navigator.standalone===true||(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches);
  return ios&&!standalone;
}
function safariNote(){
  if(!inIOSSafari()||auth)return '';
  if(CLOUD)return '<div class="nudge"><span>You opened this in Safari, which keeps its own separate data. Sign in on the Machines tab to load your log here, or open <b>Workout Log</b> from your home screen.</span><button type="button" class="btn secondary" data-act="machines">Sign in</button></div>';
  return '<div class="nudge"><span>You opened this in Safari, which keeps its own separate data, so your log won\u2019t show here. Open <b>Workout Log</b> from your home screen instead. Not installed yet? Tap Share \u2192 Add to Home Screen.</span></div>';
}
function render(){
  var body=safariNote()+(ui.view==='session'?viewSession():ui.view==='machines'?viewMachines():ui.view==='body'?viewBody():viewList());
  root.innerHTML=header()+'<main class="wrap">'+body+'</main>';
  renderStatus();
}

/* ---------- actions ---------- */
function newEntry(s,name){
  var L=lastFor(name,s);
  var e={id:uid(),machine:name,step:L?(L.entry.step||5):5,unit:L?(L.entry.unit||'kg'):'kg',sets:L?L.entry.sets.map(function(z){return{reps:z.reps,weight:z.weight,t:1};}):[{reps:10,weight:0,t:0},{reps:10,weight:0,t:0},{reps:10,weight:0,t:0}]};
  s.entries.push(e); ui.openEid=e.id; ui.addOpen=false; commit(); render();
  var el=document.getElementById('e-'+e.id); if(el)el.scrollIntoView({block:'center',behavior:'smooth'});
}
root.addEventListener('click',function(ev){
  var b=ev.target.closest('[data-act]'); if(!b)return;
  var a=b.dataset.act, s=cur(), e=s&&b.dataset.eid?entryById(s,b.dataset.eid):null, si=+b.dataset.si;
  if(a==='home')return go('list');
  if(a==='machines')return go('machines');
  if(a==='body')return go('body');
  if(a==='syncTap'){if(CLOUD&&!auth){go('machines');var ac=document.getElementById('account');if(ac)ac.scrollIntoView({block:'start'});}else if(auth)syncNow();return;}
  if(a==='syncNow'){syncNow();return;}
  if(a==='signOut'){signOut();return;}
  if(a==='backup'){backup();return;}
  if(a==='restore'){fileIn.click();return;}
  if(a==='toggleBody'){var bo=bodyOpenId();ui.bodyOpen=(bo===b.dataset.bid)?null:b.dataset.bid;render();var bel=document.getElementById('b-'+b.dataset.bid);if(bel&&ui.bodyOpen)bel.scrollIntoView({block:'nearest'});return;}
  if(a==='exportBody'){exportXlsx([],'Body measurements '+today()+'.xlsx',b,2);return;}
  if(a==='open')return go('session',b.dataset.id);
  if(a==='toggleEntry'){var oc=ui.openEid===undefined?((s&&s.entries.length)?s.entries[s.entries.length-1].id:null):ui.openEid;ui.openEid=(oc===b.dataset.eid)?null:b.dataset.eid;render();var te=document.getElementById('e-'+b.dataset.eid);if(te&&ui.openEid)te.scrollIntoView({block:'nearest'});return;}
  if(a==='toggleAdd'){var ao=ui.addOpen===undefined?!(s&&s.entries.length):ui.addOpen;ui.addOpen=!ao;render();return;}
  if(a==='export'&&s){exportXlsx([s],xlsxName(s),b);return;}
  if(a==='exportAll'){exportXlsx(sorted().reverse(),'Workout log - all workouts '+today()+'.xlsx',b,1);return;}
  if(a==='bodyNew'){var nb={id:'b'+uid(),date:today(),m:{}};S.body.entries.push(nb);ui.bodyOpen=nb.id;commit();render();return;}
  if(a==='delBody'){var de=bodyById(b.dataset.bid);if(!de)return;removeWithUndo('Deleted measurements from '+fmtShort(de.date),function(){S.body.entries=S.body.entries.filter(function(o){return o!==de;});});return;}
  if(a==='new'){
    var sp=splitById(b.dataset.split);
    var ns={id:uid(),date:today(),splitId:sp.id,splitName:sp.name,title:sp.name,createdAt:Date.now(),entries:[]};
    S.sessions.push(ns); commit(); return go('session',ns.id);
  }
  if(a==='delSession'&&s){var t=s.title||'Workout';removeWithUndo('Deleted “'+t+'”',function(){S.sessions=S.sessions.filter(function(o){return o.id!==s.id;});ui.view='list';ui.sid=null;try{history.replaceState(null,'','#workouts');}catch(x){}});return;}
  if(a==='addEntry'&&s){newEntry(s,b.dataset.name);return;}
  if(a==='delEntry'&&e){removeWithUndo('Removed '+e.machine,function(){s.entries=s.entries.filter(function(o){return o!==e;});});return;}
  if(a==='delSet'&&e){removeWithUndo('Deleted set '+(si+1)+' of '+e.machine,function(){e.sets.splice(si,1);});return;}
  if(a==='delMachine'){var p=splitById(b.dataset.spid),i=+b.dataset.i,m=p.machines[i];removeWithUndo('Removed '+m,function(){p.machines.splice(i,1);});return;}
  if(a==='delSplit'){var q=splitById(b.dataset.spid);removeWithUndo('Deleted split “'+q.name+'”',function(){S.sessions.forEach(function(o){if(o.splitId===q.id)o.splitName=q.name;});S.splits=S.splits.filter(function(o){return o!==q;});});return;}
  if(!e)return;
  var z=e.sets[si];
  if(a==='setsInc'){var l=e.sets[e.sets.length-1];e.sets.push(l?{reps:l.reps,weight:l.weight,t:0}:{reps:10,weight:0,t:0});}
  else if(a==='setsDec'){if(e.sets.length>1)e.sets.pop();else return;}
  else if(a==='step'){e.step=+b.dataset.v;}
  else if(a==='unit'){e.unit=b.dataset.v==='lb'?'lb':'kg';}
  else if(a==='repInc'&&z){z.reps=(+z.reps||0)+1;cascade(e,si);}
  else if(a==='repDec'&&z){z.reps=Math.max(0,(+z.reps||0)-1);cascade(e,si);}
  else if(a==='wInc'&&z){z.weight=Math.round(((+z.weight||0)+e.step)*100)/100;cascade(e,si);}
  else if(a==='wDec'&&z){z.weight=Math.max(0,Math.round(((+z.weight||0)-e.step)*100)/100);cascade(e,si);}
  else return;
  commit(); render();
});
function applyField(t,full){
  var f=t.dataset.field; if(!f)return;
  var s=cur(), e=s&&t.dataset.eid?entryById(s,t.dataset.eid):null, si=+t.dataset.si;
  if(f==='title'&&s)s.title=t.value;
  else if(f==='date'&&s){if(!t.value)return;s.date=t.value;}
  else if(f==='splitId'&&s){var sp=splitById(t.value);if(!sp)return;s.splitId=sp.id;s.splitName=sp.name;}
  else if(f==='ename'&&e){e.machine=t.value;}
  else if(f==='reps'&&e&&e.sets[si]){e.sets[si].reps=Math.max(0,parseInt(t.value,10)||0);cascade(e,si);}
  else if(f==='weight'&&e&&e.sets[si]){e.sets[si].weight=Math.max(0,parseFloat(t.value)||0);cascade(e,si);}
  else if(f==='bm'||f==='bdate'){var bx=bodyById(t.dataset.bid);if(!bx)return;if(f==='bdate'){if(!t.value)return;bx.date=t.value;}else{var bk=t.dataset.k;if(t.value===''){delete bx.m[bk];}else{bx.m[bk]=Math.max(0,parseFloat(t.value)||0);}}}
  else if(f==='mname'){
    if(!full)return;
    var mp2=splitById(t.dataset.spid), ix=+t.dataset.i; if(!mp2)return;
    var oldN=mp2.machines[ix], newN=t.value.trim();
    if(!newN||newN===oldN){t.value=oldN;return;}
    var lo=oldN.trim().toLowerCase(), cnt=0;
    S.splits.forEach(function(p2){p2.machines=p2.machines.map(function(x){return x.trim().toLowerCase()===lo?newN:x;});});
    mp2.machines[ix]=newN;
    S.sessions.forEach(function(s2){s2.entries.forEach(function(e2){if(e2.machine.trim().toLowerCase()===lo){e2.machine=newN;cnt++;}});});
    showToast('Renamed to '+newN+(cnt?' · updated in '+cnt+' logged '+(cnt===1?'entry':'entries'):''),null);
  }
  else if(f==='sname'){var p=splitById(t.dataset.spid);if(!p)return;p.name=t.value;}
  else return;
  commit();
  if(full){var id=document.activeElement&&document.activeElement.id;render();if(id&&id!==t.id){var x=document.getElementById(id);if(x)x.focus();}}
}
root.addEventListener('pointerdown',function(ev){
  var hd=ev.target.closest('.drag'); if(!hd)return;
  var li=hd.closest('li'), ul=li&&li.parentNode; if(!ul||!ul.dataset.spid)return;
  ev.preventDefault(); dragging=true; li.classList.add('dragging');
  var pid=ev.pointerId; document.body.style.userSelect='none'; document.body.style.webkitUserSelect='none';
  function mv(e){
    if(e.pointerId!==pid)return; e.preventDefault();
    var items=[].slice.call(ul.children).filter(function(x){return x!==li;}), y=e.clientY, before=null;
    for(var k=0;k<items.length;k++){var r=items[k].getBoundingClientRect();if(y<r.top+r.height/2){before=items[k];break;}}
    if(before){if(li.nextSibling!==before)ul.insertBefore(li,before);}else if(ul.lastChild!==li)ul.appendChild(li);
    if(y<70)window.scrollBy(0,-14);else if(y>window.innerHeight-70)window.scrollBy(0,14);
  }
  function up(e){
    if(e&&e.pointerId!==pid)return;
    window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);
    document.body.style.userSelect=''; document.body.style.webkitUserSelect='';
    dragging=false; li.classList.remove('dragging');
    var sp=splitById(ul.dataset.spid); if(!sp){render();return;}
    var order=[].slice.call(ul.children).map(function(x){return +x.dataset.i;});
    if(order.some(function(v,k){return v!==k;})){var old=sp.machines.slice();sp.machines=order.map(function(k){return old[k];});commit();}
    render();
  }
  window.addEventListener('pointermove',mv,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
});
root.addEventListener('input',function(ev){var t=ev.target;if(t.tagName==='SELECT'||t.type==='date')return;applyField(t,false);});
root.addEventListener('change',function(ev){applyField(ev.target,true);});
root.addEventListener('submit',function(ev){
  ev.preventDefault();
  var fm=ev.target, k=fm.dataset.form;
  if(k==='signin'){doSignIn(fm);return;}
  var inp=fm.querySelector('input'), v=(inp.value||'').trim(); if(!v)return;
  if(k==='custom'){
    var s=cur(); if(!s)return; var sp=splitById(s.splitId), chk=document.getElementById('f-savelib');
    if(sp&&chk&&chk.checked&&!sp.machines.some(function(m){return m.toLowerCase()===v.toLowerCase();}))sp.machines.push(v);
    newEntry(s,v); return;
  }
  if(k==='addMachine'){var p=splitById(fm.dataset.spid);if(p.machines.some(function(m){return m.toLowerCase()===v.toLowerCase();})){showToast(v+' is already in '+p.name,null);return;}p.machines.push(v);commit();render();var r=document.getElementById('f-am-'+p.id);if(r)r.focus();return;}
  if(k==='addSplit'){S.splits.push({id:uid(),name:v,machines:[]});commit();render();return;}
});

/* ---------- start ---------- */
readHash();
render();
if(auth)syncNow();
setTimeout(function(){loadXLSX().catch(function(){});},1500);
if('serviceWorker' in navigator&&location.protocol!=='file:'){window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){});});}
})();
