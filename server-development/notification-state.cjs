'use strict';
const {createHash}=require('node:crypto');
const informational=new Set(['message','period-absence','leave','period-followup-reply','authority-acting','authority-responsibility','authority-absence']);
const identity=x=>createHash('sha256').update(JSON.stringify([x.kind,x.id??null,x.slot??null,x.student??null,x.date??null,String(x.period??''),x.grade??null,x.section??null,x.teacher??null,x.parent??null,x.noticeId??null])).digest('hex');
const reference=x=>Object.fromEntries(Object.entries(x).filter(([k])=>['kind','id','slot','student','date','period','grade','section','teacher','parent','noticeId'].includes(k)));
const linked=(s,p)=>`EXISTS(SELECT 1 FROM hani_sign_parent_links l JOIN hani_sign_accounts a ON a.id=l.parent AND a.active AND a.school=l.school JOIN hani_sign_accounts s ON s.id=l.student AND s.active AND s.school=l.school AND s.role='student' WHERE l.school=$1 AND l.student=${s} AND l.parent=${p})`;
async function authority(c,a,x,periodReady){
  const q=async(sql,args=[])=> (await c.query(sql,[a.school,...args])).rows[0]?.state;
  const {kind,id,slot,student,date,period,grade,section,teacher,parent,noticeId}=x;
  // Historical receipts are retained, but a stale weekly-footer snapshot is not an active notification.
  if(['signature-request','signature-approval'].includes(kind)&&typeof id==='string'&&id.startsWith('clean-weekly-footer-')){const live=await c.query(`SELECT 1 FROM hani_sign_records r WHERE r.school=$1 AND r.id=$2 AND ${require('./record-lifecycle.cjs').currentWeeklyFooter}`,[a.school,id]);if(!live.rowCount)return;}
  switch(kind){
    case 'authority-absence': return a.role==='manager'&&(await c.query("SELECT to_regclass('public.hani_school_authority_grants') IS NOT NULL AS ready")).rows[0]?.ready===true&&q("SELECT 'completed' AS state FROM hani_school_authority_grants WHERE school=$1 AND id::text=$2 AND issuer=$3",[id,a.id]);
    case 'authority-acting': case 'authority-responsibility': {
      if(a.role!=='teacher'||(await c.query("SELECT to_regclass('public.hani_school_authority_grants') IS NOT NULL AS ready")).rows[0]?.ready!==true)return;
      // Only historical receipts for the same genuine grantee, school and mode.
      return q("SELECT 'completed' AS state FROM hani_school_authority_grants WHERE school=$1 AND id::text=$2 AND grantee=$3 AND mode=$4",[id,a.id,kind==='authority-acting'?'acting':'responsibility']);
    }
    case 'signature-request': return q(`SELECT CASE WHEN COALESCE(t->'ink','null'::jsonb) NOT IN ('null','false','""','0') THEN 'completed' WHEN (r.state->'cleanDocument'->>'completion'='all-signatures' AND COALESCE(r.state->'slots'->0->'ink','null'::jsonb)<>'null'::jsonb OR t->>'id'=(SELECT x->>'id' FROM jsonb_array_elements(r.state->'slots') WITH ORDINALITY z(x,n) WHERE COALESCE(x->'ink','null'::jsonb) IN ('null','false','""','0') ORDER BY n LIMIT 1)) AND COALESCE(r.state->'approval','null'::jsonb)='null' THEN 'pending' END AS state FROM hani_sign_records r CROSS JOIN LATERAL jsonb_array_elements(r.state->'slots') t WHERE r.school=$1 AND r.id=$2 AND NOT(r.state?'cancelled') AND NOT(r.state?'formalCancellation') AND NOT EXISTS(SELECT 1 FROM hani_sign_records f WHERE f.school=r.school AND f.state->'formalCancellation'->>'originalRecord'=r.id) AND (COALESCE(r.state->'cleanDocument'->>'kind','')<>'weekly' OR r.state->'cleanDocument'->>'published'='true') AND t->>'id'=$3 AND t->>'account'=$4 AND t->>'role'=$5 AND ($5<>'parent' OR ${linked("r.state->>'student'","$4")})`,[id,slot,a.id,a.role]);
    case 'signature-approval': return a.role==='manager'&&q("SELECT CASE WHEN COALESCE(state->'approval','null'::jsonb)<>'null' THEN 'completed' WHEN NOT EXISTS(SELECT 1 FROM jsonb_array_elements(state->'slots') t WHERE COALESCE(t->'ink','null'::jsonb) IN ('null','false','\"\"','0')) THEN 'pending' END AS state FROM hani_sign_records r WHERE school=$1 AND id=$2 AND NOT(state?'cancelled') AND NOT(r.state?'formalCancellation') AND NOT EXISTS(SELECT 1 FROM hani_sign_records f WHERE f.school=r.school AND f.state->'formalCancellation'->>'originalRecord'=r.id)",[id]);
    case 'message-review': return a.role==='manager'&&q("SELECT CASE WHEN status IN ('approved','rejected') THEN 'completed' WHEN status='pending' THEN 'pending' END AS state FROM hani_student_messages WHERE school=$1 AND id::text=$2",[id]);
    case 'message': return q(`SELECT 'informational' AS state FROM hani_student_messages m WHERE school=$1 AND id::text=$2 AND recipient=$3 AND status='approved' AND (${linked('m.student','m.sender')} OR ${linked('m.student','m.recipient')})`,[id,a.id]);
    case 'absence-review': return a.role==='manager'&&q(`SELECT CASE WHEN status IN ('approved','rejected') THEN 'completed' WHEN status='pending' AND ((COALESCE(d.state->>'dailyApprovalRequired','false')<>'true' AND d.state->>'dayDecision'='absent') OR (d.state->'dailyParentRelease'->>'parent'=r.parent AND ${await require('./student-day-closure.cjs').ready(c)?require('./student-day-closure.cjs').currentReleaseSql():'FALSE'})) THEN 'pending' END AS state FROM hani_absence_replies r JOIN hani_student_days d ON d.school=r.school AND d.day=r.day AND d.student=r.student WHERE r.school=$1 AND r.student=$2 AND r.day::text=$3 AND r.parent=$4 AND ${linked('r.student','r.parent')}`,[student,date,parent]);
    case 'attendance-review': return a.role==='manager'&&q("SELECT CASE WHEN t->>'parentReleased'='true' OR t->>'parentDecision'='internal' THEN 'completed' WHEN COALESCE(d.state->>'dailyApprovalRequired','false')<>'true' AND ((COALESCE(d.state->>'dayDecision','')='' AND t->>'status' IN ('present','absent')) OR (t->'followup' IS NOT NULL AND t->'followup'<>'null')) THEN 'pending' END AS state FROM hani_student_days d JOIN hani_sign_accounts s ON s.id=d.student AND s.school=d.school AND s.active AND s.role='student' CROSS JOIN LATERAL jsonb_array_elements(d.state->'slots') t WHERE d.school=$1 AND d.student=$2 AND d.day::text=$3 AND t->>'period'=$4",[student,date,String(period)]);
    case 'period-absence': case 'leave': return a.role==='parent'&&q(`SELECT 'informational' AS state FROM hani_student_days d WHERE d.school=$1 AND d.student=$2 AND d.day::text=$3 AND ${linked('d.student','$4')} AND (($5='leave' AND COALESCE(d.state->>'dailyApprovalRequired','false')<>'true' AND d.state->'leave' IS NOT NULL AND d.state->'leave'<>'null'::jsonb) OR ($5='period-absence' AND COALESCE(d.state->>'dayDecision','')<>'absent' AND EXISTS(SELECT 1 FROM jsonb_array_elements(d.state->'slots') t WHERE t->>'period'=$6 AND t->>'status'='absent' AND t->>'parentReleased'='true')))`,[student,date,a.id,kind,String(period??'')]);
    case 'daily-absence': case 'day-inquiry': return a.role==='parent'&&q(`SELECT CASE WHEN EXISTS(SELECT 1 FROM hani_absence_replies r WHERE r.school=d.school AND r.student=d.student AND r.day=d.day AND r.parent=$4 AND r.submitted_at IS NOT NULL AND r.status IN ('pending','approved','rejected')) THEN 'completed' ELSE 'pending' END AS state FROM hani_student_days d WHERE d.school=$1 AND d.student=$2 AND d.day::text=$3 AND (($5='daily-absence' AND d.state->'dailyParentRelease'->>'parent'=$4 AND ${await require('./student-day-closure.cjs').ready(c)?require('./student-day-closure.cjs').currentReleaseSql():'FALSE'}) OR ($5='day-inquiry' AND COALESCE(d.state->>'dailyApprovalRequired','false')<>'true' AND d.state->>'dayDecision'='absent')) AND ${linked('d.student','$4')}`,[student,date,a.id,kind]);
    case 'period-missing-submission': return periodReady&&(a.role==='manager'||a.role==='teacher'&&teacher===a.id)&&q("SELECT CASE WHEN x.submitted_at IS NOT NULL THEN 'completed' WHEN x.noticed_at IS NOT NULL OR x.reminded_at IS NOT NULL THEN 'pending' END AS state FROM hani_student_period_alerts x JOIN hani_sign_accounts t ON t.id=x.teacher AND t.active AND t.school=x.school AND t.role='teacher' WHERE x.school=$1 AND x.day::text=$2 AND x.grade=$3 AND x.section=$4 AND x.period=$5 AND x.teacher=$6",[date,grade,section,period,teacher]);
    case 'period-followup-review': case 'period-followup-reply-review': case 'period-followup-notice': case 'period-followup-reply':
      if(!periodReady)return;
      if(kind.endsWith('review')&&a.role==='manager')return q("SELECT CASE WHEN ($3='period-followup-review' AND status='submitted') OR ($3='period-followup-reply-review' AND status='replied') THEN 'pending' WHEN ($3='period-followup-review' AND status IN ('internal','parent-notified','replied','forwarded')) OR ($3='period-followup-reply-review' AND status='forwarded') THEN 'completed' END AS state FROM hani_student_period_work WHERE school=$1 AND id::text=$2 AND kind='educational'",[noticeId,kind]);
      if(kind==='period-followup-notice'&&a.role==='parent')return q(`SELECT CASE WHEN status='parent-notified' THEN 'pending' WHEN status IN ('replied','forwarded') THEN 'completed' END AS state FROM hani_student_period_work w WHERE school=$1 AND id::text=$2 AND kind='educational' AND parent=$3 AND ${linked('w.student','$3')}`,[noticeId,a.id]);
      if(kind==='period-followup-reply'&&a.role==='teacher')return q("SELECT 'informational' AS state FROM hani_student_period_work WHERE school=$1 AND id::text=$2 AND kind='educational' AND teacher=$3 AND status='forwarded'",[noticeId,a.id]);return;
    default:return;
  }
}
async function timeline(c,a,items,{opened=null,periodReady=false,summary=false,inScope=()=>true}={}){
  const ready=(await c.query("SELECT to_regclass('public.hani_notification_receipts') IS NOT NULL AS ready")).rows[0]?.ready===true;
  if(!ready){if(opened)throw Object.assign(Error('Notification receipts unavailable'),{status:503});return {stateAvailable:false,items,unfinishedCount:items.length};}
  const scope=[a.school,a.id,a.role],current=new Map(items.map(x=>[identity(x),x]));
  const entries=[...current].map(([notification_id,x])=>({notification_id,item:reference(x)}));
  if(entries.length)await c.query(`INSERT INTO hani_notification_receipts(school,account,role,notification_id,item) SELECT $1,$2,$3,j.notification_id,j.item FROM jsonb_to_recordset($4::jsonb) AS j(notification_id text,item jsonb) ON CONFLICT DO NOTHING`,[...scope,JSON.stringify(entries)]);
  const columns='notification_id,item,opened_at,completed_at,observed_at', scoped='school=$1 AND account=$2 AND role=$3', pending='(completed_at IS NULL OR notification_id=ANY($4::text[]))';
  const recent=summary&&!opened?'':` UNION ALL (SELECT ${columns} FROM hani_notification_receipts WHERE ${scoped} AND NOT ${pending} ORDER BY completed_at DESC LIMIT 100)`;
  const history=(await c.query(`SELECT * FROM (SELECT ${columns} FROM hani_notification_receipts WHERE ${scoped} AND ${pending}${recent}) z ORDER BY observed_at DESC`,[...scope,[...current.keys()]])).rows;
  const completeIds=[],reopenIds=[];
  const rows=[];
  for(const h of history){
    const currentItem=current.get(h.notification_id),x=currentItem||h.item;if(!inScope(x))continue;
    const evidence=(!currentItem||x.kind==='day-inquiry'||x.kind==='daily-absence')?await authority(c,a,x,periodReady):null;
    if(!currentItem&&!evidence)continue;
    const info=informational.has(x.kind),completed=evidence==='completed'||info&&!!h.opened_at;
    // A fresh, authorized reminder revives the same actionable notification.
    // Keep its stable identity and any completed history; do not create duplicates.
    if(currentItem&&x.remindedAt&&!completed&&h.opened_at&&new Date(x.remindedAt)>new Date(h.opened_at)){
      // The production app can UPDATE opened_at/completed_at only. The initial
      // observed_at is immutable; compare against the actual opening instead.
      const reset=await c.query('UPDATE hani_notification_receipts SET opened_at=NULL WHERE school=$1 AND account=$2 AND role=$3 AND notification_id=$4 AND opened_at < $5',[...scope,h.notification_id,x.remindedAt]);
      if(reset.rowCount)h.opened_at=null;
    }
    if(opened===h.notification_id){
      await c.query('UPDATE hani_notification_receipts SET opened_at=COALESCE(opened_at,now()) WHERE school=$1 AND account=$2 AND role=$3 AND notification_id=$4',[...scope,opened]);
      h.opened_at=true;
    }
    const done=completed||info&&!!h.opened_at,display={...x,notificationId:h.notification_id,current:!!currentItem,state:done?'completed':h.opened_at?'pending':'new',actionRequired:!info};
    if(done&&!h.completed_at)completeIds.push(h.notification_id);if(!done&&h.completed_at)reopenIds.push(h.notification_id);
    delete display.parent;rows.push(display);
  }
  if(completeIds.length)await c.query('UPDATE hani_notification_receipts SET completed_at=now() WHERE school=$1 AND account=$2 AND role=$3 AND notification_id=ANY($4::text[]) AND completed_at IS NULL',[...scope,completeIds]);
  if(reopenIds.length)await c.query('UPDATE hani_notification_receipts SET completed_at=NULL WHERE school=$1 AND account=$2 AND role=$3 AND notification_id=ANY($4::text[])',[...scope,reopenIds]);
  if(opened&&!rows.some(x=>x.notificationId===opened))throw Object.assign(Error('Notification not found'),{status:404});
  rows.sort((x,y)=>Number(x.state==='completed')-Number(y.state==='completed'));
  return {stateAvailable:true,items:rows,unfinishedCount:rows.filter(x=>x.state!=='completed').length,newCount:rows.filter(x=>x.state==='new').length};
}
module.exports={timeline,identity};
