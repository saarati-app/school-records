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
