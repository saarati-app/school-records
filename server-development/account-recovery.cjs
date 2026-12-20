'use strict';
const {randomBytes,createHash,scrypt}=require('node:crypto');
const {sessions}=require('./sequential-http.cjs');
const {validatePassword}=require('./password-policy.cjs');
const digest=code=>createHash('sha256').update('hani-offline-recovery-v1:'+code).digest('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const denied=()=>fail(400,'تعذر الاسترداد. تحقق من الرمز أو استخدم طريقة الاستعادة المعتمدة.');
const derive=(password,salt)=>new Promise((resolve,reject)=>scrypt(password,salt,64,(err,key)=>err?reject(err):resolve(key.toString('hex'))));
const eligible=new Set(['manager','teacher','parent','student']);
function open(pool,{loginNames=false}={}){
 const auth=sessions(pool);
 const getCredential=(c,account,lock=false)=>c.query(`SELECT a.id,a.role,a.active,k.secret_hash FROM hani_sign_accounts a JOIN hani_sign_credentials k ON k.account=a.id WHERE a.id=$1${lock?' FOR UPDATE OF a,k':''}`,[account]);
 async function tx(fn){
  const c=await pool.connect();
  try{await c.query('BEGIN');const v=await fn(c);await c.query('COMMIT');return v}
  catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 return {
  // The caller must supply the actor from an authenticated session, never input JSON.
  async enroll(actor,body){
   if(!actor?.id||actor.id!==body?.expectedAccount)fail(403,'الحساب غير مخول');
   const before=(await getCredential(pool,actor.id)).rows[0];
   if(!before?.active||!eligible.has(before.role))fail(403,'الحساب غير مخول');
   const proof=await auth.login(actor.id,body.currentPassword);
   try{
    return await tx(async c=>{
     const live=(await getCredential(c,actor.id,true)).rows[0];
     if(!live?.active||!eligible.has(live.role)||live.secret_hash!==before.secret_hash)fail(409,'تغيرت بيانات الجلسة');
     const codes=Array.from({length:5},()=>randomBytes(16).toString('base64url'));
     await c.query('DELETE FROM hani_account_recovery_codes WHERE account=$1',[actor.id]);
     await c.query("INSERT INTO hani_account_recovery_codes(digest,account,expires_at) SELECT unnest($1::text[]),$2,now()+interval '365 days'",[codes.map(digest),actor.id]);
     return {codes};
    });
   }finally{await auth.revoke(proof)}
  },
  async recover(body){
   if(typeof body?.code!=='string'||!/^[A-Za-z0-9_-]{22}$/.test(body.code))denied();
   const token=digest(body.code);
   return tx(async c=>{
    const candidate=(await c.query('SELECT account FROM hani_account_recovery_codes WHERE digest=$1 AND expires_at>now()',[token])).rows[0];
    if(!candidate)denied();
    const account=candidate.account,live=(await getCredential(c,account,true)).rows[0];
    if(!live?.active||!eligible.has(live.role))denied();
    const consumed=await c.query('DELETE FROM hani_account_recovery_codes WHERE digest=$1 AND account=$2 AND expires_at>now()',[token,account]);
    if(consumed.rowCount!==1)denied();
    validatePassword(body.newPassword,account);
    const salt=randomBytes(24).toString('hex'),hash=await derive(body.newPassword,salt);
    await c.query('UPDATE hani_sign_credentials SET salt=$2,secret_hash=$3,failures=0,blocked_until=NULL WHERE account=$1',[account,salt,hash]);
    await c.query('DELETE FROM hani_account_recovery_codes WHERE account=$1',[account]);
    await c.query('DELETE FROM hani_sign_sessions WHERE account=$1',[account]);
    if(!loginNames)return {account};
    const login=(await c.query('SELECT COALESCE(login_name,id) AS name FROM hani_sign_accounts WHERE id=$1',[account])).rows[0];
    return {account:login.name};
   });
  }
 };
}
module.exports={open};

