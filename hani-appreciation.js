'use strict';(()=>{
const $=x=>document.getElementById(x),map={effort:'الجهود المتميزة',excellence:'التميز والمثابرة',activity:'المشاركة في الأنشطة',initiative:'المبادرة المهنية',custom:'عبارة مخصصة'};
const label={teacher:'معلم',student:'طالب'},today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let people=[],busy=false,generation=0;
const status=(text,kind='info')=>window.HaniVisualStatus?.show?window.HaniVisualStatus.show($('status'),text,kind):($('status').textContent=text);
function item(value,text){const o=document.createElement('option');o.value=value;o.textContent=text;return o;}
async function api(method='GET',data){
 const r=await fetch('/api/signing/appreciation',{method,cache:'no-store',credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
 if(!r.ok)throw Error([401,403,404].includes(r.status)?'هذه الصفحة للمدير التجريبي فقط':(await r.json()).error||'تعذر حفظ المسودة');
 return r.json();
}
function template(){const custom=$('template').value==='custom';$('custom').hidden=!custom;$('text').required=custom;if(!custom)$('text').value='';}
function recipient(){const person=people.find(x=>x.id===$('recipient').value),extra=person?.role==='teacher'?'initiative':'activity';$('template').replaceChildren(...['effort','excellence',extra,'custom'].map(x=>item(x,map[x])));template();}
async function open(){
 const current=++generation;$('create').hidden=true;$('created').hidden=true;$('open-signature').removeAttribute('href');
 try{
  const r=await api();if(current!==generation)return;people=r.recipients;
  $('recipient').replaceChildren(...people.map(x=>item(x.id,x.displayName+' ('+label[x.role]+')')));
  recipient();$('date').value=today;$('create').hidden=!people.length;status(people.length?'اختر المستفيد والقالب':'لا توجد حسابات تجريبية متاحة');
 }catch(e){if(current===generation)status(e.message,'error');}
}
$('recipient').onchange=recipient;$('template').onchange=template;
$('create').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const data={recipient:$('recipient').value,template:$('template').value,date:$('date').value};
 if(!people.some(x=>x.id===data.recipient)||!Object.hasOwn(map,data.template)||!/^\d{4}-\d{2}-\d{2}$/.test(data.date))return status('اختر المستفيد والقالب وحدد التاريخ','error');
 if(data.template==='custom'){
  data.text=$('text').value.trim();
  if(!data.text||data.text.length>400)return status('اكتب عبارة شكر لا تتجاوز ٤٠٠ حرف','error');
 }
 const current=generation;busy=true;$('prepare').disabled=true;$('created').hidden=true;
 try{
  const r=await api('POST',data);if(current!==generation)return;
  $('open-signature').href='/hani-sequential-ui.html?portal=1&record='+encodeURIComponent(r.id);$('created').hidden=false;
  status('حُفظت المسودة؛ لم تصدر شهادة بعد','success');
 }catch(e){if(current===generation)status(e.message,'error');}
 finally{busy=false;$('prepare').disabled=false;}
};
window.addEventListener('pagehide',()=>{generation++;people=[];$('recipient').replaceChildren();$('text').value='';$('create').hidden=true;$('created').hidden=true;$('open-signature').removeAttribute('href');});
window.addEventListener('pageshow',e=>{if(e.persisted)open();});
open();
})();
