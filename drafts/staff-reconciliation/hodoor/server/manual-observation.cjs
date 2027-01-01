'use strict';
// Manager's verified interval is stored in its ONE unsigned inquiry record.
// Derived in the existing event/review path, never added to the official XLSX.
const crypto=require('node:crypto'),key=(...v)=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function build(st,ctx,actual,m,now=new Date()){
 const core=require('./reconcile.cjs'),{teacher,day,from,to,manager}=m,s=ctx.schedule?.[day],cal=ctx.calendar?.[day];
 if(!s||['official','extended','remote','calendar-review'].includes(cal)||[5,6].includes(new Date(day+'T12:00:00Z').getUTCDay()))return null;
 const start=core.time(s.from),end=core.time(s.to);if(start===null||end===null||!Number.isInteger(from)||!Number.isInteger(to)||from<start||to>end||to<=from||!require('./checkout-clarification.cjs').ended(day,to,now))return null;
 const observation=[...st.observations.values()].find(x=>x.teacher===teacher&&x.day===day)||null;
 if(observation&&['absent','leave'].includes(observation.state)||actual.some(x=>x.teacher===teacher&&x.day===day&&(['absence','leave'].includes(x.type)||['late','early','midday'].includes(x.type)&&x.from<to&&x.to>from)))return null;
 const refs=[...st.permissions.values()].filter(p=>p.teacher===teacher&&p.day===day&&(p.scope||p.from<to&&p.to>from)).sort((a,b)=>a.requestId.localeCompare(b.requestId));
 // Untimed/range permissions need review; they cannot establish full timed coverage.
 const spans=[];for(const [a,b] of refs.filter(p=>!p.scope&&p.status==='approved').map(p=>[Math.max(from,p.from),Math.min(to,p.to)]).sort((a,b)=>a[0]-b[0])){const prev=spans.at(-1);if(prev&&a<=prev[1])prev[1]=Math.max(prev[1],b);else spans.push([a,b]);}
 const matchedMinutes=spans.reduce((n,[a,b])=>n+b-a,0),eventKey=key('manager-observed-nonpresence',teacher,day,from,to),sourceVersion=key('manager-observed-nonpresence',{teacher,day,from,to,manager},observation,refs,s,cal??null),saved=st.review.get(eventKey),review=saved?.sourceVersion===sourceVersion?saved:null;
 return {key:eventKey,sourceVersion,type:'midday',manualObservation:true,manager,teacher,day,from,to,minutes:to-from,sourceStatus:refs.map(p=>({requestId:p.requestId,status:p.status,type:p.type,from:p.from,to:p.to,...(p.scope?{scope:p.scope}:{})})),permissionCoverage:{matchedMinutes,uncoveredMinutes:to-from-matchedMinutes},schoolReferences:[],managerDecision:review?.decision||null,decisionDocumented:!!review?.evidenceRef,state:review?.decision||(!refs.length?'missing':refs.some(p=>p.status==='pending')?'pending':'source-reference'),red:!refs.length,needsReview:!review};
}
function events(st,ctx,actual){const candidates=st.manualObservations||[];return candidates.flatMap(m=>{const overlaps=candidates.some(o=>o!==m&&o.teacher===m.teacher&&o.day===m.day&&o.from<m.to&&o.to>m.from);const e=overlaps?null:build(st,ctx,actual,m);return e?[e]:[];});}
async function create(c,{actor,teacher,schoolLabel,term,body}){
 const core=require('./reconcile.cjs'),deployment=require('./deployment-scope.cjs'),cfg=deployment.configuration();
 if(cfg.mode!=='approved-coded'||actor.role!=='manager'||actor.id!==cfg.manager||teacher.id===actor.id)fail(403,'المدير المعتمد فقط');
 if(!body||Object.keys(body).sort().join()!=='action,confirmed,day,from,to'||body.confirmed!==true)fail(400,'أكد رصد عدم التواجد الفعلي');
 let day,from,to;try{day=core.day(body.day);from=core.time(body.from);to=core.time(body.to)}catch{fail(400,'حدد التاريخ والوقت الصحيحين')}
 if(day<term.from||day>term.to)fail(409,'التاريخ خارج الفصل المعتمد');
 const st=await require('../portal/portal-scope.cjs').storeFor(c,{school:actor.school,teacher:teacher.id,from:day,to:day});
 const ctx=await require('./v590.cjs').contextFor(c,{school:actor.school,teacher:teacher.id,from:day,to:day});
 const existing=st.manualObservations.find(x=>x.from===from&&x.to===to&&x.day===day);
 const actual=core.events({...st,manualObservations:[]},ctx);
 const m={teacher:teacher.id,day,from,to,manager:actor.id};
 const e=build(st,ctx,actual,m);if(!e)fail(409,'يلزم دوام معتمد ووقت مضى فعليًا دون تداخل مع غياب أو واقعة مسجلة');
 if(st.manualObservations.some(x=>x!==existing&&x.day===day&&x.from<to&&x.to>from))fail(409,'تتداخل مع رصد سابق؛ راجع المساءلة القائمة');
 const props=require('./proposals.cjs'),coverage=e.permissionCoverage;
 if(existing){const id='hodoor-'+key(actor.school,e.key),row=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[actor.school,id])).rows[0]?.state;if(!row||row.hodoorIncident?.sourceVersion!==e.sourceVersion||row.cancelled)fail(409,'تغير المصدر؛ راجع المساءلة السابقة');return {id,coverage,fullyCovered:false,created:false};}
 if(props.canAcceptDocumented(e))return {fullyCovered:true,coverage,created:false};
 const candidate=props.propose(actor,{id:teacher.id,school:actor.school,role:'teacher',label:teacher.label,schoolLabel},[e],term)[0];
 if(!candidate)fail(409,'الرصد الحالي يحتاج مراجعة');
 const result=await require('./draft-service.cjs').materialize(c,{actor,candidate,events:[...actual,...events(st,ctx,actual),e],scope:term,id:candidate.id,version:candidate.version});
 return {...result,coverage,fullyCovered:false};
}
module.exports={build,events,create};
