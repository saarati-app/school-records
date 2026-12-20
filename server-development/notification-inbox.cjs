'use strict';
// Identity numbers are not needed by the inbox. Preserve opaque account keys,
 // but never expose an identifier shaped like a national ID in notification payloads.
function notificationIdentity(item){
  if(typeof item.student!=='string')return item;
  const digits=item.student.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c>='۰'?0x06f0:0x0660))).replace(/[\s-]/g,'');
  if(!/^[0-9]{10}$/.test(digits))return item;
  const {student,...safe}=item;
  return {...safe,studentLabel:'الطالب'};
}
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(pool){return {async summary(session){const response=await this.list(session);return {count:response.items.filter(item=>item.kind!=='message'||item.seen_at==null).length,channel:'internal',externalDelivery:false}},async list(session){const c=await pool.connect();try{await c.query('BEGIN');const q=await c.query('SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true FOR SHARE',[session.id]);if(!q.rowCount)fail(401,'Unauthorized');const a=q.rows[0];if(!['manager','teacher','parent'].includes(a.role))fail(403,'Forbidden');const messages=(await c.query("SELECT m.id,m.student,m.day::text AS date,m.period,m.status,m.seen_at FROM hani_student_messages m WHERE m.school=$1 AND (($2='manager' AND m.status='pending') OR (m.recipient=$3 AND m.status='approved' AND EXISTS(SELECT 1 FROM hani_sign_parent_links l JOIN hani_sign_accounts p ON p.id=l.parent AND p.active=true AND p.school=l.school WHERE l.school=m.school AND l.student=m.student AND l.parent IN(m.sender,m.recipient)))) ORDER BY m.created_at DESC LIMIT 200",[a.school,a.role,a.id])).rows.map(m=>({kind:a.role==='manager'?'message-review':'message',...m}));let replies=[];if(a.role==='manager')replies=(await c.query("SELECT r.student,r.day::text AS date,r.status FROM hani_absence_replies r JOIN hani_sign_parent_links l ON l.school=r.school AND l.student=r.student AND l.parent=r.parent JOIN hani_sign_accounts p ON p.id=l.parent AND p.active=true AND p.school=l.school JOIN hani_sign_accounts s ON s.id=r.student AND s.school=r.school AND s.active=true AND s.role='student' JOIN hani_student_days d ON d.school=r.school AND d.student=r.student AND d.day=r.day WHERE r.school=$1 AND r.status='pending' AND p.role='parent' AND d.state->>'dayDecision'='absent' ORDER BY r.submitted_at DESC,r.student,r.parent LIMIT 200",[a.school])).rows.map(r=>({kind:'absence-review',...r}));let alerts=[];if(a.role==='parent')alerts=(await c.query("SELECT e.student,e.day::text AS date,e.kind,e.payload->>'period' AS period,e.created_at FROM hani_student_events e JOIN hani_sign_parent_links l ON l.school=e.school AND l.student=e.student AND l.parent=$2 JOIN hani_sign_accounts s ON s.id=e.student AND s.school=e.school AND s.active=true AND s.role='student' JOIN hani_student_days d ON d.school=e.school AND d.student=e.student AND d.day=e.day WHERE e.school=$1 AND ((e.kind='day-inquiry' AND d.state->>'dayDecision'='absent') OR (e.kind='leave' AND d.state->'leave' IS NOT NULL AND d.state->'leave'<>'null'::jsonb) OR (e.kind='period-absence' AND COALESCE(d.state->>'dayDecision','')<>'absent' AND EXISTS(SELECT 1 FROM jsonb_array_elements(d.state->'slots') p WHERE p->>'period'=e.payload->>'period' AND p->>'status'='absent'))) ORDER BY e.created_at DESC LIMIT 200",[a.school,a.id])).rows;const signing=a.role==='parent'?[]:(await c.query(`SELECT r.id, CASE WHEN next_slot.slot IS NULL THEN 'signature-approval' ELSE 'signature-request' END AS kind FROM hani_sign_records r LEFT JOIN LATERAL ( SELECT slot FROM jsonb_array_elements(r.state->'slots') WITH ORDINALITY AS s(slot, ordinal) WHERE COALESCE(slot->'ink','null'::jsonb) IN ('null'::jsonb,'false'::jsonb,'""'::jsonb,'0'::jsonb) ORDER BY ordinal LIMIT 1 ) AS next_slot ON TRUE WHERE r.school=$1 AND COALESCE(r.state->'approval','null'::jsonb)='null'::jsonb AND (
   (next_slot.slot->>'account'=$2 AND next_slot.slot->>'role'=$3)
   OR ($3='manager' AND next_slot.slot IS NOT NULL
       AND NOT (r.state ? 'paperAttendance') AND NOT (r.state ? 'appreciation')
       AND NOT ((r.state ? 'accountability') AND next_slot.slot->>'role'='teacher')
       AND next_slot.slot->'delegation'->>'account'=$2
       AND next_slot.slot->'delegation'->>'authorizedBy'=next_slot.slot->>'account')
   OR ($3='manager' AND next_slot.slot IS NULL AND
       (NOT (r.state ? 'paperAttendance') OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(r.state->'slots') AS pm(slot)
           WHERE pm.slot->>'id'='manager' AND pm.slot->>'role'='manager'
             AND pm.slot->>'account'=$2 AND pm.slot->>'signedBy'=$2))
         AND (NOT (r.state ? 'appreciation') OR
         (r.state->'appreciation'->>'issuer'=$2 AND r.state->'slots'->0->>'signedBy'=$2)))
 ) ORDER BY r.id LIMIT 500`,[a.school,a.id,a.role])).rows;await c.query('COMMIT');return {channel:'internal',externalDelivery:false,items:[...signing,...messages,...replies,...alerts].map(notificationIdentity)}}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}}}
module.exports={open};
