'use strict';
// Manager-scoped projection, never fetch the full school snapshot to check reminders.
const {createHash}=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const labels=Object.freeze({records:'سجلاتي المدرسية','records-daily':'السجلات اليومية','records-weekly':'السجلات الأسبوعية','records-monthly':'السجلات الشهرية','records-annual':'السجلات السنوية','records-general':'السجلات العامة','student-review':'متابعات الطلاب وإفاداتهم','absence-folder':'الغياب والانتظار','absence-days':'الغياب حسب اليوم','absence-event':'مساءلة الغياب','waiting-day':'انتظار اليوم',messages:'المراسلات',reminders:'التذكيرات',absence:'مساءلات المعلمين','absence-new':'تسجيل غياب معلم','absence-teacher':'ملف غياب المعلم','absence-day':'غياب حسب اليوم',waiting:'حصص الانتظار',cumulative:'السجل التراكمي',meetings:'الاجتماعات',meeting:'الاجتماع',letters:'خطاباتي','blank-letter':'خطاب فارغ','assignment-letter':'خطاب تكليف',weekly:'متابعة الأعمال التحريرية',guides:'الأدلة',timetable:'الجدول المدرسي','student-attendance':'حضور وغياب الطلاب','class-followup':'متابعة الطلاب',hodoor:'تعطل حضوري',portfolio:'ملف الإنجاز',notices:'إعلانات المدرسة',tasks:'المهام','documents-archive':'السجلات المحفوظة','other-files':'ملفات أخرى'});
const routeParams={absence:['teacher','date'],'absence-new':['teacher','from','to'],'absence-teacher':['teacher'],'absence-event':['teacher','key'],'absence-day':['date'],'waiting-day':['date'],meetings:['meetingPeriod'],meeting:['id','template','templateId','roleName','committee','meetingPeriod'],weekly:['id','date'],letters:['id'],portfolio:['teacher','category'],notices:['edit','before'],'class-followup':['teacher','class','date','period'],hodoor:['id'],tasks:['id'],'documents-archive':['id']};
function validDate(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;}
function dayAt(now=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));return [p.year,p.month,p.day].join('-');}
function hijriParts(day){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura-nu-latn',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date(day+'T12:00:00Z')).map(x=>[x.type,x.value]));return {day:Number(p.day),month:Number(p.month),year:Number(p.year)};}
function target(input){if(!input||typeof input.name!=='string'||!Object.hasOwn(labels,input.name))return null;const allowed=routeParams[input.name]||[];const params=Object.fromEntries(Object.entries(input.params||{}).map(([k,v])=>[k,k==='templateId'&&Number.isInteger(v)?String(v):v]).filter(([k,v])=>allowed.includes(k)&&typeof v==='string'&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v)));if(params.meetingPeriod!==undefined&&!['1','2'].includes(params.meetingPeriod))return null;if(input.name==='meeting'&&(params.templateId||params.template)){const t=Number(params.templateId||params.template);if(![12,14,15,16,17,18,19,20,21,22,23,24,25,26,27,39,40,41,42].includes(t)||params.roleName&&params.committee)return null;delete params.template;params.templateId=String(t);}return {name:input.name,params};}
const routeKey=r=>JSON.stringify([r.name,Object.entries(r.params||{}).sort()]);
const defaultTermReminders=[['15','اجتماع التهيئة وبداية الفصل الدراسي'],['14','اجتماع التعريف بالأوصاف الوظيفية'],['20','اجتماع توزيع المهام الإدارية'],['18','اجتماع تشكيل اللجان المدرسية'],['19','اجتماع تشكيل فرق العمل']].map(([templateId,title])=>({id:'term-start-'+templateId,target:{name:'meeting',params:{templateId}},title,frequency:'term-start',start:'1970-01-01'}));
function withDefaults(rows,initialized){const result=Array.isArray(rows)?rows.slice(0,100):[];if(initialized!==true)for(const preset of defaultTermReminders){if(!result.some(r=>r?.id===preset.id||r?.frequency==='term-start'&&target(r.target)&&routeKey(target(r.target))===routeKey(preset.target)))result.push(preset);}return result.slice(0,100);}
const safeName=(v,n=160)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=n&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
function isDue(r,day,h,terms){if(!r||typeof r.id!=='string'||!r.id||r.id.length>80||!validDate(r.start)||r.start>day)return false;switch(r.frequency){case'daily':return true;case'weekly':return Number.isInteger(r.weekday)&&r.weekday>=0&&r.weekday<=6&&new Date(day+'T12:00:00Z').getUTCDay()===r.weekday;case'monthly':return Number.isInteger(r.day)&&r.day>=1&&r.day<=30&&h.day===r.day;case'date':return r.start===day;case'term-start':return terms.some(t=>t.from===day);default:return false;}}
function project(rows,now=new Date(),organizer=null,terms=[],shortcuts=null){
 const day=dayAt(now),hijri=hijriParts(day),items=[],seen=new Set();if(require('./reviewed-calendar.cjs').weeklyOff(day))return {day,hijri,items};
 const verified=(Array.isArray(terms)?terms:[]).filter(t=>/^[0-9]{4}$/.test(String(t?.academicYear))&&[1,2].includes(Number(t.semester))&&validDate(t.from)&&validDate(t.to)&&t.to>=t.from);const latest=verified.map(t=>String(t.academicYear)).sort().at(-1);terms=verified.filter(t=>String(t.academicYear)===latest);if(terms.length&&!terms.some(t=>t.from<=day&&day<=t.to))return {day,hijri,items};
 for(const r of Array.isArray(rows)?rows.slice(0,100):[]){if(!isDue(r,day,hijri,terms)||seen.has(r.id))continue;const route=target(r.target);if(!route)continue;if(route.name==='meetings'&&route.params.meetingPeriod==='2'&&(r.frequency!=='date'||new Date(day+'T12:00:00Z').getUTCDay()>4||!terms.some(t=>t.from<=day&&day<=t.to)))continue;seen.add(r.id);
 // Each recurrence opens a fresh weekly entry for this occurrence, not the previous record ID/date.
 if(route.name==='weekly')route.params={new:true,date:day};
 const shortcut=shortcuts&&Object.hasOwn(shortcuts,routeKey(route))?shortcuts[routeKey(route)]:null,display=organizer&&Object.hasOwn(organizer,route.name)?organizer[route.name]?.label:null,name=safeName(shortcut?.label,48)||safeName(shortcut?.title)||safeName(r.title)||safeName(display,48)||labels[route.name];items.push({id:r.id,name,route,day,deliveryKey:'clean-reminder:'+day+':'+createHash('sha256').update(r.id).digest('hex')});
 }
 return {day,hijri,items};
}
function mergeCarried(items,carried){
 const current=new Map(items.map(x=>[x.id,x]));
 for(const moved of carried){
  const id=moved.reminderId||moved.id,prior=current.get(id),original={date:moved.originalDue,academicYear:moved.originalAcademicYear,semester:moved.originalSemester,event:moved.calendarEventId};
  if(prior){
   if(!prior.originalOccurrences)prior.nativeDue=true;
   const dates=prior.originalOccurrences||[];
   if(!dates.some(d=>d.date===original.date&&d.academicYear===original.academicYear&&d.semester===original.semester&&d.event===original.event))prior.originalOccurrences=[...dates,original];
   if(moved.requiresReview){prior.route=moved.route;prior.requiresReview=true;}
   continue;
  }
  const entry={...moved,originalOccurrences:[original],nativeDue:false};current.set(id,entry);items.push(entry);
 }
 return items;
}
async function forActor(client,actor,now=new Date(),scope=null){
 if(!actor||actor.role!=='manager'||typeof actor.id!=='string'||typeof actor.school!=='string')fail(403,'تذكيرات الإدارة للمدير فقط.');
 const q=await client.query("SELECT s.payload #> '{cleanPreferences,reminders}' AS reminders,s.payload #> '{cleanPreferences,organizer}' AS organizer,s.payload #> '{cleanPreferences,shortcuts}' AS shortcuts,s.payload #> '{cleanPreferences,termRemindersInitialized}' AS initialized FROM hani_sign_accounts a LEFT JOIN hani_legacy_stage s ON s.school=a.school WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true",[actor.id,actor.school]);
 if(q.rowCount!==1)fail(403,'تذكيرات الإدارة غير متاحة للحساب.');
 const ready=(await client.query("SELECT to_regclass('hani_academic_terms') AS relation")).rows[0]?.relation;let terms=[];
 if(ready){const dates=await client.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to" FROM hani_academic_terms WHERE school=$1 AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL ORDER BY academic_year,semester',[actor.school]);terms=dates.rows;}
 const p=q.rows[0];if(scope)terms=terms.filter(t=>String(t.academicYear)===String(scope.academicYear)&&Number(t.semester)===Number(scope.semester));const result=scope&&(!scope.from||!scope.to||dayAt(now)<scope.from||dayAt(now)>scope.to)?{day:dayAt(now),hijri:hijriParts(dayAt(now)),items:[]}:project(withDefaults(p.reminders,p.initialized),now,p.organizer,terms,p.shortcuts);const calendar=require('./reviewed-calendar.cjs');if(await calendar.ready(client)&&calendar.closedOn(await calendar.closures(client,actor.school,result.day,result.day),result.day,'staff'))result.items=[];else if((!scope||scope.from&&scope.to&&scope.from<=result.day&&scope.to>=result.day)&&terms.some(t=>t.from<=result.day&&t.to>=result.day)&&!calendar.weeklyOff(result.day)){const carried=await require('./school-calendar.cjs').deferredItems(client,actor,result.day,withDefaults(p.reminders,p.initialized));mergeCarried(result.items,carried);}return result;
}
const genericPush=new Set(['records','records-daily','records-weekly','records-monthly','records-annual','records-general','student-review','absence-folder','absence','absence-new','absence-days','waiting','cumulative','meetings','letters','blank-letter','assignment-letter','guides','timetable','student-attendance','hodoor','notices','portfolio','tasks','documents-archive','other-files','messages','reminders']);
function pushTarget(due){if(due.length===1){const item=due[0];if(item.requiresReview)return {view:'reminders'};if(item.route?.name==='weekly'&&validDate(item.day))return {view:'weekly',date:item.day};if(item.route?.name==='meetings'&&item.route.params?.meetingPeriod==='2')return {view:'meetings',meetingPeriod:'2'};if(genericPush.has(item.route?.name)&&!Object.keys(item.route.params||{}).length)return {view:item.route.name};}return {view:'reminders'};}
function validateChanges(previous,next){
 const before=new Map((Array.isArray(previous)?previous:[]).map(x=>[x?.id,x]));
 for(const r of Array.isArray(next)?next:[]){const old=before.get(r?.id);if(old&&old.frequency===r.frequency&&old.start===r.start&&old.weekday===r.weekday&&old.day===r.day)continue;
  if(!r||!['daily','weekly','monthly','date','term-start'].includes(r.frequency)||!validDate(r.start))fail(400,'حدد تكرار التذكير وتاريخه.');
  if(r.frequency!=='term-start')require('./reviewed-calendar.cjs').assertSchoolDay(r.start);
  if(r.frequency==='weekly'&&(!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>4))fail(409,'لا يمكن جدولة تذكير في الجمعة أو السبت.');
  if(r.frequency==='monthly'&&(!Number.isInteger(r.day)||r.day<1||r.day>30))fail(400,'حدد يوم الشهر الهجري.');
 }
}
module.exports={mergeCarried,validateChanges,validDate,dayAt,hijriParts,project,forActor,pushTarget,withDefaults};

