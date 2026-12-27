'use strict';
// Explicit single-school policy: grade is the classroom identity. The legacy
// section column is an internal compatibility key for existing immutable rows.
// Never infer a merge when more than one active or operational class exists.
let configured=null;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const validSchool=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
function configure(school){if(!validSchool(school))fail(400,'Invalid grade-only school');if(configured&&configured!==school)fail(409,'Grade-only school already configured');configured=school;}
function enabled(school){return school===configured&&!!configured;}
function today(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function group(rows){const out=new Map();for(const row of rows){const g=Number(row.grade),s=row.section;if(!Number.isInteger(g)||g<1||g>6||typeof s!=='string'||!s.trim())fail(409,'Invalid stored classroom');if(!out.has(g))out.set(g,new Set());out.get(g).add(s);}return out;}
async function inspect(c,school,date=today()){
 const active=(await c.query("SELECT p.grade,p.section,count(*)::int AS n FROM hani_student_profiles p JOIN hani_sign_accounts a ON a.id=p.student AND a.school=p.school AND a.role='student' AND a.active WHERE p.school=$1 GROUP BY p.grade,p.section ORDER BY p.grade,p.section",[school])).rows;
 const operational=(await c.query("SELECT grade,section FROM (SELECT DISTINCT ON(grade,section,weekday) grade,section,weekday,periods FROM hani_class_timetable WHERE school=$1 AND effective<=$2::date ORDER BY grade,section,weekday,effective DESC) t WHERE jsonb_array_length(periods)>0",[school,date])).rows;
 const roster=group(active),approved=group(operational),grades=new Set([...roster.keys(),...approved.keys()]),canonical={},ambiguous=[],missing=[];let mismatch=0,unresolved=0,pupils=0;
 for(const [g,ss] of roster){if(ss.size!==1)ambiguous.push(g);}
 for(const [g,ss] of approved){if(ss.size!==1&&!ambiguous.includes(g))ambiguous.push(g);}
 for(const g of grades){const a=approved.get(g),r=roster.get(g);if(!ambiguous.includes(g))canonical[g]=a?.size===1?[...a][0]:r?.size===1?[...r][0]:'1';if(!a&&r)missing.push(g);}
 for(const r of active){pupils+=r.n;if(ambiguous.includes(Number(r.grade))||!approved.has(Number(r.grade)))unresolved+=r.n;else if(r.section!==canonical[r.grade])mismatch+=r.n;}
 return {canonical,ambiguous:ambiguous.sort(),missing:missing.sort(),pupils,mismatch,unresolved,grades:grades.size};
}
const safeReport=p=>({activePupils:p.pupils,grades:p.grades,mismatches:p.mismatch,unresolved:p.unresolved,ambiguousGrades:p.ambiguous.length});
async function audit(pool,school,date=today()){if(!validSchool(school))fail(400,'Invalid school');const c=await pool.connect();try{return safeReport(await inspect(c,school,date));}finally{c.release();}}
async function normalize(pool,school,date=today()){if(!validSchool(school))fail(400,'Invalid school');const c=await pool.connect();try{await c.query('BEGIN');
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1),193822)',[school]);await c.query('SELECT pg_advisory_xact_lock(hashtext($1),74019)',[school]);for(let weekday=0;weekday<5;weekday++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[school,weekday]);
 const before=await inspect(c,school,date);if(before.ambiguous.length)fail(409,'لا يمكن توحيد الصفوف: توجد فصول متعددة حقيقية. لم يتغير أي سجل.');
 let updated=0;for(const [grade,section] of Object.entries(before.canonical)){const result=await c.query("UPDATE hani_student_profiles p SET section=$3 FROM hani_sign_accounts a WHERE p.school=$1 AND p.grade=$2 AND p.section<>$3 AND a.school=p.school AND a.id=p.student AND a.role='student' AND a.active",[school,Number(grade),section]);updated+=result.rowCount;}
 const after=await inspect(c,school,date);if(after.ambiguous.length||after.mismatch||updated!==before.mismatch)fail(409,'تعذر مطابقة الصفوف بأمان؛ لم يتغير شيء.');
 await c.query('COMMIT');return {before:safeReport(before),after:safeReport(after),updated};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function sectionFor(c,school,grade){if(!enabled(school))fail(403,'Grade-only school unavailable');const plan=await inspect(c,school);if(plan.ambiguous.length||plan.mismatch)fail(409,'تغير مرجع الصفوف؛ راجع الجدول المعتمد.');return plan.canonical[grade]||'1';}
module.exports={configure,enabled,audit,normalize,sectionFor,inspect};
