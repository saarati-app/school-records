'use strict';
const {randomBytes,scrypt}=require('node:crypto'),{promisify}=require('node:util'),derive=promisify(scrypt);
const {validatePassword}=require('./password-policy.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const unavailable=()=>fail(409,'اسم المستخدم غير متاح؛ اختر اسمًا آخر.');
const mobilePattern=/^05\d{8}$/;const reservedPrefix='hani-mobile-';function encodeLoginName(name){return mobilePattern.test(String(name))?reservedPrefix+name:name}function displayLoginName(name){return typeof name==='string'&&name.startsWith(reservedPrefix)&&mobilePattern.test(name.slice(reservedPrefix.length))?name.slice(reservedPrefix.length):name}function validateLoginName(value){const name=typeof value==='string'?value.trim().toLowerCase():'';if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(name)||name.startsWith(reservedPrefix)||(/^\d{10}$/.test(name)&&!mobilePattern.test(name)))fail(400,'اختر اسمًا من ٣ إلى ٦٤ خانة أو رقم جوال سعودي يبدأ بـ 05؛ لا تستخدم رقم الهوية.');return name;}
async function assertLoginAvailable(c,name,exclude=''){if((await c.query('SELECT 1 FROM hani_sign_accounts WHERE lower(id COLLATE "C")=ANY($1::text[]) AND id<>$2',[[name,encodeLoginName(name)],exclude])).rowCount)unavailable();}
async function provision(c,school,role,chosen=null){
 if(!['teacher','parent'].includes(role))throw Error('Invalid generated role');
 const id=role+'-'+randomBytes(8).toString('hex');let password,loginName=null;
 if(chosen!==null){if(role!=='teacher')fail(400,'الاختيار الصريح لحساب المعلم فقط');loginName=validateLoginName(chosen.loginName);password=chosen.password;validatePassword(password,loginName);validatePassword(password,id);await assertLoginAvailable(c,loginName);}
 else password=randomBytes(10).toString('base64url');
 const salt=randomBytes(24).toString('hex'),hash=(await derive(password,salt,64)).toString('hex');
 try{if(loginName)await c.query('INSERT INTO hani_sign_accounts(id,school,role,login_name) VALUES($1,$2,$3,$4)',[id,school,role,encodeLoginName(loginName)]);else await c.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,school,role]);}catch(e){if(loginName&&e.code==='23505')unavailable();throw e}
 await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3)',[id,salt,hash]);
 return loginName?{id,loginName}:{id,password};
}
module.exports={provision,validateLoginName,assertLoginAvailable,encodeLoginName,displayLoginName};
