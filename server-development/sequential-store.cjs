'use strict';
// PostgreSQL transaction adapter. Pool must be server-owned; actor from verified session only.
const policy=require('./sequential-policy.cjs');
const {createHash,randomUUID}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const paper=require('./paper-attendance-contract.cjs'),calendar=require('./reviewed-calendar.cjs'),oversight=require('./supervisor-record-access.cjs');
const paperAliases=Object.freeze(Object.fromEntries(['acceptance-teacher','acceptance-teacher-2','acceptance-teacher-3','acceptance-teacher-4'].map((id,i)=>[id,'معلم تجريبي '+(i+1)])));
const paperPrefix='paper-attendance-';
const certPrefix='appreciation-';
function previewKey(r){if(r.paperAttendance?.schema===1)return 'paper-attendance';if(r.accountability?.schema===1)return 'accountability';if(r.appreciation?.schema===1)return 'appreciation';if(r.id.startsWith('waiting-'))return 'waiting';if(/^v5-editorial-[a-f0-9]{64}$/.test(r.id))return 'writing';if(/^v5-meeting-[a-f0-9]{64}$/.test(r.id)){const m=require('./v5-meeting-identity.cjs').parse(r.body);return m?'catalog:'+m.id:null;}const tid=r.source?.templateId;if(typeof tid==='string'&&/^t(?:0[1-9]|[12][0-9]|3[0-8])$/.test(tid))return 'catalog:'+Number(tid.slice(1));const p=require('./sequential-pdf.cjs');if(p.nativeAssignment(r))return 'newAssignment';if(p.nativeTableLetter(r))return 'newLetter';return null;}
function open(pool,{paperAttendance=false,appreciation=false,paperBoundRoster=false,numbering=false,offlineReplay=false}={}){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 async function actor(c,a){if(!a?.id)fail(401,'Unauthorized');const q=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[a.id]);if(q.rowCount!==1)fail(401,'Unauthorized');const row=q.rows[0];if(row.role==='parent'){const links=await c.query('SELECT student FROM hani_sign_parent_links WHERE parent=$1 AND school=$2 FOR SHARE',[row.id,row.school]);row.children=links.rows.map(x=>x.student);}return row;}
 const assigned=(a,r)=>r.slots.some(s=>s.account===a.id&&s.role===a.role);
 const readable=(a,r)=>a.role==='parent'?!!r.student&&a.children?.includes(r.student)&&assigned(a,r):a.role==='supervisor'?oversight.canRead(a,r):a.role==='manager'||assigned(a,r);
 async function read(c,a,id,lock=false){const q=await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2'+(lock?' FOR UPDATE':''),[id,a.school]);if(!q.rowCount)fail(404,'Not found');const r=q.rows[0].state;if(r.approval&&!policy.verify(r))fail(409,'Approval integrity conflict');if(!readable(a,r))fail(404,'Not found');return r;}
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
 // Offline replay deliberately supports only plain signature-required requests
 // and the teacher's own reply/signature on eligible source-free records.
 // Reuse the existing receipt table with a distinct domain in the hash.
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const requestPrefix='offline-request-';
 function offlineGate(a){if(!offlineReplay||!paperBoundRoster||!['teacher','manager'].includes(a.role))fail(403,'Offline signing unavailable');}
 async function offlineReady(c,a){offlineGate(a);if(!(await c.query("SELECT to_regclass('public.hani_student_period_replay') IS NOT NULL AND to_regclass('public.hani_staff_account_bindings') IS NOT NULL AND to_regclass('public.hani_legacy_stage') IS NOT NULL AS ready")).rows[0]?.ready)fail(503,'Offline signing unavailable');}
 function replayKey(a,m){
  offlineGate(a);
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).sort().join(',')!=='actor,key,role,school'||typeof m.key!=='string'||!uuid.test(m.key)||m.actor!==a.id||m.school!==a.school||m.role!==a.role)fail(403,'Invalid offline replay');
  return m.key.toLowerCase();
 }
 async function applyOffline(c,a,m,action,payload,run){
  if(m===undefined)return run();
  const key=replayKey(a,m);await offlineReady(c,a);
  const requestHash=sha(JSON.stringify(canonical({domain:'hani-signing-offline-v1',action,payload,replay:{...m,key}})));
  const inserted=await c.query('INSERT INTO hani_student_period_replay(school,actor,operation_key,request_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING operation_key',[a.school,a.id,key,requestHash]);
  if(!inserted.rowCount){const q=await c.query('SELECT request_hash FROM hani_student_period_replay WHERE school=$1 AND actor=$2 AND operation_key=$3',[a.school,a.id,key]);if(q.rows[0]?.request_hash!==requestHash)fail(409,'Offline operation conflict');return {operationKey:key,replayed:true};}
  const result=await run();
  return {operationKey:key,replayed:false,id:result.id,version:result.version};
 }
 async function offlineTeachers(c,a){
  // The legacy snapshot supplies the name only, and the server-side binding
  // supplies the immutable account. Ambiguous or retired entries fail closed.
  const staged=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0];
  const staff=Array.isArray(staged?.payload?.staff)?staged.payload.staff:[];
  const bound=await c.query("SELECT b.source_staff_id,b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts x ON x.id=b.account AND x.school=b.school AND x.active AND x.role='teacher' WHERE b.school=$1 ORDER BY b.source_staff_id FOR SHARE OF b,x",[a.school]);
  const out=[];
  for(const b of bound.rows){const matches=staff.filter(x=>String(x?.id??'')===b.source_staff_id);if(matches.length!==1)continue;const displayName=String(matches[0].name??'').trim();if(displayName&&displayName.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(displayName))out.push({account:b.account,displayName});}
  return out;
 }
 const eligibleTeacherRecord=(a,r)=>{
  if(!r||r.approval||r.cancelled||r.source||r.student||r.paperAttendance||r.appreciation||typeof r.body!=='string'||!r.body.trim()||r.body.length>6000)return null;
  if(r.accountability?.schema!==1&&!(typeof r.id==='string'&&r.id.startsWith(requestPrefix)&&uuid.test(r.id.slice(requestPrefix.length))&&r.slots.length===1&&r.slots[0]?.id==='teacher'&&r.slots[0]?.role==='teacher'))return null;
  const slot=r.slots.find(s=>!s.ink);
  if(!slot||slot.account!==a.id||slot.role!=='teacher'||slot.delegation)return null;
  if(r.accountability?.schema===1&&r.accountability.teacher!==a.id)return null;
  return slot;
 };
 function offlineRecordView(r,slot){
  const a=r.accountability;
  return {id:r.id,version:r.version,body:r.body,slot:slot.id,accountability:a?.schema===1?{from:a.from,to:a.to,...(a.teacherName?{teacherName:a.teacherName}:{}),...(a.managerName?{managerName:a.managerName}:{})}:null,...(r.transactionNumber?{transactionNumber:r.transactionNumber}:{})};
 }
 return {
 offlineRecords(session){return tx(async c=>{const a=await actor(c,session);await offlineReady(c,a);const teachers=await offlineTeachers(c,a);if(a.role==='manager')return {offlineReplay:true,role:a.role,teachers,records:[]};if(!teachers.some(t=>t.account===a.id))return {offlineReplay:true,role:a.role,teachers:[],records:[]};const q=await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND state->'approval'='null'::jsonb AND NOT (state ? 'cancelled') AND EXISTS(SELECT 1 FROM jsonb_array_elements(state->'slots') s WHERE s->>'account'=$2 AND s->>'role'='teacher') ORDER BY id LIMIT 500",[a.school,a.id]);return {offlineReplay:true,role:a.role,teachers:[],records:q.rows.flatMap(({state:r})=>{const slot=eligibleTeacherRecord(a,r);return slot?[offlineRecordView(r,slot)]:[]}).slice(0,100)};});},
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
  const detail=paper.seed({teacher:selected.id,date:input.date,displayName:selected.name,recipient:input.recipient,notes:input.notes});
  await calendar.lock(c,a.school);
  const teacher=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND active=true AND role='teacher' FOR SHARE",[detail.teacher,a.school]);if(!teacher.rowCount)fail(404,'المعلم غير متاح');
  const id=paperPrefix+sha(JSON.stringify([a.school,detail.teacher,detail.date]));
  const prior=await c.query('SELECT state FROM hani_sign_records WHERE id=$1 AND school=$2',[id,a.school]);
  if(prior.rowCount){const r=prior.rows[0].state;if(r.paperAttendance?.teacher!==detail.teacher||r.paperAttendance?.date!==detail.date||r.approval&&!policy.verify(r))fail(409,'مرجع سجل غير مطابق');if((detail.recipient&&detail.recipient!==r.paperAttendance.recipient)||(detail.notes&&detail.notes!==r.paperAttendance.notes))fail(409,'يوجد سجل سابق للمعلم في هذا اليوم ببيانات مختلفة؛ لم يتم تغييره');return r;}
  calendar.assertStaffRange(await calendar.closures(c,a.school,detail.date,detail.date),detail.date,detail.date);
  const r=policy.createPaperAttendance(a,id,detail);
  if(numbering)r.transactionNumber=await require('./document-numbers.cjs').assign(c,a,r.id);await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[r.id,r.school,r.version,JSON.stringify(r)]);
  await audit(c,a,r,'create-paper-attendance');return r;
 });},
 create(session,id,body,slots,source=null,student=null,replay){return tx(async c=>{const a=await actor(c,session);if(replay===undefined&&typeof id==='string'&&id.startsWith(requestPrefix))fail(400,'Reserved offline document reference');if(replay!==undefined){const key=replayKey(a,replay);if(a.role!=='manager'||id!==requestPrefix+key||source!==null||student!==null||typeof body!=='string'||!body.trim()||body.length>4000||!Array.isArray(slots)||slots.length!==1||Object.keys(slots[0]||{}).sort().join(',')!=='account,id,role'||slots[0].id!=='teacher'||slots[0].role!=='teacher')fail(400,'Only a plain teacher signature request can be queued');}return applyOffline(c,a,replay,'create',{id,body,slots,source,student},async()=>{if(replay!==undefined&&!(await offlineTeachers(c,a)).some(t=>t.account===slots[0].account))fail(403,'Teacher account is no longer linked');if(typeof id==='string'&&(id.startsWith(paperPrefix)||id.startsWith(certPrefix)))fail(400,'Reserved document reference');const r=policy.create(a,id,body,slots,source,student);if(numbering)await require('./native-record-cancellation.cjs').lock(c,a,r.id);if(student){const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='student' AND active=true FOR SHARE",[student,a.school]);if(q.rowCount!==1)fail(400,'Invalid student');}for(const slot of r.slots.filter(s=>s.role==='parent')){const q=await c.query('SELECT student FROM hani_sign_parent_links WHERE parent=$1 AND student=$2 AND school=$3 FOR SHARE',[slot.account,student,a.school]);if(q.rowCount!==1)fail(400,'Parent relationship required');}if(source)await require('./sequential-pdf.cjs').validateSource(r.source);for(const s of r.slots){const q=await c.query('SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role=$3 AND active=true FOR SHARE',[s.account,a.school,s.role]);if(q.rowCount!==1)fail(400,'Invalid signer account');}if(numbering){await require('./native-letter-table.cjs').verifyRecord(c,a,r);r.transactionNumber=await require('./document-numbers.cjs').assign(c,a,r.id);}await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,$3,$4::jsonb)',[r.id,r.school,r.version,JSON.stringify(r)]);await audit(c,a,r,'create');return r;});});},
 offlineArchiveIndex(session){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Archive access denied');const q=await c.query("SELECT p.record,p.version,p.byte_digest,p.created_at,octet_length(p.pdf) AS bytes,r.state FROM hani_sign_pdf_archive p JOIN hani_sign_records r ON r.id=p.record WHERE r.school=$1 AND octet_length(p.pdf) BETWEEN 1 AND 1500000 ORDER BY p.created_at DESC,p.record,p.version DESC LIMIT 8",[a.school]);return q.rows.map(({state,...x})=>({...x,title:String(state?.body||'مستند معتمد').split('\n')[0].slice(0,160),category:state.appreciation?.schema===1?'appreciation':state.paperAttendance?.schema===1?'paper-attendance':state.accountability?.schema===1?'accountability':'document'}));});},
 archiveIndex(session){return tx(async c=>{const a=await actor(c,session);if(!['manager','supervisor'].includes(a.role))fail(403,'Archive access denied');const q=await c.query('SELECT p.record,p.version,p.byte_digest,p.created_at,octet_length(p.pdf) AS bytes,r.state FROM hani_sign_pdf_archive p JOIN hani_sign_records r ON r.id=p.record WHERE r.school=$1 ORDER BY p.record,p.version',[a.school]);return q.rows.filter(x=>a.role==='manager'||readable(a,x.state)).map(({state,...x})=>({...x,category:state.appreciation?.schema===1?'appreciation':state.paperAttendance?.schema===1?'paper-attendance':state.accountability?.schema===1?'accountability':'document',filename:x.record+'-v'+x.version+'.pdf'}));});},
 pdf(session,id,version){return tx(async c=>{const a=await actor(c,session),r=await read(c,a,id);const snapshot=version===undefined?r:[r,...(r.history||[]).map(h=>h.snapshot)].find(x=>x.version===version);if(!snapshot||!policy.verify(snapshot))fail(409,'Approved snapshot required');const q=await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[id,snapshot.version]);if(!q.rowCount)fail(409,'Archived PDF missing');const row=q.rows[0];if(row.approval_digest!==snapshot.approval.digest||row.byte_digest!==sha(row.pdf))fail(409,'Archive integrity conflict');return row.pdf;});},
 read(session,id){return tx(async c=>{const a=await actor(c,session);return read(c,a,id);});},
 parentDirectory(session){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');const accounts=(await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND role IN ('manager','teacher','supervisor','parent','student') ORDER BY id",[a.school])).rows;const links=(await c.query("SELECT l.parent,l.student FROM hani_sign_parent_links l JOIN hani_sign_accounts p ON p.id=l.parent JOIN hani_sign_accounts s ON s.id=l.student WHERE l.school=$1 AND p.active=true AND s.active=true AND p.school=$1 AND s.school=$1 AND p.role='parent' AND s.role='student' ORDER BY l.parent,l.student",[a.school])).rows;return {accounts,links};});},
 linkParent(session,parent,student,enabled){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');if(typeof enabled!=='boolean')fail(400,'Invalid link');const q=await c.query("SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active=true AND ((id=$2 AND role='parent') OR (id=$3 AND role='student')) FOR SHARE",[a.school,parent,student]);if(q.rowCount!==2)fail(400,'Invalid parent or student');if(enabled)await c.query('INSERT INTO hani_sign_parent_links(parent,student,school,approved_by) VALUES($1,$2,$3,$4) ON CONFLICT(parent,student) DO NOTHING',[parent,student,a.school,a.id]);else await c.query('DELETE FROM hani_sign_parent_links WHERE parent=$1 AND student=$2 AND school=$3',[parent,student,a.school]);return {ok:true};});},
 acknowledge(session,id,version){return tx(async c=>{const a=await actor(c,session),r=await read(c,a,id,true);if(r.version!==version)fail(409,'Revision conflict');await c.query('INSERT INTO hani_sign_receipts(record,actor,version) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,a.id,version]);return {ok:true};});},
 receipts(session,id){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');await read(c,a,id);return (await c.query('SELECT actor,version,viewed_at FROM hani_sign_receipts WHERE record=$1 ORDER BY viewed_at',[id])).rows;});},
 grant(session,id,account,enabled){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');if(typeof account!=='string'||!account||typeof enabled!=='boolean')fail(400,'Invalid grant');const r=await read(c,a,id,true);if(r.paperAttendance)fail(403,'الحضور البديل للمدير والمعلم المعني فقط');const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='supervisor' AND active=true FOR SHARE",[account,a.school]);if(q.rowCount!==1)fail(400,'Invalid supervisor');if(!enabled&&r.slots.some(s=>s.role==='supervisor'&&s.account===account&&!s.ink))fail(409,'Resolve an outstanding supervisor signature before revoking');const updated=oversight.setGrant(r,account,enabled,a.id,new Date().toISOString());await c.query('UPDATE hani_sign_records SET state=$1::jsonb WHERE id=$2 AND school=$3',[JSON.stringify(updated),id,a.school]);await audit(c,a,r,enabled?'grant-read':'revoke-read');return {ok:true};});},
 supervisorVisibility(session,id,mode){return tx(async c=>{const a=await actor(c,session);if(a.role!=='manager')fail(403,'Manager only');const r=await read(c,a,id,true);if(r.paperAttendance)fail(403,'Paper attendance restricted');const n=oversight.setMode(r,mode);await c.query('UPDATE hani_sign_records SET state=$1::jsonb WHERE id=$2 AND school=$3',[JSON.stringify(n),id,a.school]);await audit(c,a,r,'supervisor-visibility-'+mode);return {ok:true};});},
 list(session){return tx(async c=>{const a=await actor(c,session);const q=await c.query('SELECT state FROM hani_sign_records WHERE school=$1 ORDER BY id',[a.school]);return q.rows.map(x=>x.state).filter(r=>readable(a,r)).map(r=>({id:r.id,...(previewKey(r)?{previewKey:previewKey(r)}:{}),...(r.paperAttendance?.schema===1?{title:'تعطل حضوري — '+r.paperAttendance.displayName+' — '+r.paperAttendance.date,date:r.paperAttendance.date}:r.accountability?.schema===1?{title:'مساءلة غياب — '+r.accountability.teacherName+' — '+r.accountability.from,date:r.accountability.from}:r.id.startsWith('waiting-')?{title:r.body.split('\n').slice(1,4).join(' · '),date:r.body.match(/التاريخ: (\d{4}-\d{2}-\d{2})/)?.[1]}:a.role==='supervisor'?{title:oversight.title(r)}:{}),version:r.version,approved:!!r.approval,...(r.cancelled?{cancelled:true}:{}),next:!r.cancelled&&!r.approval&&[r.slots.find(s=>!s.ink)?.account,r.slots.find(s=>!s.ink)?.delegation?.account].includes(a.id),canApprove:!r.cancelled&&!r.approval&&a.role==='manager'&&r.slots.every(s=>s.ink)}));});},
 change(session,id,expected,action,input={}){return tx(async c=>{const a=await actor(c,session);const replay=input.replay;if(replay!==undefined){replayKey(a,replay);if(a.role!=='teacher'||action!=='sign'||input.method!=='remote'||!Number.isSafeInteger(expected)||expected<1||Object.keys(input).some(k=>!['version','slot','ink','method','size','reply','replyAttachments','replay'].includes(k)))fail(403,'Only the teacher personal remote signature can be queued');}const {replay:ignored,...payload}=input;return applyOffline(c,a,replay,'sign',{id,expected,action,input:payload},async()=>{if(paperAttendance&&(id.startsWith(paperPrefix)||id.startsWith(certPrefix))&&action==='approve')await calendar.lock(c,a.school);if(numbering)await require('./native-record-cancellation.cjs').lock(c,a,id);const r=await read(c,a,id,true);if(a.role!=='manager'&&!assigned(a,r))fail(403,'Read only');if(replay!==undefined){const slot=eligibleTeacherRecord(a,r);if(!slot||slot.id!==input.slot||!(await offlineTeachers(c,a)).some(t=>t.account===a.id))fail(403,'Teacher is no longer the current personal signer');if(!r.accountability&&(input.reply!==undefined||input.replyAttachments!==undefined))fail(400,'This signature request does not accept a text reply');}if(r.paperAttendance&&!paperAttendance)fail(403,'Paper attendance is unavailable');if(r.paperAttendance&&action==='approve'){if(a.role!=='manager')fail(403,'Manager only');const d=r.paperAttendance.date;calendar.assertStaffRange(await calendar.closures(c,a.school,d,d),d,d);}let n;switch(action){case 'delegate':{if(input.account!==null){const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='manager' AND active=true FOR SHARE",[input.account,a.school]);if(q.rowCount!==1)fail(400,'Invalid delegate');}n=policy.delegate(a,r,expected,input.slot,input.account,input.reason);break;}case 'sign':n=policy.sign(a,r,expected,input.slot,input.ink,input.method,input.size,input.reply,input.attendanceTime,input.replyAttachments);break;case 'approve':n=policy.approve(a,r,expected,input.decision);break;case 'reopen':n=policy.reopen(a,r,expected,input.reason);break;case 'edit':n=policy.edit(a,r,expected,input.body);break;case 'cancel':n=policy.cancel(a,r,expected,input.reason);break;default:fail(400,'Unknown action');}if(n.version===r.version)return n;const q=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE id=$3 AND school=$4 AND version=$5',[n.version,JSON.stringify(n),id,a.school,r.version]);if(q.rowCount!==1)fail(409,'Revision conflict');if(action==='cancel'&&numbering)await require('./native-record-cancellation.cjs').mark(c,a,n);if(action==='approve'){const bytes=await require('./sequential-pdf.cjs').exportApproved(n);await c.query('INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES($1,$2,$3,$4,$5)',[id,n.version,n.approval.digest,sha(bytes),bytes]);}await audit(c,a,n,action);return n;});});}
 };
}
module.exports={open};
