'use strict';
// Trusted route adapter, no synthetic actor, no principal private identity reads.
const term=require('./academic-terms.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const validSchoolDay=date=>term.day(date)&&new Date(date+'T12:00:00Z').getUTCDay()<=4;
const keyDate=key=>typeof key==='string'&&key.startsWith('day:')?key.slice(4):null;
const inTerm=(scope,date)=>validSchoolDay(date)&&date>=scope.from&&date<=scope.to;
async function hasRoster(c,a){return (await c.query("SELECT 1 FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active AND s.role='student' WHERE p.school=$1 LIMIT 1",[a.school])).rowCount===1;}
async function existingDay(c,a,date){return (await c.query('SELECT 1 FROM hani_student_days WHERE school=$1 AND day=$2 LIMIT 1',[a.school,date])).rowCount===1;}
function exact(b,keys){if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k)))fail(400,'بيانات الإجراء غير صحيحة.');}
function parseDay(ctx){const values=ctx.url.searchParams.getAll('date');if(values.length!==1||!inTerm(ctx.scope,values[0]))fail(400,'حدد يومًا دراسيًا داخل الفصل.');return values[0];}
function permitDate(ctx,date){if(!inTerm(ctx.scope,date))fail(400,'حدد يومًا دراسيًا داخل الفصل.');}
function actorContext(ctx){return {grantId:ctx.grantId,scope:ctx.scope};}
function asPdf(bytes){if(!Buffer.isBuffer(bytes)||!bytes.length)fail(404,'الكشف غير متاح.');return {pdf:bytes};}
function open(studentStore){
 if(!studentStore||typeof studentStore.dayArchiveAction!=='function')throw Error('Student authority requires student attendance store');
 const capabilities=()=>[{
  module:'student-attendance',modes:['acting','responsibility'],kinds:['module','record'],actions:['read','fill','issue'],
  async validateScope(c,a,scope,s){if(s.module!=='student-attendance'||!await hasRoster(c,a))return false;if(s.kind==='module')return s.key==='student-attendance';const date=keyDate(s.key);return s.kind==='record'&&inTerm(scope,date)&&await existingDay(c,a,date);},
  async listTargets(c,a,scope,grants){if(!await hasRoster(c,a))return [];const moduleAllowed=grants===null||grants.some(g=>g.scopes.some(s=>s.module==='student-attendance'&&s.kind==='module')),items=[];
   if(moduleAllowed)items.push({kind:'module',key:'student-attendance',title:'سجل حضور وغياب الطلاب',route:{name:'student-attendance',params:{}}});
   const seen=new Set(),rows=(await c.query("SELECT DISTINCT day::text AS date FROM hani_student_days WHERE school=$1 AND day BETWEEN $2 AND $3 ORDER BY date DESC LIMIT 200",[a.school,scope.from,scope.to])).rows;
   for(const {date} of rows){if(!inTerm(scope,date)||seen.has(date)||grants!==null&&!grants.some(g=>g.scopes.some(s=>s.module==='student-attendance'&&(s.kind==='module'||s.kind==='record'&&s.key==='day:'+date))))continue;seen.add(date);items.push({kind:'record',key:'day:'+date,title:'كشف الطلاب — '+date,route:{name:'student-attendance',params:{date}}});}
   return items;
  }
 }];
 const routes={
  'GET list':{action:'read',handle:async ctx=>studentStore.list(ctx.a,parseDay(ctx),ctx.scope,actorContext(ctx))},
  'GET status':{action:'read',handle:async ctx=>studentStore.dayArchiveStatus(ctx.a,parseDay(ctx),ctx.scope,actorContext(ctx))},
  'POST prepare':{action:'fill',handle:async ctx=>{const b=await ctx.body(4000);exact(b,['date','expectedAccount']);if(b.expectedAccount!==ctx.a.id)fail(403,'تغير الحساب.');permitDate(ctx,b.date);return studentStore.prepare(ctx.a,b.date,ctx.scope,actorContext(ctx));}},
  'POST day':{action:'fill',handle:async ctx=>{const b=await ctx.body(8000);exact(b,['expectedAccount','student','date','version','status']);if(b.expectedAccount!==ctx.a.id||typeof b.student!=='string'||!Number.isSafeInteger(b.version)||b.version<1||!['present','absent'].includes(b.status))fail(400,'بيانات الرصد غير صحيحة.');permitDate(ctx,b.date);return studentStore.change(ctx.a,b.student,b.date,b.version,'day',{status:b.status},ctx.scope,actorContext(ctx));}},
  'POST workflow':{action:'fill',handle:async ctx=>{const b=await ctx.body(7500000);if(!b||b.expectedAccount!==ctx.a.id||!['mark','absence-evidence'].includes(b.action))fail(403,'الإجراء غير مصرح.');exact(b,b.action==='mark'?['expectedAccount','action','student','date','period','status','version']:['expectedAccount','action','student','date','body','attachments','append']);permitDate(ctx,b.date);const {expectedAccount,...payload}=b;return studentStore.periodWorkflowAction(ctx.a,payload,ctx.scope,actorContext(ctx));}},
  'POST archive':{action:'issue',handle:async ctx=>{const b=await ctx.body(1000000);if(!b||b.expectedAccount!==ctx.a.id||!['close','reopen','send'].includes(b.action))fail(403,'الإجراء غير مصرح.');exact(b,b.action==='close'?['action','expectedAccount','expectedRevision','date','versions','ink','stampRevision']:b.action==='send'?['action','expectedAccount','expectedRevision','date','student']:['action','expectedAccount','expectedRevision','date']);permitDate(ctx,b.date);return studentStore.dayArchiveAction(ctx.a,b,ctx.scope,actorContext(ctx));}},
  'GET archive.pdf':{action:'read',handle:async ctx=>{const date=parseDay(ctx),revision=Number(ctx.url.searchParams.get('revision'));if(!Number.isSafeInteger(revision)||revision<1)fail(400,'حدد إصدار الكشف.');return asPdf(await studentStore.dayArchivePdf(ctx.a,date,revision,ctx.scope,actorContext(ctx)));}},
  'GET preview.pdf':{action:'read',handle:async ctx=>{const date=parseDay(ctx),archived=await studentStore.dayArchivePdf(ctx.a,date,null,ctx.scope,actorContext(ctx));if(archived)return asPdf(archived);const r=await studentStore.periodWorkflowDailyReport(ctx.a,date,null,null,ctx.scope,actorContext(ctx));if(!r.students.length)fail(404,'الكشف غير متاح.');const bytes=await require('./v5-student-register-pdf.cjs').renderStudentRegister(r);await studentStore.dayArchiveStatus(ctx.a,date,ctx.scope,actorContext(ctx));return asPdf(bytes);}}
 };
 return {capabilities,routes};
}
module.exports={open};
