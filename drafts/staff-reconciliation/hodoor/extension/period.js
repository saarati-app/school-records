'use strict';
function reportPeriod(selection, now=new Date()){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(now);
 if(selection==null)return {from:today.slice(0,8)+'01',to:today};
 const {from,to}=selection;
 for(const value of [from,to]){
  if(typeof value!=='string'||!/^20\d\d-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw Error('date');
 }
 if(from>to||to>today||Date.parse(to)-Date.parse(from)>366*86400000)throw Error('range');
 return {from,to};
}
// Default approved update overlaps the last accepted day to capture a revised
// observation, even across months/years. The first import starts at the reviewed
// active term if known. Explicit user-selected dates always take precedence.
function approvedReportPeriod(selection,checkpoint,now=new Date()){
 const today=reportPeriod(null,now).to,yesterday=new Date(Date.parse(today)-864e5).toISOString().slice(0,10);
 if(selection!=null){if(selection.to>yesterday)throw Error('اختر أيامًا سابقة فقط');return reportPeriod(selection,now);}
 const dow=new Date(today+'T12:00:00Z').getUTCDay(),lookback=dow===0?7:dow===4?3:2;
 const recent=new Date(Date.parse(today)-lookback*864e5).toISOString().slice(0,10);
 const start=[recent,checkpoint?.latestDay??checkpoint?.termFrom,checkpoint?.pendingDay].filter(x=>x&&x<=yesterday).sort()[0];
 return reportPeriod({from:checkpoint?.termFrom&&start<checkpoint.termFrom&&!checkpoint?.pendingDay?checkpoint.termFrom:start,to:yesterday},now);
}
if(typeof module!=='undefined'){module.exports=reportPeriod;module.exports.approvedPeriod=approvedReportPeriod;}
