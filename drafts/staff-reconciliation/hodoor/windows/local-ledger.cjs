'use strict';
const crypto=require('node:crypto'),core=require('../server/reconcile.cjs'),reports=require('../server/reports.cjs');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function empty(){return {schema:1,observations:[],permissions:[],history:[],review:[],batches:[],roster:[],portalEvidence:[],schedule:{},calendar:{},schoolReferences:[],localAudit:[]}}
function restore(s){if(!s||s.schema!==1)throw Error('Unsupported local ledger');return {observations:new Map(s.observations),permissions:new Map(s.permissions),history:s.history,review:new Map(s.review)}}
function serialize(s,m){return {...s,observations:[...m.observations],permissions:[...m.permissions],history:m.history,review:[...m.review]}}
function preview(s,b){const st=restore(s);if(!b||!Array.isArray(b.attendance)||!Array.isArray(b.permissions)||b.attendance.length+b.permissions.length>20000||!/^([a-f0-9]{64})$/.test(b.attendanceDigest)||!/^([a-f0-9]{64})$/.test(b.permissionDigest))throw Error('Invalid batch');
 if(b.issues?.length)throw Error('Unresolved records; import not applied');
 const batch=hash([b.attendanceDigest,b.permissionDigest]);if(s.batches.includes(batch))return {batch,duplicate:true,added:0,changed:0,same:0,token:null};
 const r=core.ingest(st,b);if(r.requiresReview)throw Error('Conflicting source rows; import not applied');
 const differences=[];
 const describe=row=>JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key])=>!['teacher','requestId'].includes(key))));
 for(const name of ['observations','permissions'])for(const [key,row] of r.store[name]){
  const old=st[name].get(key);
  if(old&&JSON.stringify(old)!==JSON.stringify(row))differences.push({teacher:row.teacher,day:row.day,before:describe(old),after:describe(row)});
 }
 return {batch,differences,duplicate:false,added:r.adds,changed:r.changes,same:r.same,token:hash([s.observations,s.permissions,s.batches,b])};
}
function commit(s,b,{token,acknowledgeChanges=false}={}){const p=preview(s,b);if(p.duplicate)return {state:s,summary:p};if(token!==p.token||p.changed>0&&!acknowledgeChanges)throw Error('Current preview or changed-source review required');
 const r=core.ingest(restore(s),b);const roster=new Map(s.roster.map(v=>[v.id,v]));for(const v of b.roster||[]){if(typeof v.id!=='string'||typeof v.name!=='string'||v.name.length>200)throw Error('Invalid roster');roster.set(v.id,v)}
 const state=serialize({...s,batches:[...s.batches,p.batch],roster:[...roster.values()]},r.store);return {state,summary:p}
}
function report(s,args){return reports.view(restore(s),{schedule:s.schedule,calendar:s.calendar,schoolReferences:s.schoolReferences||[]},{actor:{id:args.teacher,role:'teacher'},...args,portalEvidence:s.portalEvidence})}
function configure(s,{from,to,weekdayStart,weekdayEnd}){from=core.day(from);to=core.day(to);if(from>to||Date.parse(to)-Date.parse(from)>366*864e5||!Array.isArray(weekdayEnd)||weekdayEnd.length!==5||core.time(weekdayStart)===null||weekdayEnd.some(t=>core.time(t)===null||core.time(t)<=core.time(weekdayStart)))throw Error('Invalid local school hours');
 const schedule={...s.schedule};for(let t=Date.parse(from);t<=Date.parse(to);t+=864e5){const d=new Date(t),w=d.getUTCDay();if(w<5)schedule[d.toISOString().slice(0,10)]={from:weekdayStart,to:weekdayEnd[w]};}
 return {...s,schedule}
}
function addAudit(s,entry){return {...s,localAudit:[...(s.localAudit||[]),{...entry,at:new Date().toISOString()}]}}
function review(s,{teacher,id,decision,evidence,currentVersion,hasReference=false}){
 if(typeof evidence!=='string'||evidence.trim().length<3||evidence.length>1000||!['accepted','rejected','documented'].includes(decision))throw Error('Explicit decision and evidence required');
 const st=restore(s);
 const ev=core.events(st,{schedule:s.schedule,calendar:s.calendar,schoolReferences:s.schoolReferences||[]}).find(e=>e.key===id&&e.teacher===teacher);
 if(!ev||!['absence','late','early','midday'].includes(ev.type)||!ev.sourceVersion||currentVersion!==ev.sourceVersion)throw Error('Review current incident, not a request or stale item');
 if(typeof hasReference!=='boolean')throw Error('Invalid reference flag');
 const prior=st.review.get(id)||null;core.reviewed(st,ev,decision,evidence.trim());
 if(hasReference||decision==='documented')st.review.get(id).evidenceRef=evidence.trim();
 return addAudit(serialize(s,st),{kind:'manager-review',event:id,prior,decision,hasReference:!!st.review.get(id).evidenceRef,evidence:evidence.trim(),sourceVersion:ev.sourceVersion});
}
function portal(s,{teacher,day,status,evidence}){
 day=core.day(day);if(!s.roster.some(r=>r.id===teacher)||!['reported','not-raised','verified','not-verified','not-reported'].includes(status))throw Error('Invalid learning portal state');
 if(typeof evidence!=='string'||evidence.trim().length<3||evidence.length>1000)throw Error('Evidence or recorded statement required');
 const old=(s.portalEvidence||[]).find(p=>p.teacher===teacher&&p.day===day)||null;
 const record={teacher,day,status,reviewedReference:evidence.trim()};
 return addAudit({...s,portalEvidence:[...(s.portalEvidence||[]).filter(p=>p.teacher!==teacher||p.day!==day),record]},{kind:'learning-portal',prior:old,record});
}
function calendarReview(s,{day,mode,evidence}){
 day=core.day(day);if(!['official','extended','remote','working'].includes(mode)||typeof evidence!=='string'||evidence.trim().length<3||evidence.length>1000)throw Error('Calendar decision reference required');
 const next={...s.calendar};const prior=next[day]||null;if(mode==='working')delete next[day];else next[day]=mode;
 return addAudit({...s,calendar:next},{kind:'calendar',day,prior,mode,evidence:evidence.trim()});
}
function eventVersion(s,{teacher,id}){
 const e=core.events(restore(s),{schedule:s.schedule,calendar:s.calendar,schoolReferences:s.schoolReferences||[]}).find(x=>x.teacher===teacher&&x.key===id);
 if(!e||!e.sourceVersion||!['absence','late','early','midday'].includes(e.type))throw Error('Choose an actual incident');
 return {sourceVersion:e.sourceVersion};
}
function proposedTasks(s,args){
 const {teacher}=args;
 const r=report(s,args);
 const ev=core.events(restore(s),{schedule:s.schedule,calendar:s.calendar,schoolReferences:s.schoolReferences||[]}).filter(x=>x.teacher===teacher&&x.day>=r.term.from&&x.day<=r.term.to);
 const kinds={absence:'غياب',late:'تأخر صباحي',early:'انصراف مبكر',midday:'خروج أثناء الدوام'};
 const individual=reports.pendingIncidents(ev,r).filter(e=>kinds[e.type]).map(e=>({id:e.key,day:e.day,kind:kinds[e.type],from:e.from,to:e.to,minutes:e.type==='absence'?null:e.minutes,text:'واقعة مستقلة تحتاج إفادة ومراجعة المدير، ولا تعد مساءلة صادرة.'}));
 const thresholds=r.financial.informationalDraftStages.map(x=>({...x,text:x.hours===2?'تنبيه شفهي مقترح للمراجعة':x.hours===7?'مسودة إحالة حسم يوم للمراجعة النظامية والاعتمادات المختصة؛ لا حسم تلقائي':'نفيد المعلم بأنه بلغ رصيد ساعات الهدر غير المقبولة '+x.hours+' ساعات، للعلم والإحاطة.'}));
 return {individual,thresholds,year:r.financial.year,reviewedUnacceptedMinutes:r.financial.reviewedUnacceptedMinutes};
}
function handler(req){const s=req.state||empty();switch(req.action){case'coded':return require('../server/coded-batch.cjs').coded(req.batch,req.from,req.to);case'empty':return empty();case'preview':return preview(s,req.batch);case'commit':return commit(s,req.batch,req.options);case'configure':return configure(s,req.config);case'report':return report(s,req.args);case'proposed-tasks':return proposedTasks(s,req.args);case'event-version':return eventVersion(s,req.args);case'review':return review(s,req.args);case'portal':return portal(s,req.args);case'calendar':return calendarReview(s,req.args);default:throw Error('Unsupported local action')}}
if(require.main===module){let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',x=>{input+=x;if(input.length>40*1024*1024)process.exit(4)});process.stdin.on('end',()=>{try{process.stdout.write(JSON.stringify({ok:true,result:handler(JSON.parse(input))}));}catch(e){process.stdout.write(JSON.stringify({ok:false,error:e.message}));process.exitCode=1}})}
module.exports={empty,preview,commit,report,configure,handler,review,portal,calendarReview,eventVersion,proposedTasks};
