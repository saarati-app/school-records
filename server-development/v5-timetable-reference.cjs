'use strict';
// Only the timetable's validated data is persisted; never execute imported HTML.
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const safe=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[<>"'&\x00-\x1f\x7f]/.test(v);
const color=v=>typeof v==='string'&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
const time=v=>typeof v==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);
const min=v=>Number(v.slice(0,2))*60+Number(v.slice(3));
const assignableSubject=v=>['رياضيات','الرياضيات','لغتي','لغتي الجميلة','لغة عربية','اللغة العربية','علوم','العلوم'].includes(String(v||'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/\s+/g,' ').trim());
function normalize(input,accounts){
 if(!input||input.schema!=='hani-timetable-preparation-v2'||!Array.isArray(input.days)||input.days.length!==5||!Array.isArray(input.periods)||input.periods.length!==9||!Array.isArray(input.grades)||input.grades.length<1||input.grades.length>6||!input.subjects||typeof input.subjects!=='object')fail(400,'صيغة الجدول غير صحيحة');
 const days=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس'],ar=v=>String(v).replace(/[أإآ]/g,'ا');
 if(input.days.some((d,i)=>ar(d)!==ar(days[i])))fail(400,'أيام الجدول غير صحيحة');
 const subjects={};for(const [k,v] of Object.entries(input.subjects)){
  if(!/^[A-Z0-9]{1,8}$/.test(k)||!safe(v?.name,160)||!safe(v?.short,24)||!color(v?.color)||!color(v?.ink))fail(400,'مادة غير صحيحة');
  subjects[k]={name:v.name,short:v.short,color:v.color,ink:v.ink};
 }
 if(!Object.keys(subjects).length||Object.keys(subjects).length>35)fail(400,'المواد غير صحيحة');
 let last=-1,n=0,assembly=0,rest=0;
 const periods=input.periods.map((p,i)=>{
  if(!p||p.slot!==i+1||!['lesson','assembly','break'].includes(p.kind)||!safe(p.label,40)||!time(p.start)||!time(p.end)||min(p.start)<last||min(p.end)<=min(p.start))fail(400,'أوقات الحصص غير صحيحة');
  last=min(p.end);if(p.kind==='lesson'){if(p.period!==++n||n>7)fail(400,'أرقام الحصص غير صحيحة');}else{if(p.period!==null)fail(400,'الطابور والفسحة ليسا حصصًا');if(p.kind==='assembly')assembly++;else rest++;}
  return {slot:i+1,period:p.period,kind:p.kind,label:p.label,start:p.start,end:p.end};
 });
 if(n!==7||assembly!==1||rest!==1||periods[0].kind!=='assembly')fail(400,'توقيت الجدول غير صحيح');
 const seen=new Set(),grades=input.grades.map(g=>{
  if(!g||!Number.isInteger(g.grade)||g.grade<1||g.grade>6||seen.has(g.grade)||!safe(g.label,60)||!Array.isArray(g.lessons)||g.lessons.length!==5)fail(400,'الصف غير صحيح');seen.add(g.grade);
  return {grade:g.grade,label:g.label,lessons:g.lessons.map(row=>{if(!Array.isArray(row)||row.length!==periods.length)fail(400,'صف الحصص غير مطابق');return row.map((k,i)=>{if(k!==null&&(periods[i].kind!=='lesson'||!Object.hasOwn(subjects,k)))fail(400,'مادة غير صحيحة');return k;});})};
 });
 const validAccounts=new Set(accounts.map(a=>a.id)),seenAssignment=new Set(),assignments=[];
 if(input.assignments!==undefined&&!Array.isArray(input.assignments))fail(400,'تكليفات غير صالحة');
 for(const a of input.assignments||[]){
  const group=grades.find(g=>g.grade===a?.grade),pair=a?.grade+':'+a?.key;
  if(!a||!validAccounts.has(a.account)||!group||!group.lessons.some(row=>row.includes(a.key))||seenAssignment.has(pair))fail(400,'تكليف غير صحيح أو مكرر');
  seenAssignment.add(pair);assignments.push({account:a.account,grade:a.grade,key:a.key});
 }
 for(const account of accounts){
  const assignmentsFor=assignments.filter(a=>a.account===account.id);let count=0;
  for(let day=0;day<5;day++)for(let i=0;i<periods.length;i++){
   if(periods[i].kind!=='lesson')continue;
   const keys=new Set(grades.flatMap(g=>assignmentsFor.some(a=>a.grade===g.grade&&a.key===g.lessons[day][i])?[g.lessons[day][i]]:[]));
   if(keys.size>1)fail(409,'تعارض في إسناد المعلم خلال نفس الحصة؛ راجع تكليفه');
   if(keys.size)count++;
  }
  if(account.role==='teacher'&&count>24)fail(409,'نصاب المعلم يتجاوز ٢٤ حصة؛ راجع التكليف');
 }
 let originalPdf;
 if(input.originalPdf!==undefined&&input.originalPdf!==null){
  if(typeof input.originalPdf!=='string'||input.originalPdf.length>1600000)fail(413,'ملف PDF المرجعي كبير');
  const raw=Buffer.from(input.originalPdf,'base64');if(raw.length>1200000||raw.subarray(0,5).toString()!=='%PDF-'||raw.toString('base64')!==input.originalPdf)fail(400,'ملف PDF المرجعي غير صحيح');
  originalPdf=input.originalPdf;
 }
 return {schema:input.schema,days,periods,subjects,grades,assignments,...(originalPdf?{originalPdf}:{})};
}
function teacherView(reference,account){
 if(!reference)return null;const assignments=reference.assignments.filter(a=>a.account===account);
 const ownKeys=new Set(assignments.map(a=>a.key)),{originalPdf,subjects,...visible}=reference;
 const ownSubjects=Object.fromEntries(Object.entries(subjects).filter(([key])=>ownKeys.has(key)));
 return {...visible,subjects:ownSubjects,grades:reference.grades.filter(g=>assignments.some(a=>a.grade===g.grade)).map(g=>({...g,lessons:g.lessons.map(row=>row.map(k=>assignments.some(a=>a.grade===g.grade&&a.key===k)?k:null))})),assignments};
}
// Deterministic, distinct colors for the entire current school roster, shared by
// owner and teacher projections. The immutable account ID, never a name, is the key.
function teacherColors(accounts){
 const palette=['#b9dcf6','#c8e9c1','#ffedab','#edc3f2','#f8c6bd','#b8e4df','#f5d3a5','#d2d3f7','#c9e5a6','#f6c3d7','#b6e4f4','#d5bce8','#e5d4ac','#b8d6c7','#f5e2bb','#c6dff1','#dfc1cb','#d2e4ef','#d3cfe9','#e4e8aa','#fac4a7','#bcd5a4','#b9c3ef','#edd2e2'];
 const result=new Map(),used=new Set();
 for(const a of [...accounts].sort((a,b)=>a.id.localeCompare(b.id))){
  let n=2166136261;for(const c of a.id){n^=c.codePointAt(0);n=Math.imul(n,16777619);}
  let index=(n>>>0)%palette.length,tries=0;while(used.has(index)&&tries<palette.length){index=(index+1)%palette.length;tries++;}
  if(tries<palette.length){used.add(index);result.set(a.id,palette[index]);}
  else{const hue=((n>>>0)+result.size*137.508)%360;result.set(a.id,'hsl('+hue.toFixed(2)+' 65% 83%)');}
 }
 return result;
}
module.exports={normalize,teacherView,teacherColors,assignableSubject};

// Only a completely untouched, automatically/manually prepared blank day
// can be replaced with its actual timetable. Recorded marks, workflow replies,
// waiting assignments and official archives remain immutable.
const sameSlotSchedule=(a,b)=>JSON.stringify((a||[]).map(p=>[p.period,p.start,p.end,p.subject||'',p.teacher||null]))===JSON.stringify(b.map(p=>[p.period,p.start,p.end,p.subject||'',p.teacher||null]));
async function planEmptyPreparedRebase(c,actor,row,periods,archiveReady,workflowReady){
 const old=row.state,pristineRoot=new Set(['student','date','slots','leave','dayDecision','profile','dailyApprovalRequired']),pristineSlot=new Set(['period','start','end','subject','teacher','status','scheduleVacancy']);
 if(!old||!Array.isArray(old.slots)||old.student!==row.student||old.date!==row.day||old.leave!==null||old.dayDecision!==null||Object.keys(old).some(k=>!pristineRoot.has(k))||old.slots.some(p=>p.status!=='unrecorded'||Object.keys(p).some(k=>!pristineSlot.has(k))))fail(409,'يوجد حضور أو إجراء مسجل في فترة السريان؛ اختر تاريخًا لاحقًا لحماية السجلات.');
 const audit=(await c.query('SELECT action,version FROM hani_student_audit WHERE school=$1 AND student=$2 AND day=$3 ORDER BY id',[actor.school,row.student,row.day])).rows;
 if(!audit.length||audit.some(x=>!['prepare','prepare-automatic','timetable-prepare-rebase'].includes(x.action))||Number(audit.at(-1).version)!==Number(row.version))fail(409,'توجد تعديلات أو إجراءات سابقة في كشف الطلاب؛ لم يُستبدل الكشف.');
 const linked=(await c.query('SELECT EXISTS(SELECT 1 FROM hani_student_events WHERE school=$1 AND student=$2 AND day=$3) OR EXISTS(SELECT 1 FROM hani_student_messages WHERE school=$1 AND student=$2 AND day=$3) OR EXISTS(SELECT 1 FROM hani_absence_replies WHERE school=$1 AND student=$2 AND day=$3) AS present',[actor.school,row.student,row.day])).rows[0]?.present;
 if(linked||archiveReady&&await require('./student-day-closure.cjs').current(c,actor,row.day))fail(409,'يوجد سجل أو إفادة أو أرشيف محفوظ لهذا اليوم؛ لم يُستبدل الكشف.');
 if(workflowReady){
  const work=(await c.query('SELECT 1 FROM hani_student_period_work WHERE school=$1 AND student=$2 AND day=$3 LIMIT 1',[actor.school,row.student,row.day])).rowCount;
  const changed=[...new Set([...old.slots.map(p=>p.period),...periods.map(p=>p.period)])].filter(n=>{const p=old.slots.find(x=>x.period===n),q=periods.find(x=>x.period===n);return !p||!q||!sameSlotSchedule([p],[q])});
  const alerts=(await c.query('SELECT 1 FROM hani_student_period_alerts WHERE school=$1 AND day=$2 AND grade=$3 AND section=$4 AND period=ANY($5::int[]) LIMIT 1',[actor.school,row.day,Number(old.profile.grade),old.profile.section,changed])).rowCount;
  if(work||alerts)fail(409,'توجد متابعة أو تنبيهات مرتبطة بالحصص المعدلة؛ حدد تاريخًا لاحقًا.');
 }
 const fresh=require('./student-attendance.cjs').dayRecord(row.student,row.day,periods);
 fresh.slots=fresh.slots.map(p=>p.teacher===null&&assignableSubject(p.subject)?{...p,scheduleVacancy:true}:p);
 return {...row,state:{...old,slots:fresh.slots},version:Number(row.version)};
}
// Publish an explicitly confirmed week as a new canonical revision, without
// overwriting historical attendance, any previously approved revision, or
// assignments for a different school.
async function publishWeek(c,actor,reference,sections,effective,{allowCoreVacancies=false,retireSections=[]}={}){
 const {dayRecord}=require('./student-attendance.cjs'),{findConflict}=require('./timetable-conflicts.cjs');
 if(typeof effective!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(effective)||!Number.isFinite(Date.parse(effective+'T00:00:00Z'))||new Date(effective+'T00:00:00Z').toISOString().slice(0,10)!==effective)fail(400,'حدد تاريخ سريان صحيحًا');
 const groups=reference.grades.map(g=>{
  const section=sections?.[String(g.grade)];if(!safe(section,40)||!section.trim())fail(400,'حدد شعبة كل صف');
  return {grade:g.grade,section:section.trim(),days:g.lessons.map(row=>{
   const slots=[];let ended=false;
   for(let i=0;i<reference.periods.length;i++){const p=reference.periods[i],key=row[i];if(p.kind!=='lesson')continue;if(key===null){ended=true;continue;}if(ended)fail(400,'يوجد فراغ بين الحصص');
    const assignment=reference.assignments.find(a=>a.grade===g.grade&&a.key===key);if(!assignment&&assignableSubject(reference.subjects[key].name)&&!allowCoreVacancies)fail(400,'اربط الرياضيات ولغتي والعلوم بالمعلمين قبل الاعتماد');
    // Non-assigned non-core periods remain in the school timetable; no fictitious teacher or waiting duty.
    slots.push({period:p.period,teacher:assignment?.account||null,subject:reference.subjects[key].name,start:min(p.start),end:min(p.end)});
   }
   return dayRecord('validation',effective,slots).slots.map(({status,...p})=>p);
  })};
 });
 for(let weekday=0;weekday<5;weekday++)await c.query('SELECT pg_advisory_xact_lock(hashtext($1),18400+$2::integer)',[actor.school,weekday]);
 // A bounded effective retirement is an immutable empty edition, not deletion
 // of any older table, class, record or signed student/day snapshot.
 if(!Array.isArray(retireSections)||retireSections.length>6||retireSections.length&&!allowCoreVacancies||new Set(retireSections.map(x=>JSON.stringify([x.grade,x.section]))).size!==retireSections.length)fail(409,'تغيير الشعبة يحتاج اعتمادًا صريحًا.');
 for(const old of retireSections){
  if(!Number.isInteger(old.grade)||!safe(old.section,40)||!groups.some(g=>g.grade===old.grade&&g.section!==old.section)||groups.some(g=>g.grade===old.grade&&g.section===old.section))fail(409,'مرجع الشعبة السابقة غير مطابق.');
  const keys=[actor.school,old.grade,old.section,effective];
  const pupils=await c.query("SELECT p.student FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.school=p.school AND s.id=p.student AND s.role='student' AND s.active WHERE p.school=$1 AND p.grade=$2 AND p.section=$3 FOR SHARE OF p,s",keys.slice(0,3));
  if(pupils.rowCount)fail(409,'ما زال هناك طلاب نشطون في الشعبة السابقة؛ لم يتم تغيير الإسناد.');
  if((await c.query('SELECT 1 FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND effective >= $4::date LIMIT 1',keys)).rowCount)fail(409,'توجد طبعة جدول للشعبة السابقة في تاريخ السريان أو بعده.');
  const oldWeek=await c.query('SELECT DISTINCT ON(weekday) weekday,periods FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND effective<$4::date ORDER BY weekday,effective DESC',keys);
  if(oldWeek.rowCount!==5||oldWeek.rows.some(x=>!Array.isArray(x.periods)||!x.periods.length))fail(409,'تعذر مطابقة الجدول السابق للشعبة؛ لم يتغير شيء.');
  if((await c.query("SELECT 1 FROM hani_student_days WHERE school=$1 AND state->'profile'->>'grade'=$2::text AND state->'profile'->>'section'=$3 AND day >= $4::date LIMIT 1",keys)).rowCount)fail(409,'للشعبة السابقة كشوف حضور محفوظة في فترة السريان؛ اختر تاريخًا لاحقًا.');
  // Never retire an existing dated assignment or signed/pending document.
  // Historical rows before the effective boundary remain intact.
  const tasks=await c.query(`SELECT 1 FROM hani_sign_records WHERE school=$1 AND NOT(state?'cancelled') AND (
   (state->'waitingDuty'->>'grade'=$2::text AND state->'waitingDuty'->>'section'=$3 AND state->'waitingDuty'->>'date'>=$4::text)
   OR (state->'waitingReissue'->'waiting'->>'grade'=$2::text AND state->'waitingReissue'->'waiting'->>'section'=$3 AND state->'waitingReissue'->'waiting'->>'date'>=$4::text)
   OR (state->'cleanDocument'->>'kind'='weekly' AND state->'cleanDocument'->'fields'->>'grade'=$2::text AND state->'cleanDocument'->'fields'->>'section'=$3 AND state->'cleanDocument'->>'date'>=$4::text)) LIMIT 1`,keys);
  if(tasks.rowCount)fail(409,'توجد معاملات مرتبطة بالشعبة السابقة في فترة السريان؛ اختر تاريخًا لاحقًا.');
  const tables=(await c.query("SELECT to_regclass('public.hani_student_period_alerts') IS NOT NULL AS alerts,to_regclass('public.hani_student_period_work') IS NOT NULL AS work")).rows[0],workflow=tables.alerts;
  if(tables.work&&(await c.query('SELECT 1 FROM hani_student_period_work WHERE school=$1 AND grade=$2 AND section=$3 AND day>=$4::date LIMIT 1',keys)).rowCount)fail(409,'توجد متابعات طلاب محفوظة للشعبة السابقة في فترة السريان.');
  if(workflow&&(await c.query('SELECT 1 FROM hani_student_period_alerts WHERE school=$1 AND grade=$2 AND section=$3 AND day>=$4::date LIMIT 1',keys)).rowCount)fail(409,'توجد مهام متابعة مرتبطة بالشعبة السابقة في فترة السريان.');
 }

 const rebases=[],closure=require('./student-day-closure.cjs'),archiveReady=allowCoreVacancies&&await closure.ready(c),workflowTables=allowCoreVacancies?(await c.query("SELECT to_regclass('public.hani_student_period_work') IS NOT NULL AS work,to_regclass('public.hani_student_period_alerts') IS NOT NULL AS alerts")).rows[0]:null;if(workflowTables&&workflowTables.work!==workflowTables.alerts)fail(409,'محرك المتابعة غير مكتمل؛ لم يتم تعديل الكشوف.');const workflowReady=workflowTables?.work===true;
 if(archiveReady){
  const dates=(await c.query("SELECT DISTINCT day::text AS day FROM hani_student_days WHERE school=$1 AND day >= $2::date ORDER BY day LIMIT 501",[actor.school,effective])).rows;
  if(dates.length>500)fail(409,'عدد الأيام كبير؛ راجع فترة سريان الجدول.');
  for(const r of dates)await closure.lock(c,actor,r.day);
 }
 for(const group of groups){
  const prev=await c.query('SELECT 1 FROM hani_class_timetable WHERE school=$1 AND grade=$2 AND section=$3 AND effective >= $4::date LIMIT 1',[actor.school,group.grade,group.section,effective]);
  if(prev.rowCount)fail(409,'يوجد جدول معتمد بهذا التاريخ أو بعده. اختر تاريخًا أحدث لعدم حذف التاريخ السابق.');
  const prepared=await c.query("SELECT student,day::text AS day,version,state FROM hani_student_days WHERE school=$1 AND day >= $4::date AND state->'profile'->>'grade'=$2 AND state->'profile'->>'section'=$3 ORDER BY day,student LIMIT 5001 FOR UPDATE",[actor.school,String(group.grade),group.section,effective]);
  if(prepared.rowCount&&!allowCoreVacancies)fail(409,'هناك حضور محفوظ في فترة السريان؛ حدد تاريخًا لاحقًا.');
  if(prepared.rowCount>5000)fail(409,'عدد كشوف الحضور كبير؛ راجع فترة السريان.');
  for(const row of prepared.rows){const weekday=new Date(row.day+'T12:00:00Z').getUTCDay(),periods=group.days[weekday];if(!periods)fail(409,'توجد كشوف لأيام غير دراسية؛ لم يتم تعديلها.');if(sameSlotSchedule(row.state?.slots,periods))continue;rebases.push(await planEmptyPreparedRebase(c,actor,row,periods,archiveReady,workflowReady));}
 }
 for(let weekday=0;weekday<5;weekday++){
  const old=(await c.query(`WITH versions AS (SELECT grade,section,effective,periods,lead(effective) OVER(PARTITION BY grade,section ORDER BY effective) AS ends FROM hani_class_timetable WHERE school=$1 AND weekday=$2) SELECT grade,section,effective::text,periods FROM versions WHERE ends IS NULL OR ends>$3::date LIMIT 5001`,[actor.school,weekday,effective])).rows;
  if(old.length>5000)fail(409,'يلزم مراجعة نسخ الجدول السابقة');
  const unchanged=old.filter(r=>!groups.some(g=>g.grade===r.grade&&g.section===r.section)&&!retireSections.some(g=>g.grade===r.grade&&g.section===r.section));
  for(const group of groups){
   const proposed=group.days[weekday],otherGroups=groups.filter(g=>g!==group).map(g=>({grade:g.grade,section:g.section,effective,periods:g.days[weekday]}));
   if(findConflict(proposed,[...unchanged,...otherGroups]))fail(409,'تعارض حصص في اليوم '+String(weekday+1)+'؛ عدّل تكليف المعلم قبل الاعتماد.');
  }
 }
 for(const old of retireSections)for(let weekday=0;weekday<5;weekday++){const result=await c.query("INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,$2,$3,$4,$5,'[]'::jsonb,$6) ON CONFLICT DO NOTHING",[actor.school,old.grade,old.section,weekday,effective,actor.id]);if(result.rowCount!==1)fail(409,'تغير الجدول السابق أثناء الاعتماد.');}
 for(const g of groups)for(let weekday=0;weekday<5;weekday++){
  const result=await c.query('INSERT INTO hani_class_timetable(school,grade,section,weekday,effective,periods,approved_by) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT DO NOTHING',[actor.school,g.grade,g.section,weekday,effective,JSON.stringify(g.days[weekday]),actor.id]);
  if(result.rowCount!==1)fail(409,'تغير الجدول أثناء الاعتماد');
 }
 for(const row of rebases){const q=await c.query('UPDATE hani_student_days SET state=$1::jsonb,version=$2 WHERE school=$3 AND student=$4 AND day=$5 AND version=$6',[JSON.stringify(row.state),row.version+1,actor.school,row.student,row.day,row.version]);if(q.rowCount!==1)fail(409,'تغير كشف الطلاب أثناء التفعيل؛ لم يُعتمد الجدول.');await c.query('INSERT INTO hani_student_audit(school,student,day,actor,action,version) VALUES($1,$2,$3,$4,$5,$6)',[actor.school,row.student,row.day,actor.id,'timetable-prepare-rebase',row.version+1]);}
 return {effective,sections:Object.fromEntries(groups.map(g=>[String(g.grade),g.section])),days:groups.length*5,...(rebases.length?{blankPreparedRebased:rebases.length}:{})};
}
module.exports.publishWeek=publishWeek;

// Read only one explicitly stored legacy semester assignment map. Resolve the
// immutable roster ID through its active binding and only unambiguous subjects
// actually present in the imported class timetable. Never infer a teacher by name.
function legacyAssignmentSuggestions(payload,reference,accounts,bindings){
 if(!reference)return {pending:false,items:[],unresolved:0};
 const alreadyImported=new Set(Array.isArray(payload?.v5LegacyAssignmentImport?.accounts)?payload.v5LegacyAssignmentImport.accounts:[]);
 const all=payload?.schedule20;if(!all||typeof all!=='object')return {pending:false,items:[],unresolved:0};
 const scope=String(payload.year)+'|'+payload.sem12,keys=Object.keys(all),entry=all[scope]||(keys.length===1?all[keys[0]]:null);
 if(!entry?.assign||typeof entry.assign!=='object')return {pending:false,items:[],unresolved:0};
 const normalizeLabel=v=>String(v??'').trim().replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/^ال/,'').replace(/\s+/g,' ');
 const candidates=new Map(),active=new Set(accounts.filter(a=>a.role==='teacher').map(a=>a.id));let unresolved=0;
 for(const [source,subjects] of Object.entries(entry.assign)){
  if(!subjects||typeof subjects!=='object')continue;
  const profiles=(payload.staff||[]).filter(x=>String(x?.id)===source),matches=bindings.filter(b=>b.source_staff_id===source&&active.has(b.account));
  const retired=(payload.rawRetiredStaff2026||[]).some(x=>String(x.id)===source);
  for(const [subject,grades] of Object.entries(subjects)){
   if(!Array.isArray(grades))continue;
   for(const rawGrade of grades){
    const g=reference.grades.find(x=>x.grade===Number(rawGrade)),name=normalizeLabel(subject);
    const matching=g?[...new Set(g.lessons.flat().filter(Boolean))].filter(k=>[reference.subjects[k]?.name,reference.subjects[k]?.short].some(v=>normalizeLabel(v)===name)): [];
    if(profiles.length!==1||matches.length!==1||retired||matching.length!==1){unresolved++;continue}
    const key=matching[0],pair=g.grade+':'+key;const value={grade:g.grade,key,account:matches[0].account};if(alreadyImported.has(value.account))continue;
    if(!candidates.has(pair))candidates.set(pair,new Map());candidates.get(pair).set(value.account,value);
   }
  }
 }
 const items=[];for(const [pair,values] of candidates){if(values.size!==1){unresolved++;continue}const value=[...values.values()][0],old=reference.assignments.find(a=>a.grade===value.grade&&a.key===value.key);if(old?.account===value.account)continue;items.push({...value,conflict:!!old});}
 return {pending:true,items,unresolved};
}
module.exports.legacyAssignmentSuggestions=legacyAssignmentSuggestions;
