'use strict';
// Read the one existing school label, never synthesize an institution name.
const deployment=require('./deployment-scope.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function validLabel(value){return typeof value==='string'&&value.trim()===value&&value.length>=2&&value.length<=150&&!/\p{Nd}{10,}|[\u0000-\u001f\u007f<>]/u.test(value)}
async function schoolFor(c,school){
 const cfg=deployment.assertSchool(school);
 if(cfg.mode==='synthetic')return 'مدرسة تجريبية';
 const q=await c.query("SELECT payload->>'school' AS name FROM hani_legacy_stage WHERE school=$1",[school]);
 const label=q.rows[0]?.name?.trim();
 if(q.rowCount!==1||!validLabel(label))fail(409,'Verified school label required');
 return label;
}
function recordScope(r,x){
 if(x?.privacyMode==='approved-coded')return typeof r.school==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(r.school)&&validLabel(x.schoolLabel);
 return x?.privacyMode===undefined&&r.school===deployment.synthetic.school;
}
module.exports={validLabel,schoolFor,recordScope};
