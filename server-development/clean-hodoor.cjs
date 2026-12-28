'use strict';
// Dedicated exact, transactional Hodoor correction. Preserve every prior
// signed revision and archived PDF, never mutate another attendance record.
const {createHash}=require('node:crypto'),paper=require('./paper-attendance-contract.cjs'),policy=require('./sequential-policy.cjs'),calendar=require('./reviewed-calendar.cjs');
const fail=(status,msg)=>{throw Object.assign(Error(msg),{status})};
const sha=b=>createHash('sha256').update(b).digest('hex'),key=x=>'paper-attendance-'+sha(JSON.stringify(x));
const validId=id=>typeof id==='string'&&/^paper-attendance-[a-f0-9]{64}$/.test(id);
const validReason=s=>typeof s==='string'&&s.trim()&&s.trim().length<=500&&!/[\p{Cc}\p{Cf}]/u.test(s);
function shape(a,r,id){if(!r||r.id!==id||r.school!==a.school||r.paperAttendance?.schema!==1||r.slots?.length!==3||r.slots[0]?.id!=='arrival'||r.slots[1]?.id!=='departure'||r.slots[0]?.account!==r.paperAttendance.teacher||r.slots[1]?.account!==r.paperAttendance.teacher||!r.slots.slice(0,2).every(x=>x.role==='teacher')||r.slots[2]?.id!=='manager'||r.slots[2]?.role!=='manager'||r.slots[2]?.account!==a.id)fail(409,'مرجع سجل تعطل حضوري غير مطابق.');return r.paperAttendance}
function snapshot(r){const s=JSON.parse(JSON.stringify(r));delete s.history;return s}
async function originalArchive(c,r){if(!r.approval)return;if(!policy.verify(r))fail(409,'تعذر التحقق من التوقيعات السابقة.');const row=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version])).rows[0];if(!row||row.approval_digest!==r.approval.digest||row.byte_digest!==sha(row.pdf))fail(409,'تعذر مطابقة PDF الرسمي المحفوظ؛ لم يتم تعديله.')}
async function resolveOccurrence(c,a,detail){
 // Called under the existing school calendar transaction lock. Canonical
 // occurrence IDs are never recycled; follow exact canceled predecessor chain.
 let id=key([a.school,detail.teacher,detail.date]),previous=null;
 for(let i=0;i<50;i++){
  const row=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0];
  if(!row)return {id,prior:null,previous};
  const r=row.state,p=shape(a,r,id);
  if(p.teacher!==detail.teacher||p.date!==detail.date)fail(409,'مرجع سجل تعطل حضوري غير مطابق.');
  if(!r.cancelled){if(r.approval&&!policy.verify(r))fail(409,'تعذر مطابقة الاعتماد');return {id,prior:r,previous};}
  if(r.cancelled.source!=='clean-hodoor'||r.replacedBy)fail(409,'سجل ملغى لا يقبل التكرار؛ راجع سجل الإلغاء.');
  previous={record:id,version:r.version};id=key([a.school,detail.teacher,detail.date,id,r.version]);
 }
 fail(409,'تجاوز عدد محاولات إعادة الإصدار؛ راجع الأرشيف.');
}
async function modify(c,a,id,b,scope){
 if(a.role!=='manager'||b?.expectedAccount!==a.id)fail(403,'الإجراء لمدير المدرسة فقط');
 if(!validId(id)||!Number.isInteger(b.version)||b.version<1||!validReason(b.reason)||!['cancel','edit'].includes(b.action))fail(400,'حدد سجل التعطل وسبب الإجراء.');
 const keys=b.action==='edit'?['expectedAccount','version','reason','action','recipient','notes']:['expectedAccount','version','reason','action'];
 if(Object.keys(b).some(k=>!keys.includes(k)))fail(400,'حقول الإجراء غير مسموحة.');
 const initial=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,id])).rows[0]?.state;if(!initial)fail(404,'السجل غير متاح');const old=shape(a,initial,id);
 if(scope)await require('./academic-terms.cjs').lockCurrent(c,a,scope,old.date);
 await calendar.lock(c,a.school);
 const r=(await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[a.school,id])).rows[0]?.state;if(!r)fail(404,'السجل غير متاح');const p=shape(a,r,id);
 if(r.cancelled){if(b.action==='cancel'&&r.cancelled.source==='clean-hodoor'&&r.cancelled.by===a.id&&r.cancelled.reason===b.reason.trim()&&[r.version-1,r.version].includes(b.version))return r;fail(409,'السجل ملغى؛ أنشئ سجلًا جديدًا من تسجيل تعطل حضوري.')}
 if(r.version!==b.version)fail(409,'تغير إصدار السجل؛ أعد فتحه.');
 await originalArchive(c,r);
 const stamp=new Date().toISOString(),n=JSON.parse(JSON.stringify(r));
 n.history=Array.isArray(n.history)?n.history:[];n.history.push({reason:b.reason.trim(),by:a.id,at:stamp,snapshot:snapshot(r)});n.version=r.version+1;n.approval=null;delete n.directorApproval;delete n.paperAuthority;delete n.paperCorrectionAuthority;
 if(b.action==='cancel')n.cancelled={by:a.id,at:stamp,reason:b.reason.trim(),source:'clean-hodoor'};
 else{
  calendar.assertStaffRange(await calendar.closures(c,a.school,p.date,p.date),p.date,p.date);
  const staff=await c.query("SELECT 1 FROM hani_sign_accounts WHERE school=$1 AND id=$2 AND role='teacher' AND active=true FOR SHARE",[a.school,p.teacher]);if(staff.rowCount!==1)fail(409,'حساب المعلم غير متاح.');
  n.paperAttendance=paper.seed({teacher:p.teacher,date:p.date,displayName:p.displayName,schoolName:p.schoolName,directorName:p.directorName,recipient:b.recipient,notes:b.notes});n.slots=paper.slots(a.id,n.paperAttendance).map(x=>({...x,ink:null}));
  await require('./record-lifecycle.cjs').prepareReissue(c,r,n);
 }
 const result=await c.query('UPDATE hani_sign_records SET version=$1,state=$2::jsonb WHERE school=$3 AND id=$4 AND version=$5',[n.version,JSON.stringify(n),a.school,id,r.version]);if(result.rowCount!==1)fail(409,'تغيرت المعاملة أثناء الحفظ.');
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,$5)',[id,a.school,a.id,b.action==='cancel'?'cancel-paper-attendance-formal':'correct-paper-attendance-reissue',n.version]);return n;
}
module.exports={resolveOccurrence,modify};
