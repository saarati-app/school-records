'use strict';
// Read-only projection into the EXISTING cumulative staff ledger. Never insert
// a duplicate staff event, sign an inquiry, or convert a request into a loss.
const scope=require('./deployment-scope.cjs'),core=require('./reconcile.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const kinds={late:'late',early:'early-leave',midday:'permission'};
const decision={accepted:'عذر مقبول',rejected:'عذر غير مقبول',documented:'مرجع موثق'};
function enabled(actor){const cfg=scope.configuration();return cfg.mode==='approved-coded'&&actor.school===cfg.school&&(actor.role==='manager'&&actor.id===cfg.manager||actor.role==='teacher')}
function mergeLegacy(legacy,events,records){
 const out=legacy.map(x=>({...x})),dates=new Map(),byKey=new Map();
 for(const r of records){const x=r.hodoorIncident;if(!x)continue;const k=JSON.stringify([x.day,x.type]);if(!dates.has(k))dates.set(k,[]);dates.get(k).push(r);if(!byKey.has(x.eventKey))byKey.set(x.eventKey,[]);byKey.get(x.eventKey).push(r);}
 for(const e of events){
  if(e.type==='absence'){const existing=out.filter(r=>r.kind==='absence'&&r.from<=e.day&&r.to>=e.day);if(existing.length){for(const r of existing)r.hodoorObserved=true;continue;}out.push({event_key:e.key,teacher:e.teacher,kind:'absence',from:e.day,to:e.day,note:'رصد حضوري؛ لم تعتمد مساءلة',source:'hodoor',hodoorObserved:true,referenceState:e.red?'بلا مرجع':'مرجع من المصدر',draft:null,decision:'قيد المراجعة'});continue;}
  if(e.type==='permission-checkout')continue;
  const kind=kinds[e.type];if(!kind||!Number.isInteger(e.from)||!Number.isInteger(e.to)||e.from>=e.to||e.minutes!==e.to-e.from)continue;
  const prior=dates.get(JSON.stringify([e.day,e.type]))||[],exact=(byKey.get(e.key)||[]).filter(r=>r.hodoorIncident.sourceVersion===e.sourceVersion&&!r.cancelled);if(exact.length>1)fail(409,'Duplicate canonical inquiry reference');const r=exact[0];
  const stage=r?(r.approval?'معتمدة':'التوقيعات '+r.slots.filter(s=>s.ink).length+'/'+r.slots.length):prior.length?'تغير المصدر؛ راجع المساءلة السابقة':'لا توجد مساءلة مرتبطة';
  const draft=r?{id:r.id,version:r.version,approved:!!r.approval,signed:r.slots.filter(s=>s.ink).length,total:r.slots.length,...(r.transactionNumber?{transactionNumber:r.transactionNumber}:{})}:null;
  const sourceState=e.decisionDocumented?'مرجع مراجعة موثق':e.red?'بلا مرجع':e.sourceStatus?.some(x=>x.status==='pending')?'استئذان تحت الإجراء':'مرجع من المصدر';
  const row={event_key:e.key,teacher:e.teacher,kind,from:e.day,to:e.day,startMinute:e.from,endMinute:e.to,durationMinutes:e.minutes,...(e.manualObservation?{manualObservation:true,reviewedMinutes:e.managerDecision?core.decisionMinutes(e):0}:{}),source:'hodoor',sourceVersion:e.sourceVersion,referenceState:sourceState,inquiryState:stage,draft,classification:decision[e.managerDecision]||null,excuseAccepted:e.managerDecision==='accepted'?true:e.managerDecision==='rejected'?false:null,note:e.manualObservation?'عدم التواجد أثناء الدوام (رصد المدير)':'واقعة دقيقة من حضوري',counted:!e.manualObservation||!!e.managerDecision};
  const exactLegacy=out.findIndex(x=>x.event_key===e.key&&x.kind===kind&&x.from===e.day&&x.to===e.day);if(exactLegacy!==-1)out.splice(exactLegacy,1);
  // An old manual row with no clock identity cannot be assumed to be this
  // occurrence. Retain it visibly, flag overlap, and exclude it from totals.
  for(const x of out)if(x.source!=='hodoor'&&x.kind===kind&&x.from<=e.day&&x.to>=e.day){x.ambiguousHodoorOverlap=true;x.counted=false;}
  out.push(row);
 }
 for(const r of records.filter(r=>r.hodoorIncident?.type==='permission-checkout'&&!r.cancelled)){const x=r.hodoorIncident,live=events.find(e=>e.type==='permission-checkout'&&e.key===x.eventKey&&e.sourceVersion===x.sourceVersion);out.push({event_key:x.eventKey,teacher:x.teacher,kind:'clarification',from:x.day,to:x.day,source:'hodoor',sourceVersion:x.sourceVersion,requestedStart:x.from,requestedEnd:x.to,durationMinutes:null,counted:false,referenceState:'طلب استئذان معتمد؛ الانصراف غير مسجل في الرصد',inquiryState:live?(r.approval?'استيضاح معتمد':'استيضاح قيد التوقيع'):'تغير المصدر؛ السجل محفوظ للمراجعة',classification:x.clarificationResolution||null,draft:{id:r.id,version:r.version,approved:!!r.approval,signed:r.slots.filter(s=>s.ink).length,total:r.slots.length},note:'استيضاح مستقل؛ لا مدة هدر'});}
 return out.sort((a,b)=>a.from.localeCompare(b.from)||(a.startMinute??-1)-(b.startMinute??-1)||a.event_key.localeCompare(b.event_key));
}
async function project(c,actor,teacher,from,to,legacy){
 if(!enabled(actor))return legacy;
 if(actor.role==='teacher'&&teacher!==actor.id)fail(403,'Personal staff ledger only');
 if(typeof teacher!=='string'||teacher===scope.configuration().manager)fail(403,'Manager self is not part of the staff ledger');
 const t=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true",[teacher,actor.school]);if(t.rowCount!==1)return legacy;
 try{await scope.verify(c,actor.school);}catch(e){if(/not enabled/.test(String(e.message)))return legacy;throw e;}
 const st=await require('../portal/portal-scope.cjs').storeFor(c,{school:actor.school,teacher,from,to});if(actor.role==='teacher')st.manualObservations=st.manualObservations.filter(x=>x.issued);if(!st.observations.size&&!st.manualObservations.length)return legacy;
 const context=await require('./v590.cjs').contextFor(c,{school:actor.school,teacher,from,to});const events=[...core.events(st,context),...require('./checkout-clarification.cjs').candidates(st,context)].filter(x=>x.teacher===teacher&&x.day>=from&&x.day<=to);
 const rows=await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'hodoorIncident'->>'teacher'=$2 AND state->'hodoorIncident'->>'day' BETWEEN $3 AND $4 ORDER BY id LIMIT 5001",[actor.school,teacher,from,to]);if(rows.rowCount>5000)fail(413,'Narrow cumulative ledger period');
 const policy=require('../../../../server-development/sequential-policy.cjs'),contract=require('./incident-contract.cjs');const records=rows.rows.map(x=>x.state);for(const r of records){const x=contract.shape(r);if(x.teacher!==teacher||x.manager!==scope.configuration().manager||r.school!==actor.school||r.approval&&!policy.verify(r))fail(409,'Inquiry scope or approval integrity mismatch');}
 return mergeLegacy(legacy,events,actor.role==='teacher'?records.filter(r=>!!r.slots[0]?.ink):records);
}
module.exports={enabled,project,mergeLegacy};
