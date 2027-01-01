'use strict';
// Distinct no-loss inference: an approved partial request paired with a
// PRESENT attendance observation with a valid arrival and missing final punch.
const {createHash}=require('node:crypto'),core=require('./reconcile.cjs');
const key=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const type='permission-checkout',title='مساءلة عدم تسجيل الانصراف في حضوري';
const replies=['لم أستخدم الاستئذان','استخدمت الاستئذان وتعطل التسجيل','استخدمت الاستئذان ونسيت تسجيل الانصراف','أطلب مراجعة الواقعة','سبب آخر يحتاج مراجعة'];
const decisions=['العذر مقبول — تمت مراجعة الإفادة وإغلاق الاستيضاح','العذر غير مقبول — تمت مراجعة الإفادة؛ متابعة دون مدة هدر'];
const reviewNotes=['مرجع محلي موثق','تعطل حضوري','نسيان تسجيل الانصراف','لم يستخدم الاستئذان','يحتاج متابعة الجهة المختصة'];
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function ended(day,end,now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const today=parts.year+'-'+parts.month+'-'+parts.day;return day<today||day===today&&Number(parts.hour)*60+Number(parts.minute)>=end;
}
function candidates(st,context,now=new Date(),review=[]){
 const observations=new Map([...st.observations.values()].map(a=>[JSON.stringify([a.teacher,a.day]),a])),out=[];
 for(const p of st.permissions.values()){
  if(p.status!=='approved'||p.scope||!Number.isInteger(p.from)||!Number.isInteger(p.to)||p.to<=p.from||!/^[a-f0-9]{64}$/.test(p.requestId))continue;
  const a=observations.get(JSON.stringify([p.teacher,p.day])),s=context.schedule?.[p.day],cal=context.calendar?.[p.day];
  if(!a||a.state!=='present'||!Number.isInteger(a.arrival)||a.departure!==null||[5,6].includes(new Date(p.day+'T12:00:00Z').getUTCDay())||['official','extended','remote','calendar-review'].includes(cal))continue;
  const begin=core.time(s?.from),end=core.time(s?.to);if(begin===null||end===null||begin>=end){review.push({day:p.day,teacher:p.teacher,count:1,reason:'schedule'});continue;}if(a.arrival>=end||p.from<begin||p.from>=end||p.from===begin&&p.to>=end||!ended(p.day,end,now))continue;
 if(!a.reportAsOf||!ended(p.day,end,new Date(a.reportAsOf))){review.push({day:p.day,teacher:p.teacher,count:1,reason:'incomplete-report'});continue;}
 const {reportAsOf,...source}=a;
  out.push({key:key(type,p.teacher,p.day),sourceVersion:key(type,source,p,s,cal??null),type,teacher:p.teacher,day:p.day,requestId:p.requestId,from:p.from,to:p.to,subtype:p.to>=end?"end-of-day":"return-expected",scheduledEnd:end,minutes:null,needsReview:true});
 }
 const groups=new Map();for(const e of out){const g=groups.get(e.key)||[];g.push(e);groups.set(e.key,g);}return [...groups.values()].flatMap(g=>{const end=g.filter(e=>e.subtype==="end-of-day");if(end.length===1)return end;if(g.length===1)return g;review.push({day:g[0].day,teacher:g[0].teacher,count:g.length,reason:'ambiguous'});return [];}).sort((a,b)=>a.day.localeCompare(b.day)||a.from-b.from||a.key.localeCompare(b.key));
}
function departure(reply){let x;try{x=JSON.parse(reply)}catch{fail(400,'إقرار الانصراف المنظم مطلوب');}if(!x||Array.isArray(x)||Object.keys(x).sort().join()!=='time,unknown'||typeof x.unknown!=='boolean'||x.unknown!==(x.time===null)||x.time!==null&&(typeof x.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)))fail(400,'حدد وقت الانصراف الفعلي أو أنه غير معلوم');return {time:x.time,unknown:x.unknown};}
function response(reply,declared,subtype,reasonSchema){
 let x;try{x=JSON.parse(reply)}catch{fail(400,'اختر إفادة الاستيضاح المنظمة');}
 if(reasonSchema===2){const reason=require('./reason-options.cjs');const expected=subtype==='end-of-day'?'explanation,outcome':'exit,explanation,outcome,return';if(!x||Array.isArray(x)||Object.keys(x).sort().join()!==expected)fail(400,'إفادة منظمة فقط دون مرفقات أو معرفات');const r=reason.reason(x.outcome,x.explanation);if(subtype==='end-of-day')return r;
 const valid=v=>v===null||typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 if(!declared||typeof declared.unknown!=='boolean'||!valid(declared.time)||!valid(x.exit)||!valid(x.return)||x.exit===null&&x.return!==null||x.exit!==null&&x.return!==null&&x.exit>=x.return||declared.time!==null&&(x.exit!==null&&x.exit>declared.time||x.return!==null&&x.return>declared.time))fail(400,'أوقات فعلية صحيحة أو اتركها فارغة');
 return {...r,exit:x.exit,return:x.return};}
 if(subtype==='end-of-day'){if(!x||Array.isArray(x)||Object.keys(x).sort().join()!=='outcome,reference'||!replies.includes(x.outcome)||x.reference!==null&&(typeof x.reference!=='string'||!/^[a-f0-9]{64}$/.test(x.reference)))fail(400,'إفادة منظمة ومرجع محلي فقط');return {outcome:x.outcome,reference:x.reference};}
 if(!x||Array.isArray(x)||Object.keys(x).sort().join()!=='exit,outcome,reference,return'||!replies.includes(x.outcome))fail(400,'إفادة منظمة فقط');
 const validClock=v=>v===null||typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 if(!declared||typeof declared.unknown!=='boolean'||!validClock(declared.time))fail(400,'وقّع إقرار الانصراف أولًا');
 if(!validClock(x.exit)||!validClock(x.return)||x.exit===null&&x.return!==null||x.exit!==null&&x.return!==null&&x.exit>=x.return||declared.time!==null&&(x.exit!==null&&x.exit>declared.time||x.return!==null&&x.return>declared.time)||x.outcome===replies[0]&&(x.exit!==null||x.return!==null)||x.reference!==null&&(typeof x.reference!=='string'||!/^[a-f0-9]{64}$/.test(x.reference)))fail(400,'أوقات فعلية صحيحة أو اتركها فارغة، والمرجع رمز محلي فقط');
 return {outcome:x.outcome,exit:x.exit,return:x.return,reference:x.reference};
}
const display=(x,declared,subtype,reasonSchema)=>{const r=typeof x==='string'?response(x,declared,subtype,reasonSchema):x;const explanation=[r.outcome,r.explanation].filter(Boolean).join(' — ');if(subtype==='end-of-day')return explanation;return [explanation,'الخروج الفعلي: '+(r.exit||'غير محدد'),'العودة الفعلية: '+(r.return||'غير محددة'),'الانصراف النهائي: '+(declared?.time||'غير معلوم')].join(' · ')};

module.exports={type,title,replies,decisions,reviewNotes,ended,candidates,departure,response,display};
