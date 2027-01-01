'use strict';
// Review-only cumulative notices. Never a payroll or disciplinary deduction API.
const {createHash}=require('node:crypto'),core=require('./reconcile.cjs'),deployment=require('./deployment-scope.cjs');
const documents=require('./document-context.cjs');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function idFor(teacher,year,hours,school=deployment.configuration().school){return 'hodoor-notice-'+createHash('sha256').update(JSON.stringify([school,teacher,String(year),hours])).digest('hex')}
const ar=x=>String(x).replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[n]);
function title(hours){return hours===2?'توثيق التنبيه الشفهي ببلوغ ساعتين':'تنبيه تراكمي ببلوغ '+ar(hours)+' ساعات'}
function shape(r){
 const x=r?.hodoorNotice;
 if(!r||!documents.recordScope(r,x)||!x||x.schema!==1||!Number.isInteger(x.hours)||x.hours<2||x.hours>6||!/^20\d{2}$/.test(x.year)||!hex(x.digest)||core.day(x.day)!==x.day||!x.day.startsWith(x.year+'-')||!Number.isInteger(x.minutes)||x.minutes<x.hours*60||!Array.isArray(x.details)||!x.details.length||x.details.length>500||typeof x.teacherLabel!=='string'||!x.teacherLabel.trim()||x.teacherLabel.length>150||typeof x.teacher!=='string'||typeof x.manager!=='string'||x.teacher===x.manager||r.id!==idFor(x.teacher,x.year,x.hours,r.school)||r.accountability||r.hodoorIncident||r.cleanDocument||r.student||r.source||r.slots?.length!==(x.hours===2?1:2)||r.slots[0].id!=='manager'||r.slots[0].account!==x.manager||r.slots[0].role!=='manager'||x.hours!==2&&(r.slots[1].id!=='teacher'||r.slots[1].account!==x.teacher||r.slots[1].role!=='teacher'))fail(409,'Invalid cumulative notice');
 let total=0;
 for(const row of x.details){if(!['late','early','midday'].includes(row.type)||core.day(row.day)!==row.day||!row.day.startsWith(x.year+'-')||row.day>x.day||!Number.isInteger(row.from)||!Number.isInteger(row.to)||row.from<0||row.to>1440||row.from>=row.to||row.minutes!==row.to-row.from)fail(409,'Invalid supporting occurrence');total+=row.minutes;}
 if(total!==x.minutes||x.details.at(-1).day!==x.day||x.minutes-x.details.at(-1).minutes>=x.hours*60)fail(409,'Incorrect threshold calculation');
 return x;
}
function build(actor,teacher,teacherLabel,year,stage,schoolLabel){
 if(!actor||!deployment.knownSchool(actor.school)||actor.role!=='manager')fail(403,'Test director only');
 const id=idFor(teacher,year,stage.hours,actor.school),slots=[{id:'manager',role:'manager',account:actor.id}];
 if(stage.hours>2)slots.push({id:'teacher',role:'teacher',account:teacher});
 const coded=deployment.configuration().mode==='approved-coded';
 const body=title(stage.hours)+' من ساعات الهدر غير المقبولة خلال السنة المالية '+ar(year)+(coded?' (للعلم والمراجعة)':' (نسخة تجريبية للعلم فقط)');
 const policy=require('../../../../server-development/sequential-policy.cjs');
 const r=policy.create(actor,id,body,slots);
 r.hodoorNotice={schema:1,teacher,manager:actor.id,teacherLabel:String(teacherLabel).trim(),year:String(year),hours:stage.hours,digest:stage.digest,day:stage.day,minutes:stage.minutes,details:stage.details};
 if(coded){if(!documents.validLabel(schoolLabel))fail(409,'Verified school label required');Object.assign(r.hodoorNotice,{privacyMode:'approved-coded',schoolLabel})}
 shape(r);return r;
}
function guard(a,r,slot,method,reply,attachments){
 shape(r);if(a.school!==r.school||!deployment.knownSchool(a.school)||a.id!==slot.account||a.role!==slot.role||!['remote','in-person'].includes(method)||slot.delegation||reply!==undefined||attachments!==undefined)fail(403,'Notice requires only personal signature or acknowledgment');
}
function approved(r,{genuine}){try{shape(r);const last=r.slots.at(-1);return r.approval.method==='hodoor-notice-ack-v1'&&r.approval.by===last.account&&r.approval.at===last.signedAt&&r.slots.every(s=>genuine(s,r.school));}catch{return false}}
async function materialize(c,schoolId,teacher,year,stage,actor){
 if(stage.hours===7||!actor)return null;
 const school=schoolId;await deployment.verify(c,school,undefined,{lock:true});if(actor.school!==school||actor.role!=='manager')fail(403,'Scoped manager only');
 const scoped=await c.query(`SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to",revision
 FROM hani_academic_terms WHERE school=$1 AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND $2::date BETWEEN from_day AND to_day`,[school,stage.day]);
 if(scoped.rowCount!==1)return null;
 const roster=await require('./v590.cjs').roster(c,actor);
 const label=roster.find(t=>t.id===teacher)?.label;
 if(!label)return null;
 const record=build(actor,teacher,label,year,stage,await documents.schoolFor(c,school));
 await require('../../../../server-development/academic-terms.cjs').tagNewRecord(c,actor,record,{...scoped.rows[0],semester:Number(scoped.rows[0].semester)});
 const existing=await c.query('SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2 FOR UPDATE',[school,record.id]);
 if(existing.rowCount){const old=shape(existing.rows[0].state);if(old.digest!==stage.digest)fail(409,'Notice source requires review');return record.id;}
 await c.query('INSERT INTO hani_sign_records(id,school,version,state) VALUES($1,$2,1,$3::jsonb)',[record.id,school,JSON.stringify(record)]);
 await c.query('INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES($1,$2,$3,$4,1)',[record.id,school,actor.id,'create']);
 return record.id;
}
async function assertCurrent(c,a,r){
 const x=shape(r),school=r.school;
 await deployment.verify(c,school,undefined,{lock:true});
 if(a.school!==school||!r.slots.some(s=>s.account===a.id&&s.role===a.role))fail(403,'Assigned signer only');
 const row=(await c.query('SELECT state,source_digest FROM hani_hodoor_v2_draft_stage WHERE school=$1 AND teacher=$2 AND financial_year=$3 AND threshold_hours=$4 FOR UPDATE',[school,x.teacher,Number(x.year),x.hours])).rows[0];
 if(!row||row.state!=='draft'||row.source_digest!==x.digest)fail(409,'Notice draft requires review');
 const from=x.year+'-01-01',to=x.year+'-12-31';
 const st=await require('../portal/portal-scope.cjs').storeFor(c,{school,teacher:x.teacher,from,to}),ctx=await require('./v590.cjs').contextFor(c,{school,teacher:x.teacher,from,to});
 const now=require('./thresholds.cjs').plan(core.events(st,ctx),x.teacher,x.year).stages.find(s=>s.hours===x.hours);
 if(!now||now.digest!==x.digest)fail(409,'Notice source changed; review required');
}
async function close(c,r){
 const x=shape(r),school=r.school;if(!require('../../../../server-development/sequential-policy.cjs').verify(r))fail(409,'Notice signatures invalid');
 const q=await c.query("UPDATE hani_hodoor_v2_draft_stage SET state='closed' WHERE school=$1 AND teacher=$2 AND financial_year=$3 AND threshold_hours=$4 AND source_digest=$5 AND state='draft'",[school,x.teacher,Number(x.year),x.hours,x.digest]);if(q.rowCount!==1)fail(409,'Notice source changed');
}
module.exports={idFor,title,shape,build,guard,approved,materialize,assertCurrent,close};
