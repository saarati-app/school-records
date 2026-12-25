'use strict';
// Manager-scoped projection, never fetch the full school snapshot to check reminders.
const {createHash}=require('node:crypto');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const labels=Object.freeze({records:'سجلاتي المدرسية','records-daily':'السجلات اليومية','records-weekly':'السجلات الأسبوعية','records-monthly':'السجلات الشهرية','records-annual':'السجلات السنوية','records-general':'السجلات العامة','student-review':'متابعات الطلاب وإفاداتهم','absence-folder':'الغياب والانتظار','absence-days':'الغياب حسب اليوم','absence-event':'مساءلة الغياب','waiting-day':'انتظار اليوم',messages:'المراسلات',reminders:'التذكيرات',absence:'مساءلات المعلمين','absence-new':'تسجيل غياب معلم','absence-teacher':'ملف غياب المعلم','absence-day':'غياب حسب اليوم',waiting:'حصص الانتظار',cumulative:'السجل التراكمي',meetings:'الاجتماعات',meeting:'الاجتماع',letters:'خطاباتي','blank-letter':'خطاب فارغ','assignment-letter':'خطاب تكليف',weekly:'متابعة الأعمال التحريرية',guides:'الأدلة',timetable:'الجدول المدرسي','student-attendance':'حضور وغياب الطلاب','class-followup':'متابعة الطلاب',hodoor:'تعطل حضوري',portfolio:'ملف الإنجاز',notices:'إعلانات المدرسة',tasks:'المهام','documents-archive':'السجلات المحفوظة','other-files':'ملفات أخرى'});
const routeParams={absence:['teacher','date'],'absence-new':['teacher','from','to'],'absence-teacher':['teacher'],'absence-event':['teacher','key'],'absence-day':['date'],'waiting-day':['date'],meeting:['id','template'],weekly:['id','date'],letters:['id'],portfolio:['teacher','category'],notices:['edit','before'],'class-followup':['teacher','class','date','period'],hodoor:['id'],tasks:['id'],'documents-archive':['id']};
function validDate(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;}
function dayAt(now=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));return [p.year,p.month,p.day].join('-');}
function hijriParts(day){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura-nu-latn',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date(day+'T12:00:00Z')).map(x=>[x.type,x.value]));return {day:Number(p.day),month:Number(p.month),year:Number(p.year)};}
function target(input){if(!input||typeof input.name!=='string'||!Object.hasOwn(labels,input.name))return null;const allowed=routeParams[input.name]||[];const params=Object.fromEntries(Object.entries(input.params||{}).filter(([k,v])=>allowed.includes(k)&&typeof v==='string'&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v)));return {name:input.name,params};}
function isDue(r,day,h){if(!r||typeof r.id!=='string'||!r.id||r.id.length>80||!validDate(r.start)||r.start>day)return false;switch(r.frequency){case'daily':return true;case'weekly':return Number.isInteger(r.weekday)&&r.weekday>=0&&r.weekday<=6&&new Date(day+'T12:00:00Z').getUTCDay()===r.weekday;case'monthly':return Number.isInteger(r.day)&&r.day>=1&&r.day<=30&&h.day===r.day;case'date':return r.start===day;default:return false;}}
function project(rows,now=new Date(),organizer=null){
 const day=dayAt(now),hijri=hijriParts(day),items=[],seen=new Set();
 for(const r of Array.isArray(rows)?rows.slice(0,100):[]){if(!isDue(r,day,hijri)||seen.has(r.id))continue;const route=target(r.target);if(!route)continue;seen.add(r.id);
 // Each recurrence opens a fresh weekly entry for this occurrence, not the previous record ID/date.
 if(route.name==='weekly')route.params={new:true,date:day};
 const display=organizer&&Object.hasOwn(organizer,route.name)?organizer[route.name]?.label:null,name=typeof display==='string'&&display.trim().length>0&&display.trim().length<=48&&!/[\x00-\x1f\x7f]/.test(display)?display.trim():labels[route.name];items.push({id:r.id,name,route,day,deliveryKey:'clean-reminder:'+day+':'+createHash('sha256').update(r.id).digest('hex')});
 }
 return {day,hijri,items};
}
async function forActor(client,actor,now=new Date()){
 if(!actor||actor.role!=='manager'||typeof actor.id!=='string'||typeof actor.school!=='string')fail(403,'تذكيرات الإدارة للمدير فقط.');
 const q=await client.query("SELECT s.payload #> '{cleanPreferences,reminders}' AS reminders,s.payload #> '{cleanPreferences,organizer}' AS organizer FROM hani_sign_accounts a LEFT JOIN hani_legacy_stage s ON s.school=a.school WHERE a.id=$1 AND a.school=$2 AND a.role='manager' AND a.active=true",[actor.id,actor.school]);
 if(q.rowCount!==1)fail(403,'تذكيرات الإدارة غير متاحة للحساب.');
 return project(q.rows[0].reminders,now,q.rows[0].organizer);
}
const genericPush=new Set(['records','records-daily','records-weekly','records-monthly','records-annual','records-general','student-review','absence-folder','absence','absence-new','absence-days','waiting','cumulative','meetings','letters','blank-letter','assignment-letter','guides','timetable','student-attendance','hodoor','notices','portfolio','tasks','documents-archive','other-files','messages','reminders']);
function pushTarget(due){if(due.length===1){const item=due[0];if(item.route?.name==='weekly'&&validDate(item.day))return {view:'weekly',date:item.day};if(genericPush.has(item.route?.name)&&!Object.keys(item.route.params||{}).length)return {view:item.route.name};}return {view:'reminders'};}
module.exports={validDate,dayAt,hijriParts,project,forActor,pushTarget};
