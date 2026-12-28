'use strict';
// Common transactional boundary for every in-place correction. The record
// family still owns its validation, signer plan, archival snapshot and any
// factual dependencies. Never reset record visibility or notification identity
// when a new signed revision replaces an existing version.
const accessKeys=['supervisorVisibility','readGrants','supervisorExclusions'];
async function prepareReissue(c,previous,next){
 if(!previous||!next||previous.id!==next.id||previous.school!==next.school||next.version<=previous.version||previous.cancelled||next.cancelled)throw Object.assign(Error('Invalid record correction transition'),{status:409});
 for(const key of accessKeys){if(Object.hasOwn(previous,key))next[key]=structuredClone(previous[key]);else delete next[key];}
 const ready=(await c.query("SELECT to_regclass('public.hani_notification_receipts') IS NOT NULL AS ready")).rows[0]?.ready===true;
 if(ready){
  // Production grants UPDATE for opened_at/completed_at only. observed_at,
  // notification ID and receipt item are immutable. The authoritative current
  // signer query decides who gets the renewed request; never create a second
  // receipt or expose a future/non-assigned signature.
  await c.query("UPDATE hani_notification_receipts SET opened_at=NULL,completed_at=NULL WHERE school=$1 AND item->>'id'=$2 AND item->>'kind' IN ('signature-request','signature-approval')",[previous.school,previous.id]);
 }
 return next;
}
// Existing canonical weekly-footer dependency predicate (table alias r).
// A signed aggregate is an immutable historical document; its active
// projection is valid only while every exact underlying signed row remains current.
const currentWeeklyFooter=`(COALESCE(r.state->'cleanDocument'->>'kind','')<>'weekly-footer' OR (jsonb_array_length(COALESCE(r.state->'cleanDocument'->'fields'->'rows','[]'::jsonb))>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.state->'cleanDocument'->'fields'->'rows') x WHERE NOT EXISTS(SELECT 1 FROM hani_sign_records w WHERE w.school=r.school AND w.id=x->>'id' AND w.version::text=x->>'version' AND NOT(w.state?'cancelled') AND COALESCE(w.state->'approval','null'::jsonb)<>'null'::jsonb AND w.state->'cleanDocument'->>'kind'='weekly' AND w.state->'cleanDocument'->'fields'->>'teacher'=r.state->'cleanDocument'->'fields'->>'teacher' AND w.state->'academicScope'=r.state->'academicScope'))))`;
async function assertCurrentFooter(c,r){
 if(r.cleanDocument?.kind!=='weekly-footer')return;
 // Fence every included source row until the signature transaction commits.
 // A concurrent correction cannot pass between the dependency check and signing.
 const rows=r.cleanDocument.fields?.rows;if(!Array.isArray(rows)||!rows.length||rows.length>300||rows.some(x=>typeof x?.id!=='string'))throw Object.assign(Error('تغيرت مراجع السجل التراكمي.'),{status:409});
 await c.query('SELECT id FROM hani_sign_records WHERE school=$1 AND id=ANY($2::text[]) ORDER BY id FOR SHARE',[r.school,[...new Set(rows.map(x=>x.id))]]);
 const live=(await c.query(`SELECT 1 FROM hani_sign_records r WHERE r.school=$1 AND r.id=$2 AND r.version=$3 AND ${currentWeeklyFooter}`,[r.school,r.id,r.version])).rowCount===1;
 if(!live)throw Object.assign(Error('تغيرت إحدى المتابعات؛ أنشئ نسخة تراكمية جديدة قبل الاعتماد.'),{status:409});
}
module.exports={prepareReissue,currentWeeklyFooter,assertCurrentFooter};
