'use strict';(()=>{
const $=x=>document.getElementById(x);
const notice=(t,k='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),t,k):($('status').textContent=t);
const statusText={create:'تم إنشاء الحساب',password:'تم تغيير كلمة المرور',enable:'تم تفعيل الحساب',disable:'تم إيقاف الحساب'};
let busy=false,recheck=false,owner=null,epoch=0,active=true;
const valid=(a)=>a?.role==='manager'&&Boolean(a.id);
const same=(a,b)=>valid(a)&&valid(b)&&a.id===b.id;
const current=(g)=>active&&!document.hidden&&navigator.onLine!==false&&g===epoch;
async function req(path,data){
 const r=await fetch('/api/signing/'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,credentials:'same-origin',cache:'no-store'});
 if(!r.ok)throw Error('تعذر الإجراء أو انتهت الجلسة');
 return r.json();
}
function clear(){
 epoch++;owner=null;
 $('panel').hidden=true;$('rows').replaceChildren();$('password').value='';$('id').value='';
}
async function load(g){
 const me=await req('me');
 if(!current(g))return false;
 if(!valid(me))throw Error('للمدير فقط');
 const roster=await req('account-admin');
 if(!current(g))return false;
 const again=await req('me');
 if(!current(g))return false;
 if(!same(me,again)||roster?.manager!==me.id||!Array.isArray(roster.accounts))throw Error('تغيرت الجلسة؛ حدّث الصفحة');
 if(owner&&!same(owner,me)){$('id').value='';$('password').value='';}
 owner=me;$('rows').replaceChildren();
 for(const r of roster.accounts){
  const item=document.createElement('article');
  item.textContent=r.id+' — '+r.role+' — '+(r.active?'نشط':'موقوف');
  if(r.role!=='manager'){
   const b=document.createElement('button');b.textContent='اختيار';
   b.onclick=()=>{if(!busy&&current(g)&&same(owner,me)){$('id').value=r.id;$('role').value=r.role;$('password').value='';}};
   item.append(b);
  }
  $('rows').append(item);
 }
 $('panel').hidden=false;
 notice('تم تحديث الحسابات','success');return true;
}
async function act(action){
 if(busy||!current(epoch)){if(!action)recheck=true;return;}
 const g=epoch;
 if(action==='create'&&/^\d{10}$/.test($('id').value.trim().replace(/[_-]/g,''))){
  notice('استخدم اسم مستخدم غير شخصي، لا رقم هوية','error');return;
 }
 busy=true;let acknowledged=false;
 for(const x of ['create','passwordChange','enable','disable','refresh','id','role','password'])$(x).disabled=true;
 try{
  notice('جارٍ تنفيذ الإجراء…','pending');
  if(action){
   const account=$('id').value.trim(),role=$('role').value,password=$('password').value;
   $('password').value='';
   const me=await req('me');
   if(!current(g))return;
   if(!same(me,owner))throw Error('تغيرت الجلسة');
   if(action==='disable'&&!confirm('إيقاف الحساب وإلغاء جلساته؟')){notice('تم إلغاء الإجراء','info');return;}
   if(!current(g))return;
   await req('account-admin',{action,id:account,role,password,expectedManager:me.id});
   acknowledged=true;
  }
  if(current(g)&&await load(g)&&action)notice(statusText[action],'success');
 }catch(e){
  if(current(g)){clear();notice(acknowledged?'تم تنفيذ الإجراء؛ تعذر تحديث عرض الحسابات':e.message,acknowledged?'info':'error');}
 }finally{
  busy=false;
  for(const x of ['create','passwordChange','enable','disable','refresh','id','role','password'])$(x).disabled=false;
  if(recheck){recheck=false;if(current(epoch))act();}
 }
}
$('create').onclick=()=>act('create');$('passwordChange').onclick=()=>act('password');
$('enable').onclick=()=>act('enable');$('disable').onclick=()=>act('disable');$('refresh').onclick=()=>act();
window.addEventListener('pagehide',()=>{active=false;clear();});
window.addEventListener('pageshow',e=>{active=true;if(e.persisted)act();});
window.addEventListener('offline',()=>{clear();notice('تعذر التحقق من الجلسة؛ أُخفيت الحسابات حتى عودة الاتصال','error');});
window.addEventListener('online',()=>act());
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else act();});
act();
})();
