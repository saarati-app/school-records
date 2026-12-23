'use strict';
const {sessions}=require('./sequential-http.cjs');
const eligible=new Set(['manager','teacher','parent','student']);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const unavailable=()=>fail(409,'اسم المستخدم غير متاح؛ اختر اسمًا آخر.');
function open(pool){
 const auth=sessions(pool);
 function credential(db,id,lock=false){
  return db.query('SELECT a.id,a.role,a.active,a.login_name,k.secret_hash FROM hani_sign_accounts a JOIN hani_sign_credentials k ON a.id=k.account WHERE a.id=$1'+(lock?' FOR UPDATE OF a,k':''),[id]);
 }
 return async(actor,input)=>{
  if(!actor?.id||actor.id!==input?.expectedAccount)fail(403,'الحساب غير مخول');
  const name=typeof input.loginName==='string'?input.loginName.trim().toLowerCase():'';
  if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(name)||/^\d{10}$/.test(name)||name.startsWith('hani-mobile-'))fail(400,'اختر اسمًا من ٣ إلى ٦٤ خانة بحروف إنجليزية أو أرقام أو . _ - ولا تستخدم رقم الهوية.');
  const initial=(await credential(pool,actor.id)).rows[0];
  if(!initial?.active||!eligible.has(initial.role))fail(403,'الحساب غير مخول');
  const proof=await auth.login(actor.id,input.currentPassword);
  try{
   const c=await pool.connect();
   try{
    await c.query('BEGIN');
    const live=(await credential(c,actor.id,true)).rows[0];
    if(!live?.active||!eligible.has(live.role)||initial.secret_hash!==live.secret_hash||initial.login_name!==live.login_name)fail(409,'تغيرت بيانات الحساب؛ سجّل الدخول مجددًا.');
    if(name===(live.login_name||live.id).toLowerCase())fail(400,'هذا هو اسم المستخدم الحالي.');
    if((await c.query('SELECT 1 FROM hani_sign_accounts WHERE lower(id COLLATE "C")=$1 AND id<>$2',[name,actor.id])).rowCount)unavailable();
    await c.query('UPDATE hani_sign_accounts SET login_name=$2 WHERE id=$1',[actor.id,name]);
    await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[actor.id]);
    await c.query('COMMIT');
    return {loginName:name};
   }catch(error){await c.query('ROLLBACK');if(error.code==='23505')unavailable();throw error}
   finally{c.release()}
  }finally{await auth.revoke(proof)}
 };
}
module.exports={open};

