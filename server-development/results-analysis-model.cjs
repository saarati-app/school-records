'use strict';
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const clean=(v,n=160)=>typeof v==='string'&&v.trim()&&v.trim().length<=n&&!/[\p{Cc}\p{Cf}]/u.test(v.trim())?v.trim():null;
const norm=x=>String(x??'').normalize('NFKC').replace(/[\p{M}\p{Cf}\u0640]/gu,'').replace(/\s+/g,' ').trim();
const key=(student,subject)=>JSON.stringify([student,norm(subject)]);
const periods={one:'الفترة الأولى',two:'الفترة الثانية',semester:'ملخص الفصل الدراسي'};
const states={score:'درجة',competency:'وصف مستوى الإتقان',absent:'غائب',missing:'غير متاح'};
function checkedRows(input,roster){
 if(!Array.isArray(input)||input.length<1||input.length>1000)fail(400,'أضف صفوفًا من مصدر النتائج، بحد أقصى ألف صف.');
 const map=new Map(roster.map(x=>[x.id,x])),seen=new Set();
 return input.map((r,i)=>{
  if(!r||Object.keys(r).some(k=>!['student','subject','status','score','maximum','descriptor','sourceRef','followup','scale'].includes(k)))fail(400,'صف غير صالح: '+(i+1));
  const st=map.get(r.student),subject=clean(r.subject),sourceRef=clean(r.sourceRef,300),scale=clean(r.scale,100)||null;
  if(!st||!subject||!sourceRef||!Object.hasOwn(states,r.status))fail(400,'راجع الطالب والمادة والحالة ومرجع المصدر في الصف '+(i+1));
  let score=null,maximum=null,descriptor=null;if(r.status==='score'){
   score=r.score;maximum=r.maximum??null;
   if(typeof score!=='number'||!Number.isFinite(score)||score<0||score>100000||maximum!==null&&(typeof maximum!=='number'||!Number.isFinite(maximum)||maximum<=0||maximum>100000||score>maximum))fail(400,'الدرجة أو الدرجة العظمى غير صالحة في الصف '+(i+1));
   if(r.descriptor)fail(400,'اختر وصفًا أو درجة في الصف '+(i+1));
  }else if(r.status==='competency'){
   descriptor=clean(r.descriptor,300);if(!descriptor||r.score!=null||r.maximum!=null)fail(400,'أدخل وصف الإتقان كما ورد بالمصدر دون درجة.');
  }else if(r.score!=null||r.maximum!=null||r.descriptor)fail(400,'الغياب أو عدم توفر النتيجة ليس درجة صفر.');
  const k=key(st.id,subject);if(seen.has(k))fail(409,'تكرر الطالب والمادة في هذه الفترة.');seen.add(k);
  const followup=clean(r.followup,500)||null;
  return {student:st.id,name:st.name,grade:st.grade,section:st.section,subject,status:r.status,score,maximum,descriptor,scale,sourceRef,followup};
 });
}
function analysis(rows){
 const known=r=>r.status==='score'&&r.maximum!==null&&r.maximum>0;
 const groups=new Map();for(const r of rows){const k=JSON.stringify([r.period,r.grade,norm(r.subject)]);if(!groups.has(k))groups.set(k,{period:r.period,grade:r.grade,subject:r.subject,rows:[]});groups.get(k).rows.push(r);}
 const subjects=[...groups.values()].map(g=>{
  const measured=g.rows.filter(known);const compatible=measured.length<=1||measured.every(r=>r.scale&&r.scale===measured[0].scale&&r.maximum===measured[0].maximum);const percent=measured.length&&compatible?measured.reduce((n,r)=>n+r.score/r.maximum*100,0)/measured.length:null;
  return {period:g.period,grade:g.grade,subject:g.subject,n:g.rows.length,measured:measured.length,average:percent,averageReason:measured.length>1&&!compatible?'مقاييس غير متطابقة؛ تعرض منفصلة':null,scale:compatible?measured[0]?.scale||null:null,maximum:compatible?measured[0]?.maximum??null:null,absent:g.rows.filter(r=>r.status==='absent').length,missing:g.rows.filter(r=>r.status==='missing').length,unknownMaximum:g.rows.filter(r=>r.status==='score'&&!known(r)).length,competency:g.rows.filter(r=>r.status==='competency').length};
 });
 const by=new Map(rows.filter(r=>r.period==='one').map(r=>[key(r.student,r.subject),r]));const comparisons=[];
 for(const r of rows.filter(r=>r.period==='two')){const a=by.get(key(r.student,r.subject));if(!a)continue;const comparable=known(a)&&known(r)&&a.grade===r.grade&&a.maximum===r.maximum&&a.scale&&a.scale===r.scale;comparisons.push({student:r.student,name:r.name,subject:r.subject,one:a.score,two:r.score,oneMaximum:a.maximum,twoMaximum:r.maximum,oneStatus:a.status,twoStatus:r.status,oneDescriptor:a.descriptor,twoDescriptor:r.descriptor,oneScale:a.scale,twoScale:r.scale,maximum:r.maximum,scale:r.scale,delta:comparable?(r.score-a.score)/r.maximum*100:null,reason:comparable?null:a.status==='competency'&&r.status==='competency'?'وصفان نوعيان كما وردا؛ لا فرق رقمي':'لم يثبت تطابق المقياس والدرجة العظمى أو عدم توفر قياس رقمي مطابق'});}
 return {studentCount:new Set(rows.map(r=>r.student)).size,subjects,comparisons,rows};
}
// Chart figures use reported data only. Numeric grouping never combines distinct
// denominators/scales; a lone known-denominator score without a scale is shown
// as a clearly labelled individual percentage, never as a matched comparison.
function visualSummary(rows){
 const order={one:1,two:2,semester:3},known=r=>r.status==='score'&&Number.isFinite(r.score)&&Number.isFinite(r.maximum)&&r.maximum>0&&r.score>=0&&r.score<=r.maximum,distinct=r=>new Set(r.map(x=>x.student)).size,sort=(a,b)=>a.grade-b.grade||String(a.subject||'').localeCompare(String(b.subject||''),'ar')||(order[a.period]||0)-(order[b.period]||0);
 const group=(items,get)=>{const m=new Map();for(const x of items){const k=JSON.stringify(get(x));if(!m.has(k))m.set(k,[]);m.get(k).push(x);}return [...m.values()];};
 const grades=group(rows,r=>[r.grade,r.period]).map(v=>({grade:v[0].grade,period:v[0].period,students:distinct(v),total:v.length,known:v.filter(known).length,unknown:v.filter(r=>r.status==='score'&&!known(r)).length,competency:v.filter(r=>r.status==='competency').length,absent:v.filter(r=>r.status==='absent').length,missing:v.filter(r=>r.status==='missing').length})).sort(sort);
 const scaled=group(rows.filter(r=>known(r)&&r.scale),r=>[r.grade,norm(r.subject),r.scale,r.maximum]).map(v=>{
  const points=group(v,r=>[r.period]).map(p=>({period:p[0].period,students:distinct(p),n:p.length,mean:p.reduce((n,r)=>n+100*r.score/r.maximum,0)/p.length,ids:[...new Set(p.map(r=>r.student))].sort()})).sort((a,b)=>order[a.period]-order[b.period]);
  const sameCohort=points.length===2&&points[0].period==='one'&&points[1].period==='two'&&JSON.stringify(points[0].ids)===JSON.stringify(points[1].ids);
  return {grade:v[0].grade,subject:v[0].subject,scale:v[0].scale,maximum:v[0].maximum,points:points.map(({ids,...p})=>p),sameCohort,unconfirmed:false};
 });
 const unconfirmedGroups=group(rows.filter(r=>known(r)&&!r.scale),r=>[r.grade,norm(r.subject),r.period]);
 const individual=unconfirmedGroups.filter(v=>v.length===1).map(v=>({grade:v[0].grade,subject:v[0].subject,scale:null,maximum:v[0].maximum,points:[{period:v[0].period,students:1,n:1,mean:100*v[0].score/v[0].maximum}],sameCohort:false,unconfirmed:true}));
 const unconfirmed=unconfirmedGroups.filter(v=>v.length>1).map(v=>({grade:v[0].grade,subject:v[0].subject,period:v[0].period,students:distinct(v),n:v.length})).sort(sort);
 const descriptors=group(rows.filter(r=>r.status==='competency'),r=>[r.grade,norm(r.subject),r.period]).map(v=>({grade:v[0].grade,subject:v[0].subject,period:v[0].period,students:distinct(v),total:v.length,levels:group(v,r=>[r.descriptor]).map(x=>({label:x[0].descriptor,count:x.length})).sort((a,b)=>a.label.localeCompare(b.label,'ar'))})).sort(sort);
 const numeric=[...scaled,...individual].sort(sort);for(const x of numeric)x.unlikePeriod=numeric.some(y=>y!==x&&y.grade===x.grade&&norm(y.subject)===norm(x.subject)&&(x.unconfirmed||y.unconfirmed||y.scale!==x.scale||y.maximum!==x.maximum)&&x.points.some(a=>['one','two'].includes(a.period)&&y.points.some(b=>['one','two'].includes(b.period)&&b.period!==a.period)));
 return {students:distinct(rows),results:rows.length,gradeCount:new Set(rows.map(r=>r.grade)).size,measured:rows.filter(known).length,grades,numeric,unconfirmed,descriptors};
}
function suggestion(r){if(r.status==='absent')return 'تحقق من سبب الغياب ثم تابع التقويم وفق الإجراء المعتمد.';if(r.status==='missing')return 'استكمل النتيجة من المصدر قبل الحكم.';if(r.status==='competency')return 'راجع وصف الإتقان وشاهد الأداء وحدد علاجًا أو إثراءً مناسبًا.';if(r.maximum==null)return 'وثق الدرجة العظمى والمقياس قبل التفسير.';if(r.score===r.maximum)return 'الدرجة العظمى موثقة؛ اقترح نشاط إثراء وقياس متابعة، دون افتراض مهارات غير مقاسة.';return 'الدرجة الموثقة '+r.score+' من '+r.maximum+' (الفرق عن العظمى '+(r.maximum-r.score).toFixed(2).replace(/\.?0+$/,'')+'). راجع إجابات الطالب لتحديد المهارة، ثم نشاط علاجي قصير وقياس متابعة مماثل؛ وثق أيضًا ما أتقنه.';}
module.exports={fail,clean,norm,key,periods,states,checkedRows,analysis,visualSummary,suggestion};
