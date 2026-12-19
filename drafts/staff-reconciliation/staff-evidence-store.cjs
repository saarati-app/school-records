'use strict';
const {normalize,project,fail}=require('./staff-evidence-contract.cjs');
const {days,reconcile,weekend}=require('./staff-reconciliation.cjs');
const {createHash}=require('node:crypto');
const formatter=new Intl.DateTimeFormat('ar-SA',{calendar:'islamic-umalqura',numberingSystem:'latn',timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric',weekday:'long'});
const dateFields=day=>{const p=Object.fromEntries(formatter.formatToParts(new Date(day+'T12:00:00Z')).map(x=>[x.type,x.value]));return {gregorian:day,hijri:p.year+'-'+p.month+'-'+p.day,weekday:p.weekday}};
const fields='id,source_type AS type,teacher,from_day::text AS "from",to_day::text AS "to",details,file_digest AS "fileDigest",media_type AS "mediaType",state,revision,created_by AS "createdBy",reviewed_by AS "reviewedBy"';
function proposalFingerprint(item){return createHash('sha256').update(JSON.stringify([item.teacher,item.day,item.status,item.state,item.decisions,item.sources])).digest('hex')}
function openEvidence(pool,{enableTransfer=false}={}){
 const canonical=require('../../server-development/staff-ledger.cjs').open(pool,{reviewedCalendar:enableTransfer});
 const lock=(c,a)=>c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
 async function tx(session,fn,write=false){
  if(!session||typeof session.id!=='string')fail(401,'Unauthorized');
  const c=await pool.connect();try{
   await c.query('BEGIN');
   const q=await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE",[session.id]);
   if(!q.rowCount)fail(401,'Unauthorized');const a=q.rows[0];if(a.role!=='manager')fail(403,'Manager only');
   if(write)await lock(c,a);
   const value=await fn(c,a);await c.query('COMMIT');return value
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 async function teacher(c,a,id){
  if(id===null)return;
  const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='teacher' AND active=true FOR SHARE",[id,a.school]);
  if(!q.rowCount)fail(400,'Teacher unavailable');
 }
 async function read(c,a,id,locked=false){
  if(typeof id!=='string'||!/^evidence-[a-f0-9]{64}$/.test(id))fail(400,'Invalid evidence reference');
  const q=await c.query('SELECT '+fields+' FROM hani_staff_evidence WHERE school=$1 AND id=$2'+(locked?' FOR UPDATE':''),[a.school,id]);
  if(!q.rowCount)fail(404,'Evidence unavailable');return q.rows[0];
 }
 async function audit(c,a,e,action,reason){await c.query('INSERT INTO hani_staff_evidence_audit(school,evidence,actor,action,revision,reason) VALUES($1,$2,$3,$4,$5,$6)',[a.school,e.id,a.id,action,e.revision,reason])}
 async function reportTx(c,a,from,to){
   let dates;try{dates=days(from,to)}catch{fail(400,'Invalid date range')}
   const roster=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='teacher' AND active=true ORDER BY id",[a.school])).rows.map(x=>x.id);
   if(roster.length*dates.length>50000)fail(400,'Report range too large');
   const h=(await c.query('SELECT id,teacher,day::text AS day,state FROM hani_hodoor_observations WHERE school=$1 AND teacher=ANY($2::text[]) AND day BETWEEN $3 AND $4 ORDER BY teacher,day,state',[a.school,roster,from,to])).rows;
   const e=(await c.query('SELECT '+fields+' FROM hani_staff_evidence WHERE school=$1 AND (teacher IS NULL OR teacher=ANY($2::text[])) AND from_day<=$4 AND to_day>=$3 ORDER BY from_day,id LIMIT 5001',[a.school,roster,from,to])).rows;
   if(e.length>5000)fail(400,'Evidence report range too large');
   const projected=project(e);
   if(enableTransfer&&roster.length){
    const signed=(await c.query(`SELECT r.state FROM hani_sign_records r JOIN hani_sign_pdf_archive z ON z.record=r.id AND z.version=r.version AND z.approval_digest=(r.state#>>'{approval,digest}') WHERE r.school=$1 AND r.id LIKE 'paper-attendance-%' AND r.state#>>'{paperAttendance,teacher}'=ANY($2::text[]) AND r.state#>>'{paperAttendance,date}' BETWEEN $3 AND $4 LIMIT 5001`,[a.school,roster,from,to])).rows;
    if(signed.length>5000)fail(400,'Narrow the attendance report period');
    for(const {state} of signed){
     const p=state.paperAttendance,verify=require('../../server-development/sequential-policy.cjs').verify;
     if(p?.schema===1&&p.arrival&&p.departure&&verify(state))projected.paper.push({id:state.id,source:state.id,teacher:p.teacher,day:p.date,state:'approved',arrival:p.arrival,departure:p.departure});
    }
   }
   const rows=roster.length?reconcile({teachers:roster,from,to,hodoor:h,...projected}).map(r=>({...r,...dateFields(r.day)})):[];
   const totals={days:rows.length,needsReview:rows.filter(r=>r.needsReview).length,unresolvedAbsence:rows.filter(r=>r.status==='unresolved-absence').length,conflicts:rows.filter(r=>r.status==='review').length,unrecorded:rows.filter(r=>r.status==='unrecorded').length,countedAbsence:rows.filter(r=>r.countAbsence).length,pendingEvidence:e.filter(r=>r.state==='draft').length};
   // Reviewed sources do not establish full attendance coverage or authorise automatic ledger writes.
   return {from,to,source:'hodoor-and-reviewed-evidence',complete:false,rows,totals,evidence:e,paperClocks:projected.paper};
 }
 // Checking a copy of a pending Fares request does not approve it.
 function pendingFor(evidence,row){
   return evidence.filter(x=>(x.state==='draft'||x.state==='reviewed'&&x.type==='fares'&&x.details.externalState==='pending')&&x.from<=row.day&&x.to>=row.day&&(x.teacher===row.teacher||x.type==='calendar'&&x.details.scope!=='students'));
 }
 async function transferPreviewTx(c,a,from,to,report){
   const {rows,evidence}=report??await reportTx(c,a,from,to);
   const ledger=(await c.query("SELECT event_key,teacher,from_day::text AS \"from\",to_day::text AS \"to\" FROM hani_staff_ledger WHERE school=$1 AND kind='absence' AND from_day<=$3 AND to_day>=$2 ORDER BY teacher,from_day,event_key LIMIT 5001",[a.school,from,to])).rows;
   if(ledger.length>5000)fail(400,'Ledger range too large');
   if(rows.filter(x=>x.countAbsence||x.needsReview).length>2000)fail(400,'Narrow the transfer preview period');
   const items=[];
   for(const row of rows){
    if(!row.countAbsence&&!row.needsReview)continue;
    const existing=ledger.filter(x=>x.teacher===row.teacher&&x.from<=row.day&&x.to>=row.day).map(x=>x.event_key);
    const pending=pendingFor(evidence,row).map(x=>x.id);
    const decisions=evidence.filter(x=>x.type==='manual'&&x.state==='reviewed'&&x.details.kind==='absence'&&x.teacher===row.teacher&&x.from<=row.day&&x.to>=row.day).map(x=>({id:x.id,revision:x.revision,digest:x.fileDigest}));
    const state=existing.length?'existing-ledger':row.needsReview?'unresolved':pending.length?'pending-evidence':row.excluded||!decisions.length?'blocked':'candidate';
    const item={teacher:row.teacher,day:row.day,hijri:row.hijri,status:row.status,state,existing,pending,decisions};
    if(enableTransfer&&state==='candidate')item.fingerprint=proposalFingerprint({...item,sources:row.sources});
    items.push(item);
   }
   const totals=Object.fromEntries(['existing-ledger','unresolved','pending-evidence','blocked','candidate'].map(k=>[k,items.filter(x=>x.state===k).length]));
   return {from,to,items,totals,readOnly:true,transferEnabled:enableTransfer};
 }
 return {
  create(session,input,bytes){return tx(session,async(c,a)=>{
   if(!Buffer.isBuffer(bytes)||bytes.length>5*1024*1024)fail(400,'Invalid evidence file');
   const copy=Buffer.from(bytes),e=normalize(input,copy);await teacher(c,a,e.teacher);
   const q=await c.query('INSERT INTO hani_staff_evidence(school,id,source_type,teacher,from_day,to_day,details,file_digest,media_type,source_bytes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING '+fields,[a.school,e.id,e.type,e.teacher,e.from,e.to,JSON.stringify(e.details),e.fileDigest,e.mediaType,copy,a.id]);
   if(!q.rowCount)return {...await read(c,a,e.id),created:false};
   await audit(c,a,q.rows[0],'create','');return {...q.rows[0],created:true};
  },true)},
  get(session,id){return tx(session,(c,a)=>read(c,a,id))},
  source(session,id){return tx(session,async(c,a)=>{
   await read(c,a,id);const q=await c.query('SELECT source_bytes,media_type,file_digest FROM hani_staff_evidence WHERE school=$1 AND id=$2',[a.school,id]);
   const r=q.rows[0];if(createHash('sha256').update(r.source_bytes).digest('hex')!==r.file_digest)fail(409,'Evidence integrity mismatch');
   return {bytes:r.source_bytes,mediaType:r.media_type,fileDigest:r.file_digest};
  })},
  decide(session,id,{action,revision,confirmed,reason,reviewedDigest,checkedPaperSignatures}={}){return tx(session,async(c,a)=>{
   if(!['review','reject','revoke'].includes(action)||!Number.isSafeInteger(revision)||revision<1||typeof reason!=='string'||!reason.trim()||reason.length>500||confirmed!==true)fail(400,'Explicit reviewed decision required');
   const old=await read(c,a,id,true);
   if(old.revision!==revision)fail(409,'Evidence revision changed');
   if(action==='revoke'?old.state!=='reviewed':old.state!=='draft')fail(409,'Invalid evidence transition');
   if(action==='review'){
    if(reviewedDigest!==old.fileDigest)fail(409,'Review the current source document');
    if(old.type==='paper'&&checkedPaperSignatures!==true)fail(400,'Confirm the three paper signatures');
    await teacher(c,a,old.teacher);
   }
   const state={review:'reviewed',reject:'rejected',revoke:'revoked'}[action];
   const q=await c.query('UPDATE hani_staff_evidence SET state=$3,revision=revision+1,reviewed_by=$4,reviewed_at=now() WHERE school=$1 AND id=$2 RETURNING '+fields,[a.school,id,state,a.id]);
   await audit(c,a,q.rows[0],action,reason.trim());return q.rows[0];
  },true)},
  list(session,from,to){return tx(session,async(c,a)=>{
   try{days(from,to)}catch{fail(400,'Invalid date range')}
   const rows=(await c.query('SELECT '+fields+' FROM hani_staff_evidence WHERE school=$1 AND from_day<=$3 AND to_day>=$2 ORDER BY from_day,id LIMIT 5001',[a.school,from,to])).rows;if(rows.length>5000)fail(400,'Evidence list range too large');return rows;
  })},
  summary(session,from,to){return tx(session,async(c,a)=>{const {evidence,paperClocks,...report}=await reportTx(c,a,from,to);return report})},
  transferPreview(session,from,to){return tx(session,(c,a)=>transferPreviewTx(c,a,from,to))},
  activityWorkbook(session,from,to){return tx(session,async(c,a)=>{
   const report=await reportTx(c,a,from,to);
   const absence=await transferPreviewTx(c,a,from,to,report);
   const assignments=report.rows.filter(x=>!x.excluded&&!x.needsReview&&['annual','work-assignment'].includes(x.status)&&!pendingFor(report.evidence,x).length)
     .map(x=>({teacher:x.teacher,day:x.day,hijri:x.hijri,status:x.status}));
   const official=new Map();
   for(const x of report.evidence){
    if(x.state!=='reviewed'||x.type!=='calendar'||x.details.kind!=='official'||x.details.scope==='students')continue;
    for(const day of days(x.from<from?from:x.from,x.to>to?to:x.to)){
     if(weekend(day))continue;
     if(!official.has(day)||x.details.scope==='all')official.set(day,x.details.scope);
    }
   }
   const calendars=[...official.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([day,scope])=>({day,scope,...dateFields(day)}));
   const rosterByDay=new Map();
   for(const row of report.rows)rosterByDay.set(row.day,(rosterByDay.get(row.day)??0)+1);
   // A reviewed paper timestamp is reported only when all reviewed sources
   // for the teacher/day agree. Never infer an arrival from an absent mark.
   const clocks=new Map();
   for(const x of report.paperClocks){
    const key=JSON.stringify([x.teacher,x.day]);
    if(!clocks.has(key))clocks.set(key,new Set());
    clocks.get(key).add(x.arrival);
   }
   const arrivals=[];
   for(const row of report.rows){
    if(row.status!=='paper-attendance'||row.excluded||row.needsReview||pendingFor(report.evidence,row).length)continue;
    const values=clocks.get(JSON.stringify([row.teacher,row.day]));
    if(values?.size!==1)continue;
    const arrival=values.values().next().value;
    if(typeof arrival==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(arrival)&&arrival>='08:30'&&arrival<='09:30'){
     arrivals.push({teacher:row.teacher,day:row.day,hijri:row.hijri,arrival});
    }
   }
   return {...absence,assignments,calendars,rosterByDay,arrivals};
  })},

  transfer(session,b){return tx(session,async(c,a)=>{
   if(!enableTransfer)fail(404,'Transfer preview only');
   if(b?.confirmed!==true||!Array.isArray(b.items)||!b.items.length||b.items.length>30)fail(400,'Explicit selection and confirmation required');
   const matching=(await transferPreviewTx(c,a,b.from,b.to)).items;
   const current=new Map(matching.map(x=>[JSON.stringify([x.teacher,x.day]),x]));
   const seen=new Set(),events=[];
   for(const v of b.items){
    if(!v||typeof v.teacher!=='string'||v.teacher.length>128||typeof v.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.day)||typeof v.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(v.fingerprint))fail(400,'Invalid transfer selection');
    const k=JSON.stringify([v.teacher,v.day]);if(seen.has(k))fail(400,'Duplicate absence selection');seen.add(k);
    const row=current.get(k);if(!row||row.state!=='candidate'||row.status!=='absence'||!row.decisions.length||row.fingerprint!==v.fingerprint)fail(409,'Transfer preview changed; review again');
    const key='reconciled-'+createHash('sha256').update(JSON.stringify([a.school,row.teacher,row.day])).digest('hex');
    const note='غياب من المصالحة بمراجعة المدير. مراجع القرارات وإصداراتها: '+row.decisions.map(d=>d.id+'@'+d.revision).join('، ');
    if(note.length>2000)fail(409,'Too many decisions; review the evidence');
    events.push({key,teacher:row.teacher,kind:'absence',from:row.day,to:row.day,note});
   }
   return canonical.transferReviewedAbsencesTx(c,a,events);
  },true)}
 }
}
module.exports={openEvidence};
