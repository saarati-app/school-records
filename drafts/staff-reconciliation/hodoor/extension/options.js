'use strict';
const statusLine=document.querySelector('[role=status]'),from=document.querySelector('#from'),to=document.querySelector('#to');
async function show(){
 const {period}=await chrome.storage.local.get('period');
 const interval=reportPeriod(period);
 from.max=to.max=reportPeriod().to;
 from.value=interval.from;to.value=interval.to;
 statusLine.textContent=period?'الفترة المخصصة محفوظة':'الوضع التلقائي مفعّل';
}
const failed=()=>{statusLine.textContent='تعذر ضبط الفترة. تحقق من التاريخين أو ارجع للوضع التلقائي.'};
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault();
 try{await chrome.storage.local.set({period:reportPeriod({from:from.value,to:to.value})});await show()}catch{failed()}
};
document.querySelector('#reset').onclick=async()=>{
 try{await chrome.storage.local.remove('period');await show()}catch{failed()}
};
show().catch(failed);

const hostPermissions=chrome.runtime.getManifest().host_permissions||[];
if(hostPermissions.some(x=>x.startsWith('https://')&&x!=='https://hather-ui.moe.gov.sa/*')){
 document.querySelector('#bindings').hidden=false;
 document.querySelector('#manual').hidden=false;
 const receipt=document.querySelector('#manualReceipt'),manual=document.querySelector('#manualImport'),manualStatus=document.querySelector('#manualStatus');
 manual.onclick=async()=>{
  if(!/^[a-f0-9]{64}$/.test(receipt.value.trim())){manualStatus.textContent='معرف إيصال محلي غير صالح.';return}
  manual.disabled=true;
  try{
   const ack=await chrome.runtime.sendMessage({action:'manual-receipt',receipt:receipt.value.trim()});
   manualStatus.textContent=ack?.ok?(ack.pendingReview?'تم الاستلام؛ راجع الفروق داخل المنظومة.':ack.duplicate?'سبق استلام الدفعة.':'تم استلام الدفعة.'): 'تعذر استلام الإيصال. تحقق من الربط والفترة وحساب المدير.';
   if(ack?.ok)receipt.value='';
  }catch{manualStatus.textContent='تعذر استلام الإيصال.'}finally{manual.disabled=false}
 };

 const button=document.querySelector('#reviewBindings'),result=document.querySelector('#bindingStatus');
 button.onclick=async()=>{button.disabled=true;try{const r=await chrome.runtime.sendMessage({action:'review-bindings'});result.textContent=r?.ok?'فُتحت مراجعة الربط في حساب المدير.':'تعذر فتح الربط؛ تأكد من السجل المحلي وتسجيل الدخول.'}catch{result.textContent='تعذر فتح الربط.'}finally{button.disabled=false}};
}
