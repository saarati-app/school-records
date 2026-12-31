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
if(typeof module!=='undefined')module.exports=reportPeriod;
