'use strict';
// Explicit reviewed school scopes. Dates partition dated ledgers only after
// a manager confirms this school's boundaries. No historic record is retagged.
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
function year(v){const y=typeof v==='number'&&Number.isSafeInteger(v)?String(v):typeof v==='string'?v.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c>='۰'?0x6f0:0x660))).trim():'';if(!/^\d{4}$/.test(y)||Number(y)<1300||Number(y)>1800)fail(400,'حدد العام الدراسي الهجري بأربع أرقام');return y;}
function selection(academicYear,semester){const y=year(academicYear),n=typeof semester==='string'&&/^[12]$/.test(semester)?Number(semester):semester;if(n!==1&&n!==2)fail(400,'حدد الفصل الدراسي الأول أو الثاني');return {academicYear:y,semester:n};}
function requestScope(req,url){
 const q=url.searchParams,queryYear=q.get('academicYear'),querySemester=q.get('semester'),headerYear=req.headers['x-hani-academic-year'],headerSemester=req.headers['x-hani-semester'];
 if(q.getAll('academicYear').length>1||q.getAll('semester').length>1)fail(400,'نطاق الفصل الدراسي مكرر');
 const hasQuery=queryYear!==null||querySemester!==null,hasHeader=headerYear!==undefined||headerSemester!==undefined;
 if(!hasQuery&&!hasHeader)return null;
 const selected=hasQuery?selection(queryYear,querySemester):selection(headerYear,headerSemester);
 if(hasHeader&&hasQuery){const h=selection(headerYear,headerSemester);if(h.academicYear!==selected.academicYear||h.semester!==selected.semester)fail(409,'تغير الفصل الدراسي؛ افتح السجل من الفصل المحدد.');}
 return selected;
}
function checkDates(scope,from,to=from){
 if(!scope)return;
 if(!scope.from||!scope.to)fail(409,'حدّد واعتمد تاريخ بداية ونهاية هذا الفصل الدراسي أولًا.');
 if(!day(from)||!day(to)||from>to||from<scope.from||to>scope.to)fail(409,'التاريخ خارج الفصل الدراسي المحدد؛ اختر تاريخًا ضمنه أو غيّر الفصل.');
}
function contained(scope,from,to=from){return !!scope?.from&&!!scope?.to&&day(from)&&day(to)&&from<=to&&from>=scope.from&&to<=scope.to;}
const meta='academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision,reviewed_at AS "reviewedAt"';
const actor=async(c,s)=>{const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE",[s.id])).rows[0];if(!a||!['manager','teacher','parent','supervisor'].includes(a.role))fail(403,'Forbidden');return a;};
function open(pool){
 async function tx(s,fn){const c=await pool.connect();try{await c.query('BEGIN');const a=await actor(c,s);const present=(await c.query("SELECT to_regclass('public.hani_academic_terms') IS NOT NULL AS ready")).rows[0]?.ready;if(!present)fail(503,'إعداد الفصول الدراسية غير متاح بعد');const out=await fn(c,a);await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e}finally{c.release();}}
 return {
  list(s){return tx(s,async(c,a)=>({terms:(await c.query('SELECT '+meta+' FROM hani_academic_terms WHERE school=$1 ORDER BY academic_year,semester',[a.school])).rows}));},
  resolve(s,scope,{requireDates=true}={}){if(!scope)return null;const key=selection(scope.academicYear,scope.semester);return tx(s,async(c,a)=>{const found=(await c.query('SELECT '+meta+' FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3',[a.school,key.academicYear,key.semester])).rows[0]||{...key,from:null,to:null,revision:0};if(requireDates)checkDates(found,found.from,found.to);return found;});},
  save(s,input){return tx(s,async(c,a)=>{
   if(a.role!=='manager')fail(403,'Manager only');
   if(input?.expectedAccount!==a.id||input.reviewed!==true||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)fail(400,'أكد أن هذه تواريخ الفصل الدراسي المعتمدة للمدرسة.');
   if(Object.keys(input).some(k=>!['expectedAccount','reviewed','expectedRevision','academicYear','semester','from','to'].includes(k)))fail(400,'Invalid term configuration');
   const key=selection(input.academicYear,input.semester),from=input.from,to=input.to;
   if(!day(from)||!day(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail(400,'حدد نطاق الفصل الدراسي الصحيح');
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['academic-terms:'+a.school]);
   const args=[a.school,key.academicYear,key.semester],old=(await c.query('SELECT '+meta+' FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3 FOR UPDATE',args)).rows[0];
   if((old?.revision||0)!==input.expectedRevision)fail(409,'تغيرت تواريخ الفصل؛ حدّث الصفحة وأعد المراجعة.');
   if(old?.from===from&&old?.to===to)return old;
   const sibling=(await c.query('SELECT '+meta+' FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3 FOR SHARE',[a.school,key.academicYear,key.semester===1?2:1])).rows[0];
   if(key.semester===2&&!sibling)fail(409,'اعتمد الفصل الدراسي الأول للعام ذاته أولًا.');
   if(sibling){const first=key.semester===1?{from,to}:sibling,second=key.semester===2?{from,to}:sibling;
    const start=Number(first.from.slice(0,4));
    if(first.to>=second.from||Number(second.to.slice(0,4))>start+1)fail(409,'يجب أن يبدأ الفصل الثاني بعد نهاية الأول وداخل العام الدراسي نفسه.');
   }
   if((await c.query('SELECT 1 FROM hani_academic_terms WHERE school=$1 AND NOT(academic_year=$2 AND semester=$3) AND from_day<=$5 AND to_day>=$4 LIMIT 1',[...args,from,to])).rowCount)fail(409,'يتداخل هذا النطاق مع فصل دراسي آخر بالمدرسة.');
   // Once a reviewed term exists, never move an existing dated record in or
   // out merely by editing its boundary. Initial configuration is explicit
   // manager review; cross-boundary rows remain unclassified for review.
   if(old){
    const p=[a.school,old.from,old.to,from,to];
    const staff=await c.query("SELECT 1 FROM hani_staff_ledger WHERE school=$1 AND ((from_day>=$2 AND to_day<=$3) IS DISTINCT FROM (from_day>=$4 AND to_day<=$5)) LIMIT 1",p);
    const students=await c.query("SELECT 1 FROM hani_student_days WHERE school=$1 AND ((day BETWEEN $2 AND $3) IS DISTINCT FROM (day BETWEEN $4 AND $5)) LIMIT 1",p);
    const sign=await c.query(`SELECT 1 FROM hani_sign_records r CROSS JOIN LATERAL (SELECT COALESCE(state->'accountability'->>'from',state->'waitingDuty'->>'date',state->'paperAttendance'->>'date',state->'appreciation'->>'date') AS first,COALESCE(state->'accountability'->>'to',state->'waitingDuty'->>'date',state->'paperAttendance'->>'date',state->'appreciation'->>'date') AS last) v WHERE r.school=$1 AND v.first ~ '^\\d{4}-\\d{2}-\\d{2}$' AND v.last ~ '^\\d{4}-\\d{2}-\\d{2}$' AND ((v.first>=$2 AND v.last<=$3) IS DISTINCT FROM (v.first>=$4 AND v.last<=$5)) LIMIT 1`,p);
    const clean=await c.query(`SELECT 1 FROM hani_sign_records r CROSS JOIN LATERAL (VALUES(state->'cleanDocument'->>'date'),(state->'cleanDocument'->'fields'->>'from'),(state->'cleanDocument'->'fields'->>'to'),(state->'cleanDocument'->'fields'->>'next'),(state->'cleanDocument'->'fields'->>'examStart')) v(d) WHERE r.school=$1 AND state->'academicScope'->>'academicYear'=$2 AND state->'academicScope'->>'semester'=$3 AND v.d ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND NOT(v.d BETWEEN $4 AND $5) LIMIT 1`,[a.school,key.academicYear,String(key.semester),from,to]);
    const noticesReady=(await c.query("SELECT to_regclass('public.hani_school_notices') IS NOT NULL AND to_regclass('public.hani_academic_object_scope') IS NOT NULL AS ready")).rows[0]?.ready;
    const notices=noticesReady?await c.query("SELECT 1 FROM hani_school_notices n WHERE n.school=$1 AND NOT EXISTS(SELECT 1 FROM hani_academic_object_scope s WHERE s.school=n.school AND s.object_kind='notice' AND s.object_id=n.id) AND ((n.visible_from>=$2 AND n.visible_through<=$3) IS DISTINCT FROM (n.visible_from>=$4 AND n.visible_through<=$5)) LIMIT 1",p):{rowCount:0};
    const taggedNotices=noticesReady?await c.query("SELECT 1 FROM hani_school_notices n JOIN hani_academic_object_scope s ON s.school=n.school AND s.object_kind='notice' AND s.object_id=n.id WHERE n.school=$1 AND s.academic_year=$6 AND s.semester=$7 AND n.visible_from >= $2 AND n.visible_through <= $3 AND NOT(n.visible_from >= $4 AND n.visible_through <= $5) LIMIT 1",[...p,key.academicYear,key.semester]):{rowCount:0};
    if(staff.rowCount||students.rowCount||sign.rowCount||clean.rowCount||notices.rowCount||taggedNotices.rowCount)fail(409,'تعديل الحدود سينقل سجلات موجودة بين الفصول؛ لا يمكن نقله تلقائيًا. راجع السجلات أولًا.');
   }
   const q=await c.query('INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES($1,$2,$3,$4,$5,1,$6) ON CONFLICT(school,academic_year,semester) DO UPDATE SET from_day=EXCLUDED.from_day,to_day=EXCLUDED.to_day,revision=hani_academic_terms.revision+1,reviewed_by=EXCLUDED.reviewed_by,reviewed_at=now() RETURNING '+meta,[...args,from,to,a.id]);await require('./school-calendar.cjs').reconcileDeferrals(c,a,'reviewed-term-change');return q.rows[0];
  });}
 };
}
function sameTerm(a,b){return !!a&&!!b&&a.academicYear===b.academicYear&&Number(a.semester)===Number(b.semester);}
const nativeId=/^v5-(?:meeting|native)-[a-f0-9]{64}$/;
async function nativeTerms(c,a,records){
 const ids=[...new Set(records.filter(r=>nativeId.test(r.id)&&!r.academicScope).map(r=>r.id))],out=new Map();if(!ids.length)return out;
 const available=(await c.query("SELECT to_regclass('public.hani_legacy_stage') IS NOT NULL AND to_regclass('public.hani_document_numbers') IS NOT NULL AS ready")).rows[0]?.ready;if(!available)return out;
 const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload;if(!stage)return out;
 let academicYear;try{academicYear=year(stage.year);}catch{return out;}
 const rows=(await c.query('SELECT reference,creator,number::text AS number FROM hani_document_numbers WHERE school=$1 AND reference=ANY($2::text[])',[a.school,ids])).rows,numberById=new Map(rows.map(x=>[x.reference,x]));
 const {rawScopeMatches}=require('./raw-semantic-scope.cjs');
 for(const r of records){if(!ids.includes(r.id))continue;const n=numberById.get(r.id);if(!n||!r.transactionNumber||String(r.transactionNumber)!==n.number)continue;try{const match=rawScopeMatches(stage,n.creator,r.id,['meetings','letters','duties'],n.number);if(match)out.set(r.id,{academicYear,semester:match.semester});}catch(e){if(e.status!==409)throw e;out.set(r.id,null);}}
 return out;
}
function recordDate(r){if(r.waitingReissue?.schema===1)return {from:r.waitingReissue.waiting.date,to:r.waitingReissue.waiting.date};if(r.formalCancellation?.schema===1)return {from:r.formalCancellation.from,to:r.formalCancellation.to};if(r.accountability?.schema===1)return {from:r.accountability.from,to:r.accountability.to};for(const key of ['waitingDuty','paperAttendance','appreciation'])if(r[key]?.schema===1&&day(r[key].date))return {from:r[key].date,to:r[key].date};if(/^v5-editorial-[a-f0-9]{64}$/.test(r.id)&&typeof r.body==='string'){const d=r.body.split('\n')[3]?.match(/^تاريخ المتابعة: (\d{4}-\d{2}-\d{2})$/)?.[1];if(day(d))return {from:d,to:d};}return null;}
async function filterRecords(c,a,scope,records){
 if(!scope)return records;
 const semantic=await nativeTerms(c,a,records),unclassified=scope.unclassified===true;
 if(unclassified&&a.role!=='manager')fail(403,'Manager only');
 const reviewed=unclassified?(await c.query('SELECT '+meta+' FROM hani_academic_terms WHERE school=$1',[a.school])).rows:[];
 return records.filter(r=>{
  if(r.academicScope){try{const s=selection(r.academicScope.academicYear,r.academicScope.semester);return unclassified?false:sameTerm(s,scope);}catch{return unclassified;}}
  if(nativeId.test(r.id))return unclassified?!semantic.get(r.id):sameTerm(semantic.get(r.id),scope);
  const d=recordDate(r);return unclassified?!d||!reviewed.some(t=>contained(t,d.from,d.to)):!!d&&contained(scope,d.from,d.to);
 });
}
async function tagNewRecord(c,a,r,scope){
 if(!scope)return;await lockCurrent(c,a,scope,scope.from,scope.to);const chosen=selection(scope.academicYear,scope.semester);
 // The active native semantic source, when identifiable, cannot be tagged
 // with another term by a stale mounted browser. No existing record changes.
 if(nativeId.test(r.id)){
  const semantic=await nativeTerms(c,a,[r]);if(!semantic.has(r.id)||!sameTerm(semantic.get(r.id),chosen))fail(409,'تعذر مطابقة فصل المستند الأصلي؛ افتحه من فصله الصحيح.');
 }
 r.academicScope=chosen;
}
async function lockCurrent(c,a,scope,from=scope?.from,to=from){
 if(!scope)return;
 checkDates(scope,from,to);
 const row=(await c.query('SELECT '+meta+' FROM hani_academic_terms WHERE school=$1 AND academic_year=$2 AND semester=$3 FOR SHARE',[a.school,scope.academicYear,scope.semester])).rows[0];
 if(!row||row.revision!==scope.revision||row.from!==scope.from||row.to!==scope.to)fail(409,'تغيرت حدود الفصل الدراسي؛ أعد فتح السجل من الفصل الصحيح.');
}
async function objectTag(c,a,kind,id){if(!['notice','portfolio'].includes(kind))fail(400,'Invalid object kind');return (await c.query('SELECT academic_year AS "academicYear",semester FROM hani_academic_object_scope WHERE school=$1 AND object_kind=$2 AND object_id=$3',[a.school,kind,id])).rows[0]||null;}
async function tagObject(c,a,kind,id,scope){if(!scope)return null;const selected=selection(scope.academicYear,scope.semester);const existing=await objectTag(c,a,kind,id);if(existing){if(!sameTerm(existing,selected))fail(409,'هذا السجل مرتبط بفصل دراسي آخر.');return existing;}await lockCurrent(c,a,scope,scope.from,scope.to);await c.query('INSERT INTO hani_academic_object_scope(school,object_kind,object_id,academic_year,semester,created_by) VALUES($1,$2,$3,$4,$5,$6)',[a.school,kind,id,selected.academicYear,selected.semester,a.id]);return selected;}
function unclassifiedStaff(data,terms){const unknown=(from,to=from)=>!terms.some(t=>contained(t,from,to));const roster=data.roster.map(t=>{const allEvents=t.allEvents.filter(e=>unknown(e.from,e.to));return {...t,allEvents,events:allEvents.filter(e=>e.kind==='absence'),from:allEvents.map(e=>e.from).sort()[0]||null,to:allEvents.map(e=>e.to).sort().at(-1)||null};}).filter(t=>t.allEvents.length);const waiting=data.waiting.filter(w=>unknown(w.date));const dates=[...new Set([...waiting.map(w=>w.date),...roster.flatMap(t=>t.events.flatMap(e=>[e.from,e.to]))])].sort().reverse();return {roster,teachers:roster.filter(t=>t.events.length),waiting,names:data.names,dates,unclassified:true};}
module.exports={open,selection,requestScope,checkDates,contained,day,year,sameTerm,filterRecords,tagNewRecord,objectTag,tagObject,unclassifiedStaff,lockCurrent};
