'use strict';
// PostgreSQL transaction adapter. Pool must be server-owned; actor from verified session only.
const policy=require('./sequential-policy.cjs');
const {MAX_PDF_BYTES}=require('./pdf-thumbnail.cjs');
const {createHash,randomUUID}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const paper=require('./paper-attendance-contract.cjs'),calendar=require('./reviewed-calendar.cjs');
const paperAliases=Object.freeze(Object.fromEntries(['acceptance-teacher','acceptance-teacher-2','acceptance-teacher-3','acceptance-teacher-4'].map((id,i)=>[id,'معلم تجريبي '+(i+1)])));
const paperPrefix='paper-attendance-';
const certPrefix='appreciation-';
function open(pool,{paperAttendance=false,appreciation=false,paperBoundRoster=false,numbering=false}={}){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 async function actor(c,a){if(!a?.id)fail(401,'Unauthorized');const q=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[a.id]);if(q.rowCount!==1)fail(401,'Unauthorized');const row=q.rows[0];if(row.role==='parent'){const links=await c.query('SELECT student FROM hani_sign_parent_links WHERE parent=$1 AND school=$2 FOR SHARE',[row.id,row.school]);row.children=links.rows.map(x=>x.student);}return row;}
 const assigned=(a,r)=>r.slots.some(s=>s.account===a.id&&s.role===a.role);
 const readable=(a,r)=>a.role==='parent'?!!r.student&&a.children?.includes(r.student)&&assigned(a,r):a.role==='manager'||assigned(a,r)||(a.role==='supervisor'&&(r.readGrants||[]).some(g=>g.account===a.id));
 async function read(c,a,id,lock=false){const q=await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2'+(lock?' FOR UPDATE':''),[id,a.school]);if(!q.rowCount)fail(404,'Not found');const r=q.rows[0].state;if(r.approval&&!policy.verify(r))fail(409,'Approval integrity conflict');if(!readable(a,r))fail(404,'Not found');return r;}
 async function thumbnailSnapshot(c,a,id,version){
  if(!['manager','supervisor'].includes(a.role))fail(403,'Archive access denied');
  const r=await read(c,a,id);
  // Archive entitlement is narrower than being a signer on the document.
  if(a.role==='supervisor'&&!(r.readGrants||[]).some(g=>g.account===a.id))fail(404,'Not found');
  const snapshot=[r,...(r.history||[]).map(h=>h.snapshot)].find(x=>x.version===version);
  if(!snapshot||!policy.verify(snapshot))fail(404,'Archived version not found');
  return snapshot;
 }
 async function audit(c,a,r,action){await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[r.id,a.school,a.id,action,r.version]);}
 async function paperRoster(c,a){
  const q=await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='teacher' AND id=ANY($2::text[]) ORDER BY id",[a.school,Object.keys(paperAliases)]);
  const rows=new Map(q.rows.map(x=>[x.id,{id:x.id,name:paperAliases[x.id]}]));
  if(paperBoundRoster){
   const snapshot=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0];
   const staff=snapshot?.payload?.staff||[];
   const bound=await c.query("SELECT b.source_staff_id,b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts a ON a.id=b.account AND a.school=b.school AND a.active=true AND a.role='teacher' WHERE b.school=$1",[a.school]);
   for(const b of bound.rows){const candidates=staff.filter(x=>String(x.id??'')===b.source_staff_id);if(candidates.length===1){const name=String(candidates[0].name||'').trim();if(name&&name.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(name))rows.set(b.account,{id:b.account,name});}}
  }
  return [...rows.values()];
 }
 function paperManager(a){if(!paperAttendance||a.role!=='manager')fail(403,'سجل الحضور البديل للمدير في البيئة التجريبية فقط');}
 function certManager(a){if(!appreciation||a.role!=='manager'||a.id!=='acceptance-manager')fail(403,'الشهادات التجريبية لحساب المدير التجريبي فقط');}
 async function certRoster(c,a,id=null){
  const q=await c.query("SELECT x.id,x.school,x.role,x.active,p.student AS profile_id FROM hani_sign_accounts x LEFT JOIN hani_student_profiles p ON x.school=p.school AND x.id=p.student WHERE x.school=$1 AND x.active=true AND ($2::text IS NULL OR x.id=$2) AND ((x.role='teacher' AND x.id=ANY($3::text[])) OR (x.role='student' AND (x.id='acceptance-student' OR x.id ~ '^demo-student-[1256]-[123]$') AND p.student IS NOT NULL)) ORDER BY x.role,x.id FOR SHARE OF x",[a.school,id,Object.keys(paperAliases)]);
  return q.rows.map(x=>({...x,displayName:x.role==='teacher'?paperAliases[x.id]:x.id==='acceptance-student'?'طالب تجريبي':'طالب تجريبي '+x.id.slice('demo-student-'.length)}));
 }
 return {
 appreciationDirectory(session){return tx(async c=>{
  const a=await actor(c,session);certManager(a);
  return {recipients:(await certRoster(c,a)).map(({id,role,displayName})=>({id,role,displayName}))};
 });},
 createAppreciation(session,input){return tx(async c=>{
  const a=await actor(c,session);certManager(a);
  if(typeof input?.recipient!=='string'||!input.recipient)fail(400,'اختر المستفيد من القائمة التجريبية');
  const [account]=await certRoster(c,a,input.recipient);
  const r=policy.createAppreciation({...a,active:true},certPrefix+randomUUID(),account,input);
  if(numbering){r.transactionNumber=await require('./document-numbers.cjs').assign(c,a,r.id);if(/^v5-meeting-[a-f0-9]{64}$/.test(r.id))r.body=r.body.replace(/^رقم الاجتماع: [^\n]*$/m,'رقم الاجتماع: '+r.transactionNumber)}await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[r.id,r.school,r.version,JSON.stringify(r)]);
  await audit(c,a,r,'create-appreciation');return r;
 });},
 paperDirectory(session){return tx(async c=>{
  const a=await actor(c,session);paperManager(a);
  return {teachers:await paperRoster(c,a)};
 });},
 createPaperAttendance(session,input){return tx(async c=>{
  const a=await actor(c,session);paperManager(a);
  const selected=(await paperRoster(c,a)).find(x=>x.id===input?.teacher);if(!selected)fail(400,'اختر معلمًا مرتبطًا بحساب نشط');
  const detail=paper.seed({teacher:selected.id,date:input.date,displayName:selected.name});
  await calendar.lock(c,a.school);
  const teacher=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND active=true AND role='teacher' FOR SHARE",[detail.teacher,a.school]);if(!teacher.rowCount)fail(404,'المعلم غير متاح');
  const id=paperPrefix+sha(JSON.stringify([a.school,detail.teacher,detail.date]));
  const prior=await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2',[id,a.school]);
  if(prior.rowCount){const r=prior.rows[0].state;if(r.paperAttendance?.teacher!==detail.teacher||r.paperAttendance?.date!==detail.date||r.approval&&!policy.verify(r))fail(409,'مرجع سجل غير مطابق');return r;}
  calendar.assertStaffRange(await calendar.closures(c,a.school,detail.date,detail.date),detail.date,detail.date);
  const r=policy.createPaperAttendance(a,id,detail);
  if(numbering)r.transactionNumber=await require('./document-numbers.cjs').assign(c,a,r.id);await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[r.id,r.school,r.version,JSON.stringify(r)]);
  await audit(c,a,r,'create-paper-attendance');return r;
 });},
 create(session,id,body,slots,source=null,student=null){return tx(async c=>{const a=await actor(c,session);if(typeof id==='string'&&(id.startsWith(paperPrefix)||id.startsWith(certPrefix)))fail(400,'Reserved document reference');const r=policy.create(a,id,body,slots,source,student);if(student){const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='student' AND active=true FOR SHARE",[student,a.school]);if(q.rowCount!==1)fail(400,'Invalid student');}for(const slot of r.slots.filter(s=>s.role==='parent')){const q=await c.query('SELECT student FROM hani_sign_parent_links WHERE parent=$1 AND student=$2 AND school=$3 FOR SHARE',[slot.account,student,a.school]);if(q.rowCount!==1)fail(400,'Parent relationship required');}if(source)await require('./sequential-pdf.cjs').validateSource(r.source);for(const s of r.slots){const q=await c.query('SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role=$3 AND active=true FOR SHARE',[s.account,a.school,s.role]);if(q.rowCount!==1)fail(400,'Invalid signer account');}if(numbering)r.transactionNumber=await require('./document-numbers.cjs').assign(c,a,r.id);await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[r.id,r.school,r.version,JSON.stringify(r)]);await audit(c,a,r,'create');return r;});},
 archiveIndex(session){return tx(async c=>{const a=await actor(c,session);if(!['manager','supervisor'].includes(a.role))fail(403,'Archive access denied');const q=await c.query('SELECT p.record,p.version,p.byte_digest,p.created_at,octet_length(p.pdf) AS bytes,r.state FROM hani_sign_pdf_archive p JOIN hani_sign_records r ON r.id=p.record WHERE r.school=$1 ORDER BY p.record,p.version',[a.school]);return q.rows.filter(x=>a.role==='manager'||readable(a,x.state)).map(({state,...x})=>({...x,category:state.appreciation?.schema===1?'appreciation':state.paperAttendance?.schema===1?'paper-attendance':state.accountability?.schema===1?'accountability':'document',filename:x.record+'-v'+x.version+'.pdf'}));});},
 thumbnailPdf(session,id,version){return tx(async c=>{
  const a=await actor(c,session), snapshot=await thumbnailSnapshot(c,a,id,version);
  const q=await c.query('SELECT approval_digest,byte_digest,CASE WHEN octet_length(pdf) <= $3 THEN pdf END AS pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,snapshot.version,MAX_PDF_BYTES]);
  if(!q.rowCount)fail(404,'Archived version not found');
  const row=q.rows[0];
  if(row.approval_digest!==snapshot.approval.digest)fail(409,'Archive integrity conflict');
  if(row.pdf===null)fail(413,'Archived PDF is too large');
  if(row.byte_digest!==sha(row.pdf))fail(409,'Archive integrity conflict');
  return row.pdf;
 });},
 async assertThumbnailAccess(session,id,version){await tx(async c=>{
  const a=await actor(c,session);await thumbnailSnapshot(c,a,id,version);
 });},
 pdf(session,id,version){return tx(async c=>{const a=await actor(c,session),r=await read(c,a,id);const snapshot=version===undefined?r:[r,...(r.history||[]).map(h=>h.snapshot)].find(x=>x.version===version);if(!snapshot||!policy.verify(snapshot))fail(409,'Approved snapshot required');const q=await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,snapshot.version]);if(!q.rowCount)fail(409,'Archived PDF missing');const row=q.rows[0];if(row.approval_digest!==snapshot.approval.digest||row.byte_digest!==sha(row.pdf))fail(409,'Archive integrity conflict');return row.pdf;});},
 read(session,id){return tx(async c=>{const a=await actor(c,session);return read(c,a,id);});},
 parentDirectory(session){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');const accounts=(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher','supervisor','parent','student') ORDER BY id",[a.school])).rows;const links=(await c.query("SELECT l.parent,l.student FROM hani_sign_parent_links l JOIN hani_sign_accounts p ON p.id=l.parent JOIN hani_sign_accounts s ON s.id=l.student WHERE l.school=$1 AND p.active=true AND s.active=true AND p.school=$1 AND s.school=$1 AND p.role='parent' AND s.role='student' ORDER BY l.parent,l.student",[a.school])).rows;return {accounts,links};});},
 linkParent(session,parent,student,enabled){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');if(typeof enabled!=='boolean')fail(400,'Invalid link');const q=await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND ((id=$2 AND role='parent') OR (id=$3 AND role='student')) FOR SHARE",[a.school,parent,student]);if(q.rowCount!==2)fail(400,'Invalid parent or student');if(enabled)await c.query('INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES($1,$2,$3,$4) ON CONFLICT(parent,student) DO NOTHING',[parent,student,a.school,a.id]);else await c.query('DELETE FROM hani_sign_parent_links WHERE parent=$1 AND student=$2 AND school=$3',[parent,student,a.school]);return {ok:true};});},
 acknowledge(session,id,version){return tx(async c=>{const a=await actor(c,session),r=await read(c,a,id,true);if(r.version!==version)fail(409,'Revision conflict');await c.query('INSERT INTO hani_sign_receipts(record,actor,version) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,a.id,version]);return {ok:true};});},
 receipts(session,id){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');await read(c,a,id);return (await c.query('SELECT actor,version,viewed_at FROM hani_sign_receipts WHERE record=$1 ORDER BY viewed_at',[id])).rows;});},
 grant(session,id,account,enabled){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');if(typeof account!=='string'||!account||typeof enabled!=='boolean')fail(400,'Invalid grant');const r=await read(c,a,id,true);if(r.paperAttendance)fail(403,'الحضور البديل للمدير والمعلم المعني فقط');const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='supervisor' AND active=true FOR SHARE",[account,a.school]);if(q.rowCount!==1)fail(400,'Invalid supervisor');const grants=(r.readGrants||[]).filter(g=>g.account!==account);if(enabled)grants.push({account,by:a.id,at:new Date().toISOString()});r.readGrants=grants;await c.query('UPDATE hani_sign_records SET state=$1::jsonb WHERE id=$2 AND school=$3',[JSON.stringify(r),id,a.school]);await audit(c,a,r,enabled?'grant-read':'revoke-read');return {ok:true};});},
 list(session){return tx(async c=>{const a=await actor(c,session);const q=await c.query('SELECT state FROM hani_sign_records WHERE school=$1 ORDER BY id',[a.school]);return q.rows.map(x=>x.state).filter(r=>readable(a,r)).map(r=>({id:r.id,version:r.version,approved:!!r.approval,next:!r.approval&&[r.slots.find(s=>!s.ink)?.account,r.slots.find(s=>!s.ink)?.delegation?.account].includes(a.id),canApprove:!r.approval&&a.role==='manager'&&r.slots.every(s=>s.ink)&&(!r.paperAttendance||policy.paperApprover(a,r,true))}));});},
 change(session,id,expected,action,input={}){return tx(async c=>{const a=await actor(c,session);if(paperAttendance&&(id.startsWith(paperPrefix)||id.startsWith(certPrefix))&&action==='approve')await calendar.lock(c,a.school);const r=await read(c,a,id,true);if(a.role!=='manager'&&!assigned(a,r))fail(403,'Read only');if(r.paperAttendance&&!paperAttendance)fail(403,'Paper attendance is unavailable');if(r.paperAttendance&&action==='approve'){if(a.role!=='manager')fail(403,'Manager only');const d=r.paperAttendance.date;calendar.assertStaffRange(await calendar.closures(c,a.school,d,d),d,d);}let n;switch(action){case 'delegate':{if(input.account!==null){const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='manager' AND active=true FOR SHARE",[input.account,a.school]);if(q.rowCount!==1)fail(400,'Invalid delegate');}n=policy.delegate(a,r,expected,input.slot,input.account,input.reason);break;}case 'sign':n=policy.sign(a,r,expected,input.slot,input.ink,input.method,input.size,input.reply,input.attendanceTime);break;case 'approve':n=policy.approve(a,r,expected,input.decision);break;case 'reopen':n=policy.reopen(a,r,expected,input.reason);break;case 'edit':n=policy.edit(a,r,expected,input.body);break;default:fail(400,'Unknown action');}if(n.version===r.version)return n;const q=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[n.version,JSON.stringify(n),id,a.school,r.version]);if(q.rowCount!==1)fail(409,'Revision conflict');if(action==='approve'){const bytes=await require('./sequential-pdf.cjs').exportApproved(n);await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,n.version,n.approval.digest,sha(bytes),bytes]);}await audit(c,a,n,action);return n;});}
 };
}
module.exports={open};
