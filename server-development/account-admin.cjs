'use strict';
const {randomBytes,scrypt,createHash}=require('node:crypto'),{promisify}=require('node:util'),derive=promisify(scrypt);
const {provision,validateLoginName,assertLoginAvailable,encodeLoginName,displayLoginName}=require('./generated-account.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const {validatePassword}=require('./password-policy.cjs');
const roles=['teacher','parent','student','supervisor'];
function open(pool){
 async function tx(session,fn){const c=await pool.connect();try{await c.query('BEGIN');const q=await c.query("SELECT id,school FROM hani_sign_accounts WHERE id=$1 AND active=true AND role='manager' FOR SHARE",[session.id]);if(!q.rowCount)fail(403,'Manager only');const r=await fn(c,q.rows[0]);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 return {
 list(session){return tx(session,async(c,a)=>({manager:a.id,gradeOnly:require('./school-grade-authority.cjs').enabled(a.school),accounts:(await c.query("SELECT a.id,a.role,a.active,EXISTS(SELECT 1 FROM hani_sign_credentials k WHERE k.account=a.id) AS has_password FROM hani_sign_accounts a WHERE a.school=$1 ORDER BY a.role,a.id",[a.school])).rows,students:(await c.query("SELECT p.student AS id,p.name,p.grade,p.section,EXISTS(SELECT 1 FROM hani_sign_parent_links l WHERE l.school=p.school AND l.student=p.student) AS linked FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.role='student' AND s.active=true WHERE p.school=$1 ORDER BY p.grade,p.section,p.name",[a.school])).rows,parents:(await c.query("SELECT l.student,a.id,a.active,COALESCE(to_jsonb(a)->>'login_name',a.id) AS login FROM hani_sign_parent_links l JOIN hani_sign_accounts a ON a.school=l.school AND a.id=l.parent AND a.role='parent' WHERE l.school=$1 ORDER BY l.student,a.id",[a.school])).rows.map(x=>({...x,login:displayLoginName(x.login)}))}))},
 change(session,b){return tx(session,async(c,a)=>{if(b?.action==='shared-supervisor'){
 if(b.expectedManager!==a.id||typeof b.enabled!=='boolean')fail(400,'Invalid request');
 const id='supervisor-shared-'+createHash('sha256').update(a.school).digest('hex').slice(0,24);
 await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['shared-supervisor:'+a.school]);
 // Invalidate all previously issued supervisor entrance codes and sessions for this school.
 await c.query("DELETE FROM hani_sign_credentials WHERE account IN (SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='supervisor')",[a.school]);
 await c.query("DELETE FROM hani_sign_sessions WHERE account IN (SELECT id FROM hani_sign_accounts WHERE school=$1 AND role='supervisor')",[a.school]);
 if(!b.enabled)return {enabled:false};
 await c.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'supervisor') ON CONFLICT DO NOTHING",[id,a.school]);
 const q=await c.query("SELECT id FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='supervisor' AND active=true FOR UPDATE",[id,a.school]);if(!q.rowCount)fail(409,'Shared supervisor account unavailable');
 const code=randomBytes(32).toString('hex'),salt=randomBytes(24).toString('hex'),hash=(await derive(code,salt,64)).toString('hex');
 await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3)',[id,salt,hash]);return {enabled:true,account:id,code};
 }if(b?.action==='register-student'){
 if(b.expectedManager!==a.id||typeof b.name!=='string'||!b.name.trim()||b.name.length>200||!Number.isInteger(b.grade)||b.grade<1||b.grade>6||!require('./school-grade-authority.cjs').enabled(a.school)&&(typeof b.section!=='string'||!b.section.trim()||b.section.length>20))fail(400,'Invalid student profile');
 const name=b.name.trim();await c.query('SELECT pg_advisory_xact_lock(hashtext($1),74019)',[a.school]);const gradeAuthority=require('./school-grade-authority.cjs'),section=gradeAuthority.enabled(a.school)?await gradeAuthority.sectionFor(c,a.school,b.grade):b.section.trim();
 const same=await c.query('SELECT p.student FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active=true WHERE p.school=$1 AND p.name=$2 AND p.grade=$3 AND p.section=$4',[a.school,name,b.grade,section]);
 if(same.rowCount)fail(409,'طالب بهذا الاسم والصف والفصل مسجل مسبقًا');
 const id='student-'+randomBytes(10).toString('hex');await c.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,'student')",[id,a.school]);await c.query('INSERT INTO hani_student_profiles(school,student,name,grade,section) VALUES($1,$2,$3,$4,$5)',[a.school,id,name,b.grade,section]);return {id,name,grade:b.grade,section,ok:true};
 }if(b?.action==='update-student-profile'){
 if(b.expectedManager!==a.id||typeof b.student!=='string'||!b.student||b.student.length>128||typeof b.name!=='string'||!b.name.trim()||b.name.length>200||!Number.isInteger(b.grade)||b.grade<1||b.grade>6||!require('./school-grade-authority.cjs').enabled(a.school)&&(typeof b.section!=='string'||!b.section.trim()||b.section.length>20))fail(400,'Invalid student profile');
 const name=b.name.trim();await c.query('SELECT pg_advisory_xact_lock(hashtext($1),74019)',[a.school]);const gradeAuthority=require('./school-grade-authority.cjs'),section=gradeAuthority.enabled(a.school)?await gradeAuthority.sectionFor(c,a.school,b.grade):b.section.trim();
 const target=await c.query("SELECT p.name,p.grade,p.section FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active=true AND s.role='student' WHERE p.school=$1 AND p.student=$2 FOR UPDATE OF p,s",[a.school,b.student]);if(!target.rowCount)fail(404,'Student unavailable');
 const old=target.rows[0];if(b.expectedName!==old.name||b.expectedGrade!==old.grade||b.expectedSection!==old.section)fail(409,'Student profile changed; reload before editing');
 const dup=await c.query('SELECT p.student FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active=true WHERE p.school=$1 AND p.name=$2 AND p.grade=$3 AND p.section=$4 AND p.student<>$5',[a.school,name,b.grade,section,b.student]);if(dup.rowCount)fail(409,'Student already registered');
 if(old.grade!==b.grade||old.section!==section){const history=await c.query('SELECT 1 FROM hani_student_days WHERE school=$1 AND student=$2 LIMIT 1',[a.school,b.student]);if(history.rowCount)fail(409,'Student has attendance history; class changes require a separate dated assignment');}
 await c.query('UPDATE hani_student_profiles SET name=$3,grade=$4,section=$5 WHERE school=$1 AND student=$2',[a.school,b.student,name,b.grade,section]);return {id:b.student,name,grade:b.grade,section,ok:true};
 }if(b?.action==='generate-parent'){
 if(b.expectedManager!==a.id||typeof b.student!=='string'||!b.student||b.student.length>128)fail(400,'Invalid request');
 const target=await c.query("SELECT p.student FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active=true AND s.role='student' WHERE p.school=$1 AND p.student=$2 FOR UPDATE OF p",[a.school,b.student]);if(!target.rowCount)fail(404,'Student unavailable');
 const existing=await c.query('SELECT 1 FROM hani_sign_parent_links WHERE school=$1 AND student=$2',[a.school,b.student]);if(existing.rowCount)fail(409,'Parent already linked');
 const selected=b.loginName!==undefined||b.password!==undefined;const v=await provision(c,a.school,'parent',selected?{loginName:b.loginName,password:b.password}:null);await c.query('INSERT INTO hani_sign_parent_links(school,parent,student,approved_by) VALUES($1,$2,$3,$4)',[a.school,v.id,b.student,a.id]);return {...v,student:b.student,ok:true};
 }if(b?.action==='parent-credentials'){
 if(b.expectedManager!==a.id||typeof b.id!=='string'||typeof b.student!=='string'||!['username','password','enable','disable'].includes(b.change)||typeof b.expectedLogin!=='string')fail(400,'Invalid guardian credential request');
 const q=await c.query("SELECT a.id,COALESCE(to_jsonb(a)->>'login_name',a.id) AS login FROM hani_sign_accounts a JOIN hani_sign_parent_links l ON l.school=a.school AND l.parent=a.id JOIN hani_sign_accounts s ON s.school=l.school AND s.id=l.student AND s.active=true AND s.role='student' WHERE a.school=$1 AND a.id=$2 AND a.role='parent' AND l.student=$3 FOR UPDATE OF a",[a.school,b.id,b.student]);
 if(q.rowCount!==1||displayLoginName(q.rows[0].login)!==b.expectedLogin)fail(409,'تغير حساب ولي الأمر المرتبط؛ حدّث ملف الطالب.');
 if(b.change==='username'){const name=validateLoginName(b.loginName);if(name===String(b.expectedLogin).toLowerCase())fail(400,'هذا اسم المستخدم الحالي');await assertLoginAvailable(c,name,b.id);try{await c.query('UPDATE hani_sign_accounts SET login_name=$2 WHERE id=$1',[b.id,encodeLoginName(name)]);}catch(e){if(e.code==='23505')fail(409,'اسم المستخدم غير متاح');throw e}}
 else if(b.change==='password'){validatePassword(b.password,b.id);validatePassword(b.password,b.expectedLogin);const salt=randomBytes(24).toString('hex'),hash=(await derive(b.password,salt,64)).toString('hex');await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3) ON CONFLICT(account) DO UPDATE SET salt=EXCLUDED.salt,secret_hash=EXCLUDED.secret_hash,failures=0,blocked_until=NULL',[b.id,salt,hash])}
 if(['enable','disable'].includes(b.change))await c.query('UPDATE hani_sign_accounts SET active=$2 WHERE id=$1',[b.id,b.change==='enable']);await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[b.id]);return {id:b.id,action:b.change,ok:true};
 }if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(b.id))fail(400,'Invalid account');if(b.expectedManager!==a.id)fail(409,'Account session changed; refresh before saving');if(!['create','password','username','enable','disable'].includes(b.action))fail(400,'Invalid action');
 // Native in-profile actions are tied to the exact immutable source id.
 // Use the same snapshot-before-account lock order as bind/retire.
 if(b.action==='username'&&b.expectedSource===undefined)fail(400,'اختر سجل المعلم المرتبط لتغيير اسم المستخدم');
 if(b.expectedSource!==undefined||b.action==='enable'){
  const tables=(await c.query("SELECT to_regclass('public.hani_legacy_stage') IS NOT NULL AS stage,to_regclass('public.hani_staff_account_bindings') IS NOT NULL AS bindings")).rows[0];
  const staged=tables.stage?(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload:null;
  if(Array.isArray(staged?.rawRetiredStaff2026)&&staged.rawRetiredStaff2026.some(x=>x.account===b.id))fail(409,'الحساب مؤرشف مع سجل المعلم؛ لا يمكن تشغيله من إدارة الحسابات.');
  if(b.expectedSource!==undefined){
   if(!tables.bindings||typeof b.expectedSource!=='string'||!b.expectedSource||b.expectedSource.length>128||b.action==='create')fail(400,'Invalid staff binding');
   const exact=await c.query('SELECT 1 FROM hani_staff_account_bindings WHERE school=$1 AND source_staff_id=$2 AND account=$3',[a.school,b.expectedSource,b.id]);
   if(exact.rowCount!==1)fail(409,'تغير ارتباط حساب المعلم؛ أعد فتح سجله.');
  }
 }
 if(b.action==='create'){if(/^\d{10}$/.test(b.id.replace(/[_-]/g,'')))fail(400,'استخدم اسم مستخدم غير شخصي، لا رقم هوية');if(!roles.includes(b.role))fail(400,'Invalid role');const q=await c.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',[b.id,a.school,b.role]);if(!q.rowCount)fail(409,'Account unavailable');}const q=await c.query("SELECT a.id,a.role,COALESCE(to_jsonb(a)->>'login_name',a.id) AS login FROM hani_sign_accounts a WHERE a.id=$1 AND a.school=$2 AND a.role<>'manager' FOR UPDATE",[b.id,a.school]);if(!q.rowCount)fail(404,'Account unavailable');const role=q.rows[0].role,login=displayLoginName(q.rows[0].login);if(b.action==='username'){if(role!=='teacher'||b.expectedLogin!==login)fail(409,'تغير اسم المستخدم؛ حدّث سجل المعلم.');const name=validateLoginName(b.loginName);if(name===String(login).toLowerCase())fail(400,'هذا هو اسم المستخدم الحالي.');await assertLoginAvailable(c,name,b.id);try{await c.query('UPDATE hani_sign_accounts SET login_name=$2 WHERE id=$1',[b.id,encodeLoginName(name)]);}catch(e){if(e.code==='23505')fail(409,'اسم المستخدم غير متاح؛ اختر اسمًا آخر.');throw e}}if(b.action==='password'||b.action==='create'&&role!=='supervisor'){if(role==='supervisor')fail(400,'Use supervisor access controls');validatePassword(b.password,b.id);validatePassword(b.password,login);const salt=randomBytes(24).toString('hex'),hash=(await derive(b.password,salt,64)).toString('hex');await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3) ON CONFLICT(account) DO UPDATE SET salt=EXCLUDED.salt,secret_hash=EXCLUDED.secret_hash,failures=0,blocked_until=NULL',[b.id,salt,hash]);}if(['enable','disable'].includes(b.action)){await c.query('UPDATE hani_sign_accounts SET active=$2 WHERE id=$1',[b.id,b.action==='enable']);if(role==='supervisor'&&b.action==='disable')await c.query('DELETE FROM hani_sign_credentials WHERE account=$1',[b.id]);}await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[b.id]);return {id:b.id,action:b.action,ok:true}})}
 }
}
module.exports={open};
