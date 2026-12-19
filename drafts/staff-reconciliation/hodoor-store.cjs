'use strict';
// Isolated persistence prototype; require server-decoded workbook rows and server-computed file digest.
// Caller must have authenticated the session by the central session service. No public route yet.
const {createHash}=require('node:crypto');
const {preview}=require('./hodoor-import.cjs');
const {days,reconcile}=require('./staff-reconciliation.cjs');
const hijriFormatter=new Intl.DateTimeFormat('ar-SA',{calendar:'islamic-umalqura',numberingSystem:'latn',timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric',weekday:'long'});
function dualDate(day){const p=Object.fromEntries(hijriFormatter.formatToParts(new Date(day+'T12:00:00Z')).map(x=>[x.type,x.value]));return {gregorian:day,hijri:p.year+'-'+p.month+'-'+p.day,weekday:p.weekday}}
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(pool){
 async function tx(session,fn){
  if(!session||typeof session.id!=='string')fail(401,'Unauthorized');
  const c=await pool.connect();try{
   await c.query('BEGIN');
   const r=await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE",[session.id]);
   if(!r.rowCount)fail(401,'Unauthorized');const actor=r.rows[0];if(actor.role!=='manager')fail(403,'Manager only');
   const value=await fn(c,actor);await c.query('COMMIT');return value
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 async function inspect(c,a,b){
  let p;try{p=preview(b)}catch{fail(400,'Invalid import preview')}
  const ids=[...new Set(p.events.map(e=>e.teacher))];
  if(ids.length){const r=await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='teacher' AND active=true AND id=ANY($2::text[]) FOR SHARE",[a.school,ids]);if(r.rowCount!==ids.length)fail(400,'Teacher mapping unavailable')}
  return p;
 }
 async function priorConflicts(c,a,events){
  if(!events.length)return [];
  const dates=events.map(e=>e.day).sort();
  const existing=await c.query("SELECT teacher,day::text AS day,state FROM hani_hodoor_observations WHERE school=$1 AND teacher=ANY($2::text[]) AND day BETWEEN $3 AND $4",[a.school,[...new Set(events.map(e=>e.teacher))],dates[0],dates.at(-1)]);
  const previous=new Map();for(const e of existing.rows){const k=JSON.stringify([e.teacher,e.day]);if(!previous.has(k))previous.set(k,new Set());previous.get(k).add(e.state)}
  return events.flatMap(e=>{const states=[...(previous.get(JSON.stringify([e.teacher,e.day]))||[])].filter(s=>s!=='unrecorded'&&s!==e.state);return e.state!=='unrecorded'&&states.length?[{id:e.id,teacher:e.teacher,day:e.day,incoming:e.state,previous:states.sort()}]:[]})
 }
 function reviewToken(p,crossFileIssues){
  return createHash('sha256').update(JSON.stringify([p.events,p.provenance,p.issues,crossFileIssues])).digest('hex');
 }
 return {
  authorize(session){return tx(session,async()=>true)},
  preview(session,b){return tx(session,async(c,a)=>{const p=await inspect(c,a,b),crossFileIssues=await priorConflicts(c,a,p.events);return {...p,crossFileIssues,reviewToken:reviewToken(p,crossFileIssues),requiresReview:p.requiresReview||crossFileIssues.length>0}})},
  commit(session,b,{acknowledgeConflicts=false,reviewToken:confirmedToken,requirePreview=false}={}){
   return tx(session,async(c,a)=>{
    const p=await inspect(c,a,b);if(!p.events.length)fail(400,'No validated observations');
    if(p.issues.some(x=>!['duplicate-row','conflicting-attendance-day'].includes(x.reason)))fail(409,'Unresolved mapping or date');
    const conflict=p.issues.some(x=>x.reason==='conflicting-attendance-day');
    if(conflict&&acknowledgeConflicts!==true)fail(409,'Review conflicting observations first');
    // Serialise imports per school; the stable event ID and provenance constraints protect idempotence.
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[a.school]);
    // A conflict may also exist in an earlier file; never silently resolve it.
    const crossFileIssues=await priorConflicts(c,a,p.events),cross=crossFileIssues.length>0;
    const currentToken=reviewToken(p,crossFileIssues);
    if(requirePreview===true&&confirmedToken!==currentToken)fail(409,'Review current import preview first');
    if((conflict||cross)&&(acknowledgeConflicts!==true||confirmedToken!==currentToken))fail(409,'Review current conflicting observations first');
    let added=0,proofs=0;
    for(const e of p.events){
     const r=await c.query("INSERT INTO hani_hodoor_observations(school,id,teacher,day,state,imported_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id",[a.school,e.id,e.teacher,e.day,e.state,a.id]);added+=r.rowCount;
     if(!r.rowCount){const old=await c.query("SELECT teacher,day::text AS day,state FROM hani_hodoor_observations WHERE school=$1 AND id=$2",[a.school,e.id]);if(!old.rowCount||old.rows[0].teacher!==e.teacher||old.rows[0].day!==e.day||old.rows[0].state!==e.state)fail(409,'Observation conflict')}
    }
    for(const e of p.provenance){const r=await c.query("INSERT INTO hani_hodoor_provenance(school,observation,file_digest,worksheet_index,row_number,imported_by) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING observation",[a.school,e.id,e.fileDigest,e.worksheetIndex,e.row,a.id]);proofs+=r.rowCount;if(!r.rowCount){const old=await c.query('SELECT observation FROM hani_hodoor_provenance WHERE school=$1 AND file_digest=$2 AND worksheet_index=$3 AND row_number=$4',[a.school,e.fileDigest,e.worksheetIndex,e.row]);if(!old.rowCount||old.rows[0].observation!==e.id)fail(409,'File row already mapped differently')}}
    await c.query("INSERT INTO hani_hodoor_import_audit(school,actor,file_digest,worksheet_index,observation_count,new_observations,provenance_count,acknowledged_conflicts) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[a.school,a.id,b.fileDigest,b.worksheetIndex,p.events.length,added,proofs,Boolean(conflict||cross)]);
    return {observations:p.events.length,newObservations:added,newProvenance:proofs,requiresReview:Boolean(conflict||cross)}
   })
  },
  summary(session,from,to){return tx(session,async(c,a)=>{
   let dates;try{dates=days(from,to)}catch{fail(400,'Invalid date range')}
   const roster=await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='teacher' AND active=true ORDER BY id",[a.school]);
   const teachers=roster.rows.map(x=>x.id);if(teachers.length*dates.length>50000)fail(400,'Report range too large');
   const q=await c.query("SELECT id,teacher,day::text AS day,state FROM hani_hodoor_observations WHERE school=$1 AND teacher=ANY($2::text[]) AND day BETWEEN $3 AND $4 ORDER BY teacher,day,state",[a.school,teachers,from,to]);
   const rows=teachers.length?reconcile({teachers,from,to,hodoor:q.rows}).map(row=>({...row,...dualDate(row.day)})):[];
   const totals={days:rows.length,needsReview:0,unresolvedAbsence:0,conflicts:0,unrecorded:0,countedAbsence:0};for(const row of rows){if(row.needsReview)totals.needsReview++;if(row.status==='unresolved-absence')totals.unresolvedAbsence++;if(row.status==='review')totals.conflicts++;if(row.status==='unrecorded')totals.unrecorded++;if(row.countAbsence)totals.countedAbsence++}
   return {from,to,source:'hodoor-only',complete:false,rows,totals};
  })},
  list(session,from,to){return tx(session,async(c,a)=>{try{days(from,to)}catch{fail(400,'Invalid date range')}const r=await c.query("SELECT id,teacher,day::text AS day,state FROM hani_hodoor_observations WHERE school=$1 AND day BETWEEN $2 AND $3 ORDER BY teacher,day,state",[a.school,from,to]);return r.rows})}
 }
}
module.exports={open};
