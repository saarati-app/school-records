'use strict';
// Read-only supervisor authorization: a live school QR credential plus the
// authenticated school account. Never masquerade as a teacher or manager.
const academic=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const name=v=>typeof v==='string'&&v.trim()&&v.length<=150&&!/[\p{Cc}\p{Cf}]/u.test(v)?v.trim().replace(/\p{Nd}{10,}/gu,'').trim()||null:null;
function checkScope(scope,year){if(!scope||![1,2].includes(Number(scope.semester)))fail(409,'ملفات الإنجاز متاحة للفصل الدراسي المعتمد فقط.');academic.checkDates(scope,scope.from,scope.to);if(typeof year!=='string'||!/^\d{4}-\d{4}$/.test(year)||Number(year.slice(5))!==Number(year.slice(0,4))+1||Number(scope.from.slice(0,4))<Number(year.slice(0,4))||Number(scope.to.slice(0,4))>Number(year.slice(5)))fail(409,'العام لا يطابق الفصل المحدد.');}
async function tx(pool,session,scope,year,fn){
 const c=await pool.connect();try{await c.query('BEGIN');const a=(await c.query("SELECT s.id,s.role,s.school FROM hani_sign_accounts s JOIN hani_sign_credentials k ON k.account=s.id WHERE s.id=$1 AND s.active=true AND s.role='supervisor' FOR SHARE OF s,k",[session.id])).rows[0];if(!a||session.school!==undefined&&a.school!==session.school)fail(403,'اطلاع المشرف غير مفعل.');checkScope(scope,year);await academic.lockCurrent(c,a,scope,scope.from,scope.to);const result=await fn(c,a);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
async function directory(c,a){
 const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload||{},schoolName=name(stage.school),directorName=name(stage.director);if(!schoolName)fail(409,'لم تكتمل بيانات المدرسة.');
 const teachers=(await c.query("SELECT s.id,b.source_staff_id FROM hani_sign_accounts s JOIN hani_staff_account_bindings b ON b.account=s.id AND b.school=s.school WHERE s.school=$1 AND s.active AND s.role='teacher' ORDER BY s.id FOR SHARE OF s",[a.school])).rows;
 const owners=teachers.flatMap(t=>{const matches=(stage.staff||[]).filter(r=>String(r.id??'')===t.source_staff_id),n=matches.length===1?name(matches[0].name):null;return n?[{id:t.id,name:n,kind:'teacher'}]:[]});
 // Never pick an arbitrary manager when the school has multiple active logins.
 // The exclusive enabled project-owner grant is the only authoritative fallback.
 const managers=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active AND role='manager' ORDER BY id FOR SHARE",[a.school])).rows;
 let chosen=managers.length===1?managers[0].id:null;
 if(managers.length>1&&(await c.query("SELECT to_regclass('public.hani_project_owner_grant') IS NOT NULL AS present")).rows[0]?.present){const grants=(await c.query("SELECT account FROM hani_project_owner_grant WHERE singleton=true AND enabled=true AND school=$1",[a.school])).rows;if(grants.length===1&&managers.some(m=>m.id===grants[0].account))chosen=grants[0].account}
 if(chosen&&directorName)owners.unshift({id:chosen,name:directorName,kind:'director'});
 return {owners,schoolName};
}
async function selected(c,a,id,kind){if(!['director','teacher'].includes(kind)||typeof id!=='string'||!id||id.length>128)fail(404,'ملف الإنجاز غير متاح.');const data=await directory(c,a),owner=data.owners.find(o=>o.id===id&&o.kind===kind);if(!owner)fail(404,'ملف الإنجاز غير متاح.');return {...data,owner};}
module.exports={tx,directory,selected};
