'use strict';
(()=>{const $=s=>document.querySelector(s);let token='',record='',actor=null,current=null,busy=false,pad=null;const status=s=>$('#status').textContent=s;const labels={manager:'المدير',teacher:'المعلم',supervisor:'المشرف',parent:'ولي الأمر',student:'الطالب'};
async function request(path,method='GET',data){const response=await fetch('/api/signing'+path,{method,headers:{Authorization:'Bearer '+token,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'});const v=await response.json();if(!response.ok)throw Object.assign(Error(v.error||'تعذر الإجراء'),{status:response.status});return v;}
function render(){const r=current;if(!r)return;$('#document').hidden=false;$('#body').textContent=r.body;$('#steps').replaceChildren(...r.slots.map(s=>{const li=document.createElement('li');li.textContent=(s.ink?'✓ ':'○ ')+(labels[s.role]||s.role)+' — '+s.id;return li}));const next=r.slots.find(s=>!s.ink);$('#state').textContent=r.approval?'معتمد ومقفل':next?'بانتظار '+labels[next.role]:'بانتظار الاعتماد النهائي';$('#sign-area').hidden=!!r.approval||!next||next.account!==actor.id||next.role!==actor.role;$('#approve').hidden=!!r.approval||!!next||actor.role!=='manager';$('#reopen-area').hidden=!r.approval||actor.role!=='manager';if(!$('#sign-area').hidden&&!pad){pad=SchoolInk496.pad($('#pad'));}if(pad)pad.clear();}
async function refresh(){current=await request('/records/'+encodeURIComponent(record));render();}
function reset(){token='';record='';actor=null;current=null;$('#document').hidden=true;$('#connection').hidden=false;$('#token').value='';if(pad)pad.clear();}
async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;try{await fn()}catch(e){if(e.status===401)reset();status(e.status===409?'تغيرت حالة المستند. حدّث المستند قبل المحاولة مجدداً.':e.message)}finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
$('#open').onclick=()=>run(async()=>{token=$('#token').value.trim();record=$('#record').value.trim();actor=await request('/me');await refresh();$('#connection').hidden=true;$('#token').value='';status('تم فتح المستند');});
$('#refresh').onclick=()=>run(async()=>{await refresh();status('تم التحديث');});
$('#clear').onclick=()=>pad?.clear();
$('#width').oninput=()=>{if(pad?.setWidth)pad.setWidth(Number($('#width').value));};
async function change(action,input){current=await request('/records/'+encodeURIComponent(record)+'/'+action,'POST',{version:current.version,...input});render();}
$('#sign').onclick=()=>run(async()=>{const ink=pad?.vector();if(!ink?.strokes?.length||ink.legacy)return status('ارسم توقيعاً صالحاً أولاً');const next=current.slots.find(s=>!s.ink);await change('sign',{slot:next.id,ink});status('تم حفظ التوقيع في الخادم');});
$('#approve').onclick=()=>run(async()=>{await change('approve',{});status('تم الاعتماد النهائي');});
$('#reopen').onclick=()=>run(async()=>{const reason=$('#reason').value.trim();if(!reason)return status('اكتب سبب إعادة الفتح');await change('reopen',{reason});$('#reason').value='';status('تم حفظ النسخة السابقة وإعادة فتح المستند');});
$('#logout').onclick=()=>run(async()=>{await request('/logout','POST');reset();status('تم تسجيل الخروج');});
})();
