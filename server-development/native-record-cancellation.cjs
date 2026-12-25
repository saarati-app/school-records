'use strict';
// Native cancellation mirrors the sequential state to its exact raw record,
// retaining the original template, source bytes, number and previous snapshots.
const {inventory}=require('./legacy-inventory.cjs'),{rawScopeMatches}=require('./raw-semantic-scope.cjs'),{nativeRef}=require('./document-numbers.cjs');
const known=id=>typeof id==='string'&&/^v5-(?:meeting|native)-[a-f0-9]{64}$/.test(id);
const fail=message=>{throw Object.assign(Error(message),{status:409})};
async function lock(c,a,id){if(known(id))await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['native-cancellation:'+a.school,id]);}
async function numberFor(c,a,id){return (await c.query('SELECT creator,number::text FROM hani_document_numbers WHERE school=$1 AND reference=$2',[a.school,id])).rows[0];}
async function guardCreation(c,a,id){
 if(!known(id))return;
 if(!(await c.query("SELECT to_regclass('public.hani_legacy_stage') IS NOT NULL AS ready")).rows[0]?.ready)return;
 const prior=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0];
 if(rawScopeMatches(prior?.payload,a.id,id)?.row?.cancelled2026)fail('هذا السجل ملغى؛ أنشئ سجلًا جديدًا.');
}
function markRow(row,id,number,marker,sourceRecord){row.transactionNumber=String(number);row.cancelled2026={record:id,...marker,...(sourceRecord?{sourceRecord}:{})};}
async function linkedDuty(c,a,match,creator,marker,sourceRecord){
 if(match.kind!=='meetings'||!match.row.readyGroup4998)return;
 const duties=(match.root.duties||[]).filter(x=>x.meetingId===match.row.id&&x.readySlot4998);
 if(duties.length!==1)fail('لم يتطابق تكليف الملف المتكامل');
 const row=duties[0],ref=nativeRef({id:creator},'duties',String(row.id)),number=await numberFor(c,a,ref);
 if(!number||number.creator!==creator||row.transactionNumber&&String(row.transactionNumber)!==String(number.number)||row.cancelled2026||row.signature||row.sent4954||Object.keys(row.signatures4951||{}).length)fail('لم يتأكد رقم التكليف المتكامل');
 if((await c.query('SELECT 1 FROM hani_sign_records WHERE school=$1 AND id=$2',[a.school,ref])).rowCount)fail('التكليف مرتبط بمعاملة مستقلة؛ لم يلغ أي سجل');
 markRow(row,ref,number.number,marker,sourceRecord);
}
async function persist(c,a,prior,payload){
 const manifest=inventory(payload),json=JSON.stringify(payload);
 const changed=await c.query('UPDATE hani_legacy_stage SET revision=revision+1,payload=$2::jsonb,updated_by=$3,updated_at=now() WHERE school=$1 AND revision=$4 RETURNING revision',[a.school,json,a.id,prior.revision]);
 if(changed.rowCount!==1)fail('Native record revision changed');
 await c.query('INSERT INTO hani_legacy_stage_history(school,revision,payload,sha256,updated_by) VALUES($1,$2,$3::jsonb,$4,$5)',[a.school,changed.rows[0].revision,json,manifest.sha256,a.id]);
 return changed.rows[0].revision;
}
async function mark(c,a,r){
 if(!known(r.id)||!r.cancelled)return false;
 const number=await numberFor(c,a,r.id);
 if(!number||!r.transactionNumber||String(number.number)!==String(r.transactionNumber))fail('Native transaction identity unavailable');
 const prior=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[a.school])).rows[0];
 if(!prior)return false; // Central record can exist without a corresponding raw document.
 const payload=prior.payload,match=rawScopeMatches(payload,number.creator,r.id,undefined,r.transactionNumber);
 if(!match)return false;
 const marker={version:r.version,...r.cancelled};
 await linkedDuty(c,a,match,number.creator,marker,r.id);
 markRow(match.row,r.id,number.number,marker);
 await persist(c,a,prior,payload);
 return true;
}
// Explicit cancellation only for a numbered, exact, centrally synchronized
// unsigned native draft. Never remove a row or allocate a number on deletion.
async function cancelDraft(c,a,b,scope){
 if(!b||b.expectedAccount!==a.id||b.expectedSchool!==a.school||!['meetings','letters'].includes(b.kind)||typeof b.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(b.id)||!Number.isSafeInteger(b.revision)||b.revision<1||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||/[\u0000-\u001f\u007f]/.test(b.reason))fail('لم يتأكد مرجع المسودة');
 const ref=nativeRef(a,b.kind,b.id);await lock(c,a,ref);
 const prior=(await c.query('SELECT revision,payload FROM hani_legacy_stage WHERE school=$1 FOR UPDATE',[a.school])).rows[0];
 if(!prior||prior.revision!==b.revision)fail('تغيرت النسخة المركزية؛ أعد فتح الخيارات');
 const payload=prior.payload,number=await numberFor(c,a,ref),match=rawScopeMatches(payload,a.id,ref,[b.kind],number?.number),row=match?.row;
 if(!number||number.creator!==a.id||!row||match.root!==payload||String(row.transactionNumber)!==String(number.number)||row.cancelled2026||row.reissued2026||row.signature||row.sent4954||row.request4954||Object.keys(row.signatures4951||{}).length)fail('لا يمكن حذف هذه المسودة دون مرجع جديد مؤكد');
 if(b.kind==='meetings'&&!(row.review4991===true&&typeof row.readySlot4998==='string'&&Number.isInteger(row.period)&&Math.floor(row.period/2)+1===match.semester)||b.kind==='letters'&&!(row.centralLetterNumberRequired===true&&typeof row.centralLetterHash==='string'))fail('السجل القديم للعرض فقط؛ لم يتغير');
 if(scope){const ay=String(payload.year||'').replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x));if(scope.semester!==match.semester||scope.academicYear!==ay)fail('اختر الفصل الصحيح');await require('./academic-terms.cjs').lockCurrent(c,a,scope,row.date,row.date);}
 if((await c.query('SELECT 1 FROM hani_sign_records WHERE school=$1 AND id=$2 FOR SHARE',[a.school,ref])).rowCount)fail('أُصدر المستند للتوقيع؛ أعد فتح خياراته');
 const marker={version:0,by:a.id,at:new Date().toISOString(),reason:b.reason.trim(),draft:true};
 await linkedDuty(c,a,match,a.id,marker,ref);
 markRow(row,ref,number.number,marker);
 return {id:b.id,kind:b.kind,record:ref,revision:await persist(c,a,prior,payload),cancelled:true};
}
module.exports={known,lock,mark,guardCreation,cancelDraft};
