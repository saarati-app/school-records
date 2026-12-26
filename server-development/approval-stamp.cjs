'use strict';
// The client selects the current authenticated manager identity revision, not image bytes.
const {createHash}=require('node:crypto');const sha=b=>createHash('sha256').update(b).digest('hex'),fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const missing='اختر ختم المدرسة المحفوظ. لإضافة ختم: الإعدادات ← التوقيع وختم المدرسة.';
function required(r){return !!r&&!r.cleanDocument&&!r.waitingDuty&&!r.waitingReissue&&!/^waiting-|^v5-meeting-/.test(r.id||'');}
function rejectImage(input){if(['stamp','stampData','directorApproval','schoolStamp','approvalStamp'].some(k=>Object.hasOwn(input||{},k)))fail(400,'لا يمكن إرسال صورة ختم مع الاعتماد؛ اختر الختم المحفوظ من الإعدادات.');}
async function saved(c,a,input,{required=true}={}){
 rejectImage(input);if(a.role!=='manager')fail(403,'ختم المدرسة خاص بالمدير.');
 const revision=input?.stampRevision;if(revision===undefined){if(required)fail(400,missing);return null;}if(revision===null){if(required)fail(400,missing);return null;}
 if(!Number.isSafeInteger(revision)||revision<1)fail(400,missing);
 const has=(await c.query("SELECT to_regclass('public.hani_manager_identity') IS NOT NULL AS present")).rows[0]?.present;if(!has)fail(503,'إعداد التوقيع والختم غير متاح بعد.');
 const row=(await c.query('SELECT revision,stamp_png FROM public.hani_manager_identity WHERE account=$1 AND school=$2 FOR SHARE',[a.id,a.school])).rows[0];
 if(!row?.stamp_png||row.revision!==revision)fail(409,'تغير ختم المدرسة أو أزيل. اختر الختم المحفوظ مرة أخرى من الإعدادات.');
 const bytes=require('./manager-identity.cjs').safeStamp({type:'image/png',data:row.stamp_png.toString('base64')});
 return {schema:1,account:a.id,school:a.school,revision,type:'image/png',data:bytes.toString('base64'),sha:sha(bytes)};
}
// Delegated operations may select the school's stored seal, never the
// principal's signature or identity settings. The exact in-transaction
// authority proof is required; a serialized receipt is audit-only.
async function authorityStampMeta(c,a,ctx){
 if(!await require('./school-authority.cjs').isAuthorized(ctx,c,a,['read','fill','issue','approve']))fail(403,'لا توجد صلاحية مؤكدة لختم المدرسة.');
 const row=(await c.query('SELECT revision,stamp_png IS NOT NULL AS available FROM public.hani_manager_identity WHERE account=$1 AND school=$2 FOR SHARE',[ctx.principalAccount,ctx.school])).rows[0];
 return {revision:row?.revision||0,available:row?.available===true};
}
async function savedForAuthority(c,a,input,ctx,{required=true}={}){
 rejectImage(input);
 if(!await require('./school-authority.cjs').isAuthorized(ctx,c,a,['issue','approve']))fail(403,'لا توجد صلاحية مؤكدة لختم المدرسة.');
 if(!Object.hasOwn(input||{},'stampRevision'))fail(400,'حدد خيار ختم المدرسة صراحة.');
 const revision=input.stampRevision;
 if(revision===null&&!required)return null;
 if(!Number.isSafeInteger(revision)||revision<1)fail(400,missing);
 const row=(await c.query('SELECT revision,stamp_png FROM public.hani_manager_identity WHERE account=$1 AND school=$2 FOR SHARE',[ctx.principalAccount,ctx.school])).rows[0];
 if(!row?.stamp_png||row.revision!==revision)fail(409,'تغير ختم المدرسة أو أزيل. اختر الختم المحفوظ مرة أخرى.');
 const bytes=require('./manager-identity.cjs').safeStamp({type:'image/png',data:row.stamp_png.toString('base64')});
 // Stamp owner remains the principal. Actual delegate signer is recorded
 // separately in the immutable operation receipt and signature/approval.
 return {schema:1,account:ctx.principalAccount,school:ctx.school,revision,type:'image/png',data:bytes.toString('base64'),sha:sha(bytes)};
}
function validAuthoritySeal(r,p,receipt){return p?.schema===1&&require('./school-authority.cjs').validReceipt(receipt)&&receipt.school===r.school&&['issue','approve'].includes(receipt.action)&&valid(r,p,receipt.principalAccount);}
function needsFinalInk(r,a){return !r.accountability&&!r.slots.some(s=>s.role==='manager'&&s.account===a.id&&s.signedBy===a.id&&s.ink&&s.method!=='proxy');}
async function proof(c,a,r,input){const stamp=await saved(c,a,input);if(needsFinalInk(r,a)){if(!input.approvalInk)fail(400,'أضف توقيع المدير النهائي ثم اختر الختم المحفوظ.');stamp.finalInk=require('./manager-identity.cjs').signature(input.approvalInk);}else if(input.approvalInk!==undefined)fail(400,'توقيع المدير موجود؛ لا يلزم توقيع إضافي.');return stamp;}
function valid(r,p,owner){if(p?.schema===2)return p.account===owner&&p.school===r.school&&p.withoutStamp===true&&Object.keys(p).every(k=>['schema','account','school','withoutStamp','finalInk'].includes(k))&&(!p.finalInk||require('./sequential-policy.cjs').validInk(p.finalInk));if(!p||p.schema!==1||p.account!==owner||p.school!==r.school||!Number.isSafeInteger(p.revision)||p.revision<1||p.type!=='image/png'||typeof p.data!=='string'||p.data.length>426672||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.data))return false;const bytes=Buffer.from(p.data,'base64');return bytes.length<=320000&&bytes.toString('base64')===p.data&&sha(bytes)===p.sha&&(!p.finalInk||require('./sequential-policy.cjs').validInk(p.finalInk));}
function resource(r){const p=r.directorApproval;if(!p)return null;const delegated=r.paperAuthority||r.accountability?.decisionAuthority;if(delegated){if(r.approval?.by!==delegated.actorAccount||!validAuthoritySeal(r,p,delegated)||!require('./sequential-policy.cjs').verify(r))throw Error('Invalid delegated director stamp');}else if(!valid(r,p,r.approval?.by))throw Error('Invalid archived director stamp');return p.schema===2?null:{type:'image/png',data:p.data};}
function issuerResource(r){const p=r.accountability?.issuerStamp;if(!p)return null;const manager=r.slots?.[0];if(p.schema!==1||!manager?.ink||manager.signedBy!==manager.account||!valid(r,p,manager.account))throw Error('Invalid archived issuer seal');return {type:'image/png',data:p.data};}
function mark(r,{label=true}={}){return r.directorApproval?.schema===1?'<div style="text-align:center;break-inside:avoid;margin:1mm auto">'+(label?'<b>ختم المدرسة</b><br>':'')+'<img alt="ختم المدرسة المعتمد" src="hani-pdf-stamp:school" style="width:35mm;height:17mm;object-fit:contain"></div>':'<div style="text-align:center;break-inside:avoid;margin:1mm auto;min-height:17mm;border:.65pt solid #b6d0c7">'+(label?'<b>ختم المدرسة</b>':'')+'</div>';}
module.exports={authorityStampMeta,savedForAuthority,validAuthoritySeal,required,saved,proof,valid,resource,issuerResource,mark,missing,needsFinalInk,rejectImage};

