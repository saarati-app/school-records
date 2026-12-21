'use strict';
// Aggregate-only owner data. The project-owner dashboard enforces the private
// owner grant before and after calling this module. Never expose row metadata.
const SQL=`
 WITH anchor AS (
   SELECT (statement_timestamp() AT TIME ZONE 'Asia/Riyadh')::date AS day
 ), roster AS (
   SELECT id,role FROM hani_sign_accounts WHERE school=$1 AND active
 ), student_days AS (
   SELECT d.state FROM hani_student_days d JOIN roster r ON r.id=d.student AND r.role='student'
   WHERE d.school=$1 AND d.day=(SELECT day FROM anchor)
 ), student_slots AS (
   SELECT d.state,s.slot FROM student_days d
   CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.state->'slots')='array' THEN d.state->'slots' ELSE '[]'::jsonb END) s(slot)
 ), coverage AS (
   SELECT DISTINCT state->'profile'->>'grade',state->'profile'->>'section',
     slot->>'period',slot->'waiting'->>'reference'
   FROM student_slots WHERE COALESCE(slot->'waiting'->>'reference','')<>''
 ), parent_replies AS (
   SELECT f.status FROM hani_absence_replies f
   JOIN roster p ON p.id=f.parent AND p.role='parent'
   JOIN roster s ON s.id=f.student AND s.role='student'
   JOIN hani_sign_parent_links l ON l.school=f.school AND l.student=f.student AND l.parent=f.parent
   JOIN hani_student_days d ON d.school=f.school AND d.student=f.student AND d.day=f.day
   WHERE f.school=$1 AND f.day=(SELECT day FROM anchor) AND d.state->>'dayDecision'='absent'
 ), staff_today AS (
   SELECT kind FROM hani_staff_ledger WHERE school=$1
   AND (SELECT day FROM anchor) BETWEEN from_day AND to_day
 ), signatures AS (
   SELECT r.state,CASE
     WHEN jsonb_typeof(r.state->'approval')='object' THEN 'approved'
     WHEN jsonb_typeof(r.state->'slots') IS DISTINCT FROM 'array' THEN 'unclassified'
     WHEN jsonb_array_length(r.state->'slots')=0 THEN 'unclassified'
     WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(r.state->'slots') s(slot)
                  WHERE COALESCE(s.slot->'ink','null'::jsonb) IN ('null','false','""','0'))
          THEN 'awaitingSignature'
     ELSE 'awaitingApproval'
   END AS phase,
   EXISTS(SELECT 1 FROM hani_sign_pdf_archive f WHERE f.record=r.id AND f.version=r.version) AS current_pdf
   FROM hani_sign_records r WHERE r.school=$1
 ), paper AS (
   SELECT state,phase FROM signatures
   WHERE state->'paperAttendance'->>'date'=(SELECT day::text FROM anchor)
 )
 SELECT jsonb_build_object(
   'schema',1,'source','postgresql','status','verified',
   'schoolDay',(SELECT day::text FROM anchor),
   'checkedAt',to_char(statement_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
   'roster',(SELECT jsonb_build_object(
     'activeTeachers',count(*) FILTER(WHERE role='teacher'),
     'activeManagers',count(*) FILTER(WHERE role='manager'),
     'activeParents',count(*) FILTER(WHERE role='parent'),
     'activeStudents',count(*) FILTER(WHERE role='student'),
     'profiledStudents',(SELECT count(*) FROM hani_student_profiles p
        JOIN roster s ON s.id=p.student AND s.role='student' WHERE p.school=$1)) FROM roster),
   'today',jsonb_build_object(
     'classesWithApprovedTimetable',(SELECT count(DISTINCT (grade,section)) FROM hani_class_timetable
        WHERE school=$1 AND effective<=(SELECT day FROM anchor)
        AND weekday=extract(dow FROM (SELECT day FROM anchor))),
     'attendance',(SELECT jsonb_build_object(
        'studentDays',(SELECT count(*) FROM student_days),
        'fullDayAbsence',(SELECT count(*) FROM student_days WHERE state->>'dayDecision'='absent'),
        'leaveDays',(SELECT count(*) FROM student_days WHERE jsonb_typeof(state->'leave')='object'),
        'periodsScheduled',count(*),
        'periodsRecorded',count(*) FILTER(WHERE slot->>'status' IN ('present','absent','excused-leave','partial')),
        'periodsPresent',count(*) FILTER(WHERE slot->>'status'='present'),
        'periodsAbsent',count(*) FILTER(WHERE slot->>'status'='absent'),
        'periodsExcusedLeave',count(*) FILTER(WHERE slot->>'status'='excused-leave'),
        'periodsPartial',count(*) FILTER(WHERE slot->>'status'='partial'),
        'periodsUnrecorded',count(*) FILTER(WHERE slot->>'status'='unrecorded'),
        'coveredClassPeriods',(SELECT count(*) FROM coverage)) FROM student_slots),
     'guardianReplies',(SELECT jsonb_build_object(
        'seenWithoutReply',count(*) FILTER(WHERE status='seen'),
        'pending',count(*) FILTER(WHERE status='pending'),
        'approved',count(*) FILTER(WHERE status='approved'),
        'rejected',count(*) FILTER(WHERE status='rejected')) FROM parent_replies),
     'staffLedger',(SELECT jsonb_build_object(
        'absenceEntries',count(*) FILTER(WHERE kind='absence'),
        'lateEntries',count(*) FILTER(WHERE kind='late'),
        'leaveEntries',count(*) FILTER(WHERE kind='early-leave'),
        'accountabilityEntries',count(*) FILTER(WHERE kind='accountability')) FROM staff_today),
     'paperAttendance',(SELECT jsonb_build_object(
        'records',count(*),
        'arrivalRecorded',count(*) FILTER(WHERE state->'paperAttendance'->>'arrival' IS NOT NULL),
        'departureRecorded',count(*) FILTER(WHERE state->'paperAttendance'->>'departure' IS NOT NULL),
        'approved',count(*) FILTER(WHERE phase='approved')) FROM paper)),
   'centralSigning',(SELECT jsonb_build_object(
      'records',count(*),
      'awaitingSignature',count(*) FILTER(WHERE phase='awaitingSignature'),
      'awaitingApproval',count(*) FILTER(WHERE phase='awaitingApproval'),
      'approved',count(*) FILTER(WHERE phase='approved'),
      'approvedWithCurrentPdf',count(*) FILTER(WHERE phase='approved' AND current_pdf),
      'unclassified',count(*) FILTER(WHERE phase='unclassified')) FROM signatures)
 ) AS metrics`;

async function read(pool,school){
 try{
   const {rows}=await pool.query(SQL,[school]);
   const metrics=rows?.[0]?.metrics;
   if(metrics?.schema===1&&metrics.source==='postgresql'&&metrics.status==='verified')return metrics;
 }catch{}
 return {schema:1,source:'postgresql',status:'unavailable',schoolDay:null,checkedAt:null,roster:null,today:null,centralSigning:null};
}
module.exports={read};
