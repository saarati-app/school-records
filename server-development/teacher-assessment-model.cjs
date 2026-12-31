'use strict';
const {createHash}=require('node:crypto');
const fail=(message,status=422)=>{throw Object.assign(new Error(message),{status});};
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const requirePlain=(x,label)=>{if(!plain(x))fail('صيغة '+label+' غير صحيحة.');return x;};
const txt=(x,label,max=400)=>{if(typeof x!=='string'||!x.trim()||x.length>max||/[\u0000-\u001f]/.test(x))fail('راجع '+label+'.');return x.trim();};
const id=(x,label)=>{x=txt(x,label,120);if(!/^[\p{L}\p{N}_.:-]+$/u.test(x)||['__proto__','constructor','prototype'].includes(x))fail('معرف غير صالح: '+label);return x;};
const count=(x,label,min,max)=>{if(!Number.isSafeInteger(x)||x<min||x>max)fail('راجع '+label+'.');return x;};
const unique=(x,label)=>{if(new Set(x).size!==x.length)fail('تكرار غير مسموح: '+label);};
const list=(x,label,min,max)=>{if(!Array.isArray(x)||x.length<min||x.length>max)fail('راجع '+label+'.');return x;};
const canonical=x=>Array.isArray(x)?x.map(canonical):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
function data(x,label,depth=0){if(depth>6)fail('هيكل زائد: '+label);if(typeof x==='string')return txt(x,label,12000);if(typeof x==='boolean')return x;if(typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e6)return x;if(x===null)return null;if(Array.isArray(x))return list(x,label,1,50).map(v=>data(v,label,depth+1));if(plain(x)){const keys=Object.keys(x);if(!keys.length||keys.length>50||keys.some(k=>['__proto__','constructor','prototype'].includes(k)))fail('راجع '+label+'.');return Object.fromEntries(keys.map(k=>[txt(k,label,100),data(x[k],label,depth+1)]));}fail('راجع '+label+'.');}
const decimal=(x,label='الدرجة',allowZero=false)=>{if(typeof x!=='string'&&typeof x!=='number')fail('راجع '+label+'.');const s=String(x).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/٫/g,'.');if(!/^\d{1,4}(?:\.\d{1,3})?$/.test(s))fail(label+' يجب أن تكون قيمة عشرية صريحة (حتى ثلاث خانات).');const [a,b='']=s.split('.');const n=Number(a)*1000+Number(b.padEnd(3,'0'));if(!Number.isSafeInteger(n)||n>1000000||n<0||(!allowZero&&n===0))fail('راجع '+label+'.');return n;};
const out=n=>Math.floor(n/1000)+(n%1000?'.'+String(n%1000).padStart(3,'0').replace(/0+$/,''):'');
const modeAliases={'monthly-first':'monthly1','monthly-second':'monthly2','first':'final-first','alternate':'final-alternate','second':'final-second','monthly-one':'monthly1','monthly-two':'monthly2','diagnostic-pre':'remedial-pre','diagnostic-post':'remedial-post','skills':'skill'};
const types={'true-false':'صح / خطأ','multiple-choice':'اختيار من متعدد','fill-blank':'أكمل الفراغ','matching':'التوصيل / المطابقة','short-answer':'إجابة قصيرة','performance':'مهمة أداء'};
const typeAliases={tf:'true-false',trueFalse:'true-false',mcq:'multiple-choice',choice:'multiple-choice',multipleChoice:'multiple-choice',fill:'fill-blank',blank:'fill-blank',match:'matching',essay:'short-answer',short:'short-answer',shortAnswer:'short-answer',performanceTask:'performance'};
const official=new Set(['monthly1','monthly2','final-first','final-alternate','final-second']);
const modes=new Set([...official,'diagnostic','remedial-pre','remedial-post','nafis','skill']);
const modeOf=x=>{const y=modeAliases[x]||x;if(!modes.has(y))fail('نوع تقييم غير مدعوم.');return y;};
const typeOf=x=>{const y=typeAliases[x]||x;if(!Object.hasOwn(types,y))fail('نوع سؤال غير مدعوم.');return y;};
const diffOf=x=>{const m={سهل:'easy',متوسط:'medium',متقدم:'advanced',hard:'advanced',easy:'easy',medium:'medium',advanced:'advanced'};if(!Object.hasOwn(m,x))fail('حدد مستوى الصعوبة المراجع.');return m[x];};
function validatePolicy(input){const p=requirePlain(input,'سياسة التقويم');if(p.approved!==true)fail('يلزم اعتماد مصدر سياسة التقويم قبل الاستخدام.');const assessment=p.assessment;if(!['written','continuous'].includes(assessment))fail('حدد مسار التقويم المعتمد.');const outp={reference:txt(p.reference,'مرجع السياسة',1000),edition:txt(p.edition,'إصدار السياسة',120),approved:true,assessment,modes:{}};
 if(p.nafisDomain!==undefined){if(!['reading','math','science'].includes(p.nafisDomain))fail('مجال نافس غير مدعوم.');outp.nafisDomain=p.nafisDomain;if(p.nafisReference)outp.nafisReference=txt(p.nafisReference,'مرجع نواتج نافس',1000);}
 if(p.weightMethod!==undefined&&!['outcomes','explicit'].includes(p.weightMethod))fail('طريقة وزن غير مدعومة؛ أدخل أوزانًا موثقة أو وزنًا بحسب النواتج.');outp.weightMethod=p.weightMethod||'outcomes';if(p.manualOnlyMatching===true)outp.manualOnlyMatching=true;
 const modeInput=requirePlain(p.modes,'سياسات الأنماط');for(const [k,v] of Object.entries(modeInput)){const mode=modeOf(k);if(Object.hasOwn(outp.modes,mode))fail('سياسة نمط مكررة.');requirePlain(v,'سياسة '+mode);const o={};if(v.reference)o.reference=txt(v.reference,'مرجع النمط',1000);if(v.total!==undefined&&v.total!==null)o.total=out(decimal(v.total,'الدرجة المعتمدة'));if(v.minutes!==undefined)o.minutes=count(v.minutes,'الوقت المعتمد بالدقائق',1,300);if(v.minItemsPerSkill!==undefined)o.minItemsPerSkill=count(v.minItemsPerSkill,'عدد فقرات كل ناتج',1,20);if(v.minItems!==undefined)o.minItems=count(v.minItems,'الحد الأدنى للفقرات',1,200);if(v.maxItems!==undefined)o.maxItems=count(v.maxItems,'الحد الأعلى للفقرات',1,200);if(v.itemCount!==undefined)o.itemCount=count(v.itemCount,'عدد الفقرات المعتمد',1,200);if(o.minItems&&o.maxItems&&o.minItems>o.maxItems||o.itemCount&&((o.minItems&&o.itemCount<o.minItems)||(o.maxItems&&o.itemCount>o.maxItems)))fail('تعارض حدود عدد الفقرات.');if(v.types){o.types=list(v.types,'أنواع الأسئلة المعتمدة',1,6).map(typeOf);unique(o.types,'أنواع الأسئلة');}if(v.allowedSemesters){o.allowedSemesters=list(v.allowedSemesters,'الفصول المسموحة',1,2).map(x=>count(x,'الفصل الدراسي',1,2));unique(o.allowedSemesters,'الفصول');}outp.modes[mode]=o;}
 if(!Object.keys(outp.modes).length)fail('لا توجد سياسة نمط معتمدة.');return outp;
}
function visualSpec(raw){
 requirePlain(raw,'الرسم');
 const fields=Object.keys(raw).sort().join(',');
 if(raw.kind==='count'&&['groups,kind','fruit,groups,kind'].includes(fields)&&(!Object.hasOwn(raw,'fruit')||['orange','apple'].includes(raw.fruit))&&Array.isArray(raw.groups)&&raw.groups.length>=1&&raw.groups.length<=2&&raw.groups.every(n=>Number.isInteger(n)&&n>=1&&n<=20))return {kind:'count',groups:[...raw.groups],...(raw.fruit?{fruit:raw.fruit}:{})};
 if(raw.kind==='subtract'&&['kind,removed,total','fruit,kind,removed,total'].includes(fields)&&(!Object.hasOwn(raw,'fruit')||['orange','apple'].includes(raw.fruit))&&Number.isInteger(raw.total)&&Number.isInteger(raw.removed)&&raw.total>=2&&raw.total<=20&&raw.removed>=1&&raw.removed<raw.total)return {kind:'subtract',total:raw.total,removed:raw.removed,...(raw.fruit?{fruit:raw.fruit}:{})};
 if(raw.kind==='weather'&&fields==='kind,target'&&['sun','rain','snow','wind','cloud'].includes(raw.target))return {kind:'weather',target:raw.target};
 if(raw.kind==='plant'&&fields==='kind,target'&&['root','stem','leaf','seed'].includes(raw.target))return {kind:'plant',target:raw.target};
 if(raw.kind==='face'&&fields==='kind,target'&&['eyes','nose','mouth'].includes(raw.target))return {kind:'face',target:raw.target};
 if(raw.kind==='object'&&fields==='kind,target'&&['book','pencil','door','eye','apple','orange','sun','camel','fish','duck'].includes(raw.target))return {kind:'object',target:raw.target};
 if(raw.kind==='objectChoices'&&fields==='kind,targets'&&Array.isArray(raw.targets)&&raw.targets.length===3&&new Set(raw.targets).size===3&&raw.targets.every(t=>['book','pencil','door','eye','apple','orange','sun','camel','fish','duck'].includes(t)))return {kind:'objectChoices',targets:[...raw.targets]};
 if(raw.kind==='clock'&&fields==='hour,kind'&&Number.isInteger(raw.hour)&&raw.hour>=1&&raw.hour<=12)return {kind:'clock',hour:raw.hour};
 if(raw.kind==='money'&&fields==='kind,values'&&Array.isArray(raw.values)&&raw.values.length>=2&&raw.values.length<=6&&raw.values.every(n=>[1,2,5,10,50].includes(n)))return {kind:'money',values:[...raw.values]};
 if(raw.kind==='dayNight'&&fields==='kind,target'&&['lit','dark'].includes(raw.target))return {kind:'dayNight',target:raw.target};
 fail('الرسم غير مدعوم؛ استخدم عناصر العد أو مخطط النبات أو الوجه أو الأشياء.');
}
function normalizeMatching(raw){
 let pairs;if(plain(raw))pairs=Object.entries(raw);else if(Array.isArray(raw))pairs=raw.map(v=>{
  if(Array.isArray(v)&&v.length===2)return v;
  if(plain(v)&&Object.keys(v).length===2&&Object.hasOwn(v,'term')&&Object.hasOwn(v,'definition'))return [v.term,v.definition];
  if(typeof v==='string'){let ix=v.indexOf('|');if(ix<0)ix=v.indexOf(':');if(ix>0)return [v.slice(0,ix),v.slice(ix+1)];}
  fail('أدخل كل زوج صريحًا: عنصر | ما يناسبه.');
 });else fail('أدخل أزواج توصيل صريحة.');
 if(pairs.length<2||pairs.length>6)fail('التوصيل يحتاج من زوجين إلى ستة أزواج.');
 const cleanPairs=pairs.map(([a,b])=>[txt(a,'عنصر التوصيل',100),txt(b,'المطابق',120)]);
 for(const side of [0,1])unique(cleanPairs.map(x=>x[side].normalize('NFKC').replace(/[\p{M}ـ]/gu,'').replace(/\s+/gu,' ').toLowerCase().trim()),'أزواج التوصيل غير الملتبسة');
 if(cleanPairs.some(([a])=>['__proto__','constructor','prototype'].includes(a)))fail('عنصر التوصيل غير صالح.');
 return Object.fromEntries(cleanPairs);
}
function validateItem(raw,skill){requirePlain(raw,'البند');const type=typeOf(raw.type),difficulty=diffOf(raw.difficulty),estimatedMinutes=typeof raw.estimatedMinutes==='number'&&Number.isFinite(raw.estimatedMinutes)&&raw.estimatedMinutes>0&&raw.estimatedMinutes<=60?raw.estimatedMinutes:fail('حدد زمن البند المتوقع.');const answer=data(raw.answer,'الإجابة'),rubric=data(raw.rubric,'سلم التصحيح');if(answer===null||rubric===null)fail('لا بند دون إجابة معيارية وسلم مراجَع.');
 const r={id:id(raw.id,'البند'),type,prompt:txt(raw.prompt,'نص البند',12000),answer,rubric,difficulty,estimatedMinutes};
 if(raw.visual!==undefined)r.visual=visualSpec(raw.visual);
 if(raw.reference!==undefined)r.reference=txt(raw.reference,'مرجع البند',1000);
 if(type==='multiple-choice'){r.options=list(raw.options,'خيارات البند',2,8).map(v=>txt(v,'خيار البند',1500));unique(r.options,'الخيارات');if(typeof answer!=='string'||!r.options.includes(answer))fail('الإجابة الصحيحة للاختيار يجب أن تطابق خيارًا واحدًا.');}
 else if(raw.options!==undefined)fail('الخيارات لهذا النوع غير مدعومة.');
 if(raw.monthlyOptions!==undefined){if(type!=='multiple-choice')fail('بدائل الخيارات الشهرية للاختيار من متعدد فقط.');const opts=list(raw.monthlyOptions,'خيارات شهرية مراجعة',4,4).map(v=>txt(v,'خيار شهري',1500));unique(opts,'خيارات شهرية');if(!opts.includes(answer)||r.options.some(o=>!opts.includes(o)))fail('الخيارات الشهرية لا تحافظ على الإجابة والخيارات المراجعة.');r.monthlyOptions=opts;}
 if(type==='true-false'&&typeof answer!=='boolean'&&!['صح','خطأ','صحيح','خاطئ','true','false'].includes(answer))fail('إجابة صح/خطأ غير صحيحة.');
 if(type==='matching'){if(raw.visual!==undefined)fail('التوصيل المصور يحتاج صورًا لكل زوج؛ استخدم التوصيل النصي هنا.');r.answer=normalizeMatching(answer);}
 if(type==='performance'&&!(plain(rubric)&&Array.isArray(rubric.levels)&&rubric.levels.length>=2))fail('مهمة الأداء تتطلب مستويات وصفية مرتبة من معيارها.');
 if(plain(rubric)&&rubric.levels){rubric.levels=list(rubric.levels,'مستويات الأداء',2,12).map(x=>txt(x,'مستوى الأداء',200));unique(rubric.levels,'مستويات الأداء');}
 return r;
}
const normalizedContent=x=>typeof x==='string'?x.normalize('NFKC').replace(/[\p{M}\p{Cf}ـ]/gu,'').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[\p{P}\s]+/gu,' ').trim().toLowerCase():Array.isArray(x)?x.map(normalizedContent):plain(x)?Object.fromEntries(Object.entries(x).map(([k,v])=>[normalizedContent(k),normalizedContent(v)])):x;
const contentIdentity=i=>hash({type:i.type,prompt:normalizedContent(i.prompt),options:(i.options||[]).map(normalizedContent).sort(),visual:i.visual||null,...(i.type==='matching'?{terms:Object.keys(i.answer).map(normalizedContent).sort(),definitions:Object.values(i.answer).map(normalizedContent).sort()}:{})});
function validateSource(input,grade,subject){requirePlain(input,'مصدر المنهج');grade=count(grade??input.grade,'الصف',1,6);subject=txt(subject??input.subject,'المادة',120);if(input.grade!==undefined&&input.grade!==grade||input.subject!==undefined&&input.subject!==subject)fail('المصدر لا يطابق الصف والمادة.');
 const policy=validatePolicy(input.policy),skills=[],items=[],contentIds=new Set(),lessons=list(input.lessons,'الدروس المراجعة',1,80).map(l=>{requirePlain(l,'الدرس');const lesson={id:id(l.id,'الدرس'),title:txt(l.title,'عنوان الدرس',400),page:txt(String(l.page??''),'صفحة/نطاق الدرس',120),skills:list(l.skills,'نواتج الدرس',1,100).map(s=>{requirePlain(s,'ناتج التعلم');const skill={id:id(s.id,'ناتج التعلم'),text:txt(s.text,'نص ناتج التعلم',2000),criterion:data(s.criterion,'معيار القياس'),reference:txt(s.reference,'مرجع ناتج التعلم',1000),weight:out(decimal(s.weight??1,'وزن الناتج'))};if(skill.criterion===null)fail('لا بد من معيار قياس موثق.');if(policy.weightMethod==='explicit'&&s.weight===undefined)fail('الوزن الصريح مفقود لناتج موثق.');skills.push(skill.id);skill.items=list(s.items,'بنك بنود الناتج المراجع',1,250).map(x=>{const item=validateItem(x,skill),fp=contentIdentity(item);if(contentIds.has(fp))fail('بند مكرر بالمحتوى نفسه أو خيارات معاد ترتيبها؛ أضف سؤالًا مختلفًا بالفعل.');contentIds.add(fp);items.push(item.id);return item;});return skill;})};return lesson;});
 unique(lessons.map(l=>l.id),'الدروس');unique(skills,'نواتج التعلم');unique(items,'معرفات البنود');if(items.length>5000||skills.length>300)fail('المصدر كبير؛ قسّم المقرر لمصادر مراجعة أصغر.');
 const result={grade,subject,title:txt(input.title,'اسم المنهج',400),edition:txt(input.edition,'طبعة المنهج',120),reference:txt(input.reference,'مرجع المنهج',1000),lessons,policy};
 return result;
}
function selected(source,req){let lessons;if(req.lessonIds!==undefined){if(req.fromLessonId!==undefined||req.toLessonId!==undefined)fail('اختر طريقة واحدة لنطاق الدروس.');const ids=list(req.lessonIds,'الدروس المختارة',1,80).map(x=>id(x,'الدرس'));unique(ids,'الدروس المختارة');lessons=source.lessons.filter(l=>ids.includes(l.id));if(lessons.length!==ids.length)fail('درس خارج المصدر المعتمد.');}else{const from=req.fromLessonId===undefined?0:source.lessons.findIndex(x=>x.id===req.fromLessonId),to=source.lessons.findIndex(x=>x.id===req.toLessonId);if(from<0||to<from)fail('راجع نطاق الدروس الفعلي.');lessons=source.lessons.slice(from,to+1);}
 const all=lessons.flatMap(l=>l.skills.map(s=>({...s,lessonId:l.id,lessonTitle:l.title,page:l.page})));let skills=all;if(req.skillIds!==undefined){const ids=list(req.skillIds,'النواتج المختارة',1,300).map(x=>id(x,'ناتج'));unique(ids,'النواتج');skills=all.filter(s=>ids.includes(s.id));if(skills.length!==ids.length)fail('ناتج خارج نطاق الدروس المحدد.');}
 return {lessons,skills,all};
}
function policyFor(s,req,mode){const policy=s.policy,p=policy.modes[mode];if(!p)fail('لا توجد سياسة معتمدة لهذا النمط.');const semester=count(req.semester??1,'الفصل الدراسي',1,2);if(mode==='final-second'&&semester!==2||p.allowedSemesters&&!p.allowedSemesters.includes(semester))fail('هذا النمط غير متاح للفصل المحدد.');
 const grade=s.grade,subject=s.subject.toLowerCase();if(official.has(mode)){if(policy.assessment!=='written')fail('المادة تراكمية مهارية؛ لا اختبار تحريري رسمي.');if(grade<=2&&!/(رياضيات|لغتي|لغة عربية|اللغة العربية|arabic|math)/i.test(subject))fail('الصف الأول والثاني لا يُفرض عليهما اختبار تحريري رسمي لهذه المادة.');if(mode.startsWith('final')&&grade>2&&!/(رياضيات|لغتي|لغة عربية|اللغة العربية|إنجليزي|انجليزي|اللغة الإنجليزية|علوم|arabic|math|english|science)/i.test(subject))fail('المادة ليست ضمن مسار الختامي المعتمد لهذه الصفوف.');if(p.total===undefined||p.minutes===undefined||!p.minItemsPerSkill||!p.types)fail('ينقص الإطار الرسمي المعتمد: الدرجة/الزمن/الأنواع/تمثيل النواتج.');if(mode.startsWith('final')&&p.minItemsPerSkill<3)fail('تمثيل الناتج أقل من الإطار المطلوب للاختبار الختامي.');}
 if(mode==='nafis'){const domain=policy.nafisDomain,allowed=grade===3?['reading','math']:grade===6?['reading','math','science']:[];if(!allowed.includes(domain)||!(p.reference||policy.nafisReference))fail('تدريب نافس المتوافق يتطلب صفًا ومجالًا ومرجع نواتج رسميًا موثقًا.');const expected={reading:/(لغتي|قراءة|لغة عربية|اللغة العربية|reading|arabic)/i,math:/(رياضيات|math)/i,science:/(علوم|science)/i};if(!expected[domain].test(subject))fail('مجال نافس لا يطابق المادة.');}
 const qualitative=mode==='skill';if(qualitative&&policy.assessment!=='continuous')fail('استخدم القياس المخصص لهذه المادة وفق السياسة.');const total=qualitative?null:decimal(official.has(mode)?p.total:req.total??p.total,'الدرجة الكلية');if(official.has(mode)&&req.total!==undefined&&decimal(req.total)!==total)fail('الدرجة الرسمية لا تطابق السياسة المعتمدة.');
 const minutes=count(official.has(mode)?p.minutes:req.minutes??p.minutes,'وقت التقييم بالدقائق',1,300);if(official.has(mode)&&req.minutes!==undefined&&req.minutes!==minutes)fail('زمن التقييم الرسمي لا يطابق السياسة.');
 const typesAllowed=mode==='nafis'?['multiple-choice']:qualitative?['performance']:p.types||Object.keys(types).filter(x=>x!=='performance');if(official.has(mode)&&typesAllowed.includes('performance'))fail('مهمة الأداء ليست بندًا تحريريًا رسميًا من هذا المحرك.');
 return {p,semester,total,minutes,typesAllowed,qualitative,min:p.minItemsPerSkill||1};
}
function code(n){const arabic=['أ','ب','ج','د','هـ','و','ز','ح','ط','ي','ك','ل','م','ن','س','ع','ف','ص','ق','ر'];return arabic[n]||'نموذج '+(n+1);}
function bundles(skills,typesAllowed,n,paired=false){const width=paired?n*2:n;const result=[];for(const s of skills)for(const type of typesAllowed)for(const difficulty of ['medium','easy','advanced']){const pool=s.items.filter(x=>x.type===type&&x.difficulty===difficulty).sort((a,b)=>a.estimatedMinutes-b.estimatedMinutes||a.id.localeCompare(b.id));for(let i=0;i+width<=pool.length;i+=width){const items=pool.slice(i,i+width);result.push({skill:s,type,difficulty,items,minutes:Math.max(...items.map(x=>x.estimatedMinutes)),key:s.id+'|'+type+'|'+difficulty+'|'+i});}}return result;}
function distribution(req,typesAllowed,total){if(req.distribution===undefined)return null;const out=list(req.distribution,'توزيع الأنواع',1,6).map(d=>{requirePlain(d,'توزيع النوع');const type=typeOf(d.type);if(!typesAllowed.includes(type))fail('نوع غير مسموح في نمط التقييم.');const n=count(d.count,'عدد البنود',1,200);if((d.mark!==undefined)===(d.marks!==undefined))fail('حدد درجة موحدة أو درجات مفردة لكل نوع.');const marks=d.marks!==undefined?list(d.marks,'درجات البنود',n,n).map(x=>decimal(x)):Array(n).fill(decimal(d.mark));return {type,marks};});unique(out.map(d=>d.type),'أنواع التوزيع');if(out.reduce((sum,d)=>sum+d.marks.reduce((a,b)=>a+b,0),0)!==total)fail('مجموع درجات الأنواع لا يطابق الدرجة الكلية بدقة.');return out;}
const partialAllowed=(mode,req)=>!official.has(mode)&&mode!=='nafis'&&req.partialCoverageReviewed===true&&typeof req.excludedSkillReason==='string'&&!!req.excludedSkillReason.trim();
// Fixed type counts + minimum per outcome are a capacitated matching problem.
// Min-cost flow rewards meeting every minimum before minimizing estimated time;
// never greedily consume the sole available type of another target outcome.
function manualSlots(pool,skills,distribution,info,partial){
 const T=distribution.map(x=>x.type),N=2+skills.length+T.length,src=0,sink=N-1,g=Array.from({length:N},()=>[]),need=distribution.reduce((n,d)=>n+d.marks.length,0),big=1000000000;
 const edge=(u,v,cap,cost,item=null)=>{const a={v,cap,cost,rev:g[v].length,item},b={v:u,cap:0,cost:-cost,rev:g[u].length,item:null};g[u].push(a);g[v].push(b);return a;};
 skills.forEach((s,j)=>{edge(src,j+1,info.min,0);edge(src,j+1,need,big);});
 const candidates=[];for(const b of pool){const i=skills.findIndex(s=>s.id===b.skill.id),j=T.indexOf(b.type);if(i<0||j<0)continue;const e=edge(i+1,skills.length+1+j,1,Math.round(b.minutes*100000),b);candidates.push(e);}
 distribution.forEach((d,j)=>edge(skills.length+1+j,sink,d.marks.length,0));
 let flown=0;while(flown<need){const dist=Array(N).fill(Infinity),prev=Array(N),inqueue=Array(N).fill(false),q=[src];dist[src]=0;inqueue[src]=true;for(let i=0;i<q.length;i++){const u=q[i];inqueue[u]=false;for(let j=0;j<g[u].length;j++){const e=g[u][j];if(e.cap>0&&dist[u]+e.cost<dist[e.v]){dist[e.v]=dist[u]+e.cost;prev[e.v]=[u,j];if(!inqueue[e.v]){inqueue[e.v]=true;q.push(e.v);}}}}if(!prev[sink])break;for(let v=sink;v!==src;){const [u,j]=prev[v],e=g[u][j];e.cap--;g[v][e.rev].cap++;v=u;}flown++;}
 if(flown!==need)fail('بنك البنود المراجعة لا يكفي لتوزيع الأنواع عبر النماذج.');
 const chosen=candidates.filter(e=>e.cap===0).map(e=>e.item),counts=new Map(skills.map(s=>[s.id,0]));let minutes=0;for(const b of chosen){counts.set(b.skill.id,counts.get(b.skill.id)+1);minutes+=b.minutes;}
 if(minutes>info.minutes+1e-8)fail('التوزيع يتجاوز الوقت المحدد؛ راجع الزمن أو عدد البنود.');const missing=skills.filter(s=>counts.get(s.id)<info.min);if(missing.length&&!partial)fail('توزيع الأنواع لا يستوفي الحد المطلوب لنواتج: '+missing.map(x=>x.id).join('، '));
 return {chosen,counts,minutes};
}
function chooseSlots(pool,scope,info,req,mode,manual){const {skills,all}=scope,counts=new Map(skills.map(s=>[s.id,0])),chosen=[],used=new Set(),remaining=manual?new Map(manual.map(t=>[t.type,t.marks.length])):null,partial=partialAllowed(mode,req);let minutes=0;
 if(skills.length!==all.length&&!partial)fail('استبعاد نواتج ضمن الدروس يتطلب مراجعة النطاق الجزئي صراحة؛ الرسمي يتطلب تغطية كاملة.');
 const maxItems=info.p.itemCount||info.p.maxItems||200,minItems=info.p.itemCount||info.p.minItems||1;
 const required=skills.length*info.min,totalManual=manual?.reduce((n,d)=>n+d.marks.length,0);if(manual&&((totalManual<required&&!partial)||totalManual>maxItems||totalManual<minItems||info.p.itemCount&&totalManual!==info.p.itemCount))fail('عدد البنود لا يستوفي إطار تمثيل النواتج.');
 if(manual)return manualSlots(pool,skills,manual,info,partial);
 const available=(s=null)=>pool.filter(b=>!used.has(b.key)&&(!s||b.skill.id===s)&&(!remaining||remaining.get(b.type)>0)&&minutes+b.minutes<=info.minutes+1e-8);
 const select=b=>{chosen.push(b);used.add(b.key);counts.set(b.skill.id,counts.get(b.skill.id)+1);minutes+=b.minutes;if(remaining)remaining.set(b.type,remaining.get(b.type)-1);};
 // Prioritize constrained outcomes/types first; deterministic and no duplicate question reuse.
 for(let r=0;r<info.min;r++){const todo=skills.filter(s=>counts.get(s.id)<=r).sort((a,b)=>available(a.id).length-available(b.id).length||a.id.localeCompare(b.id));for(const s of todo){if(chosen.length>=maxItems||manual&&chosen.length>=totalManual)break;const candidates=available(s.id).sort((a,b)=>{const c=remaining?available().filter(x=>x.type===a.type).length-remaining.get(a.type)-(available().filter(x=>x.type===b.type).length-remaining.get(b.type)):0;return c||a.minutes-b.minutes||a.key.localeCompare(b.key);});if(candidates.length)select(candidates[0]);}}
 const missing=skills.filter(s=>counts.get(s.id)<info.min);if(missing.length&&!partial)fail('الوقت أو البنك لا يكفي لتمثيل النواتج: '+missing.map(s=>s.id).join('، ')+'؛ ضيّق النطاق أو زد البنود/الوقت.');
 const desired=manual?totalManual:info.p.itemCount||Math.max(minItems,required,Math.min(maxItems,info.qualitative?required:Math.ceil(info.total/1000)));
 while(chosen.length<desired&&chosen.length<maxItems){const candidates=available().sort((a,b)=>(counts.get(a.skill.id)/decimal(a.skill.weight)-counts.get(b.skill.id)/decimal(b.skill.weight))||a.minutes-b.minutes||a.key.localeCompare(b.key));if(!candidates.length)break;select(candidates[0]);}
 if(!chosen.length||chosen.length<minItems||manual&&chosen.length!==totalManual||info.p.itemCount&&chosen.length!==info.p.itemCount||remaining&&[...remaining.values()].some(n=>n!==0))fail('تعذر استيفاء التوزيع من بنود متوازية وفريدة داخل الوقت المحدد.');
 return {chosen,counts,minutes};
}
function allocate(total,chosen){if(total<chosen.length)fail('الدرجة الكلية لا تكفي لمنح كل فقرة درجة موجبة بدقة.');const map=new Map();for(const b of chosen){if(!map.has(b.skill.id))map.set(b.skill.id,[]);map.get(b.skill.id).push(b);}const weight=[...map.values()].reduce((n,bs)=>n+decimal(bs[0].skill.weight),0);let remaining=total-chosen.length;const allocation=new Map(),rem=[];let used=0;
 for(const [key,bs] of map){const exact=BigInt(remaining)*BigInt(decimal(bs[0].skill.weight)),floor=Number(exact/BigInt(weight));used+=floor;allocation.set(key,floor);rem.push({key,r:exact%BigInt(weight)});}
 rem.sort((a,b)=>a.r===b.r?a.key.localeCompare(b.key):a.r>b.r?-1:1);for(let i=0;i<remaining-used;i++)allocation.set(rem[i].key,allocation.get(rem[i].key)+1);
 const marks=new Map();for(const [key,bs] of map){let n=allocation.get(key);const each=Math.floor(n/bs.length),rest=n%bs.length;bs.forEach((b,i)=>marks.set(b.key,1+each+(i<rest?1:0)));}return marks;
}
function partMarks(rubric,mark){if(!plain(rubric)||!Array.isArray(rubric.parts))return null;const parts=list(rubric.parts,'أجزاء سلم التصحيح',1,16).map(p=>{requirePlain(p,'جزء السلم');return {label:txt(p.label,'عنصر السلم',400),weight:decimal(p.weight,'وزن الجزء')};});if(parts.reduce((n,p)=>n+p.weight,0)!==1000)fail('أوزان أجزاء معيار التصحيح يجب أن تساوي واحدًا.');return parts.map(p=>{const n=BigInt(mark)*BigInt(p.weight);if(n%1000n!==0n)fail('توزيع درجة الجزء لا يطابق الدقة العشرية.');return {label:p.label,mark:out(Number(n/1000n))};});}
// Monthly matching asks for a single question containing N reviewed pairs.
// Build a deterministic pool of distinct same-skill blocks, not N blocks.
function matchingPairItems(skill,pairCount){
 const output=[];
 for(const difficulty of ['easy','medium','advanced']){
  const originals=skill.items.filter(i=>i.type==='matching'&&i.difficulty===difficulty);
  const terms=new Map(),definitions=new Map(),entries=new Map();
  for(const item of originals)for(const [term,definition] of Object.entries(item.answer)){
   const a=normalizedContent(term),b=normalizedContent(definition),id=JSON.stringify([a,b]);
   if(!terms.has(a))terms.set(a,new Set());if(!definitions.has(b))definitions.set(b,new Set());
   terms.get(a).add(b);definitions.get(b).add(a);
   if(!entries.has(id))entries.set(id,{term,definition,a,b,sources:new Set()});
   entries.get(id).sources.add(item.id);
  }
  const uniquePairs=[...entries.values()].filter(x=>terms.get(x.a).size===1&&definitions.get(x.b).size===1).sort((a,b)=>a.a.localeCompare(b.a));
  if(uniquePairs.length<pairCount)continue;
  const seen=new Set();
  // Sliding windows give parallel distinct forms, using only true reviewed pairs.
  for(let offset=0;offset<Math.min(uniquePairs.length,60);offset++){
   const pairs=Array.from({length:pairCount},(_,j)=>uniquePairs[(offset+j)%uniquePairs.length]);
   const identity=hash(pairs.map(x=>[x.a,x.b]).sort());if(seen.has(identity))continue;seen.add(identity);
   const sourceIds=[...new Set(pairs.flatMap(x=>[...x.sources]))].sort();
   output.push({id:'mp-'+hash([skill.id,difficulty,identity]).slice(0,36),type:'matching',prompt:'اكتب رقم العنصر المناسب أمام ما يطابقه.',answer:Object.fromEntries(pairs.map(x=>[x.term,x.definition])),rubric:'توزع الدرجة على الأزواج المطابقة.',difficulty,estimatedMinutes:Math.max(...originals.filter(i=>sourceIds.includes(i.id)).map(i=>i.estimatedMinutes),pairCount*.55),reference:skill.reference,matchingSourceItemIds:sourceIds});
  }
 }
 return output;
}
function exactPairMarks(mark,pairs){const milli=decimal(mark);if(milli<pairs)fail('درجة المزاوجة لا تكفي لتوزيع درجة موجبة لكل فقرة.');const base=Math.floor(milli/pairs),extra=milli%pairs;return Array.from({length:pairs},(_,i)=>out(base+(i<extra?1:0)));}
function generate(input,request){const source=validateSource(input,request?.grade??input?.grade,request?.subject??input?.subject),req=requirePlain(request,'طلب التقييم'),mode=modeOf(req.mode),info=policyFor(source,req,mode),scope=selected(source,req),n=count(req.variants??req.variantCount??1,'عدد النماذج',1,20),paired=['remedial-pre','remedial-post'].includes(mode);const difficulty=req.difficulty??'any';if(!['any','easy','medium'].includes(difficulty))fail('اختر مستوى الأسئلة: سهل أو متوسط أو جميع المستويات.');const monthly=['monthly1','monthly2'].includes(mode);if(req.showWordBank!==undefined&&(!monthly||typeof req.showWordBank!=='boolean'))fail('إظهار كلمات الفراغ خيار للفترتين الأولى والثانية فقط.');if(req.choiceLayout!==undefined&&!['stacked','inline',...(monthly?['single-row']:[])].includes(req.choiceLayout))fail('اختر ترتيب خيارات صحيحًا.');const matchingPairCount=req.matchingPairCount;const matchingPairMark=req.matchingPairMark===undefined?null:decimal(req.matchingPairMark,'درجة فقرة المزاوجة');if(matchingPairMark!==null&&matchingPairCount===undefined)fail('حدد عدد فقرات المزاوجة مع درجة الفقرة.');if(matchingPairCount!==undefined){if(!official.has(mode))fail('عدد أزواج المزاوجة خاص بالاختبارات التحريرية.');count(matchingPairCount,'عدد فقرات المزاوجة',2,6);if(!info.typesAllowed.includes('matching')||!Array.isArray(req.distribution)||req.distribution.filter(d=>d.type==='matching').length!==1||req.distribution.find(d=>d.type==='matching').count!==1)fail('المزاوجة سؤال واحد، حدد عدد الأزواج ودرجته الكلية.');scope.skills=scope.skills.map(sk=>({...sk,items:sk.items.filter(i=>i.type!=='matching').concat(matchingPairItems(sk,matchingPairCount))}));}const choiceCount=req.choiceCount;if(choiceCount!==undefined&&(!monthly||![3,4].includes(choiceCount)))fail('عدد الخيارات للفترتين: ثلاثة أو أربعة.');let order=null;if(req.questionOrder!==undefined){if(!monthly)fail('تغيير ترتيب المجموعات خاص بالفترتين.');order=list(req.questionOrder,'ترتيب الأسئلة',1,6).map(typeOf);unique(order,'ترتيب الأسئلة');if(order.some(t=>!info.typesAllowed.includes(t)))fail('ترتيب نوع غير مسموح.');}if(paired&&(difficulty!=='any'||req.excludedItemIds!==undefined||req.chosenVariant!==undefined||req.itemEdits!==undefined))fail('القياس العلاجي المرتبط يجب أن يحافظ على المواصفات المتوازية المحفوظة.');const excluded=new Set();if(req.excludedItemIds!==undefined){const ids=list(req.excludedItemIds,'البنود المستبعدة',1,150).map(x=>id(x,'البند المستبعد'));unique(ids,'البنود المستبعدة');const all=new Set(scope.skills.flatMap(s=>s.items.map(i=>i.id)));for(const x of ids){if(!all.has(x))fail('البند المستبعد غير موجود في النطاق المراجع.');excluded.add(x);}}const pool=bundles(scope.skills.map(s=>({...s,items:s.items.filter(i=>!excluded.has(i.id)&&(!choiceCount||i.type!=='multiple-choice'||(choiceCount===4&&i.monthlyOptions?i.monthlyOptions:i.options).length>=choiceCount))})),info.typesAllowed.filter(t=>!(t==='matching'&&source.policy.manualOnlyMatching&&!req.distribution)),n,paired).filter(b=>(difficulty==='any'?( !official.has(mode)||b.difficulty!=='advanced'):b.difficulty===difficulty));if(difficulty!=='any'&&!pool.length)fail('لا توجد فقرات مراجعة كافية بالمستوى المختار؛ اختر مستوى آخر أو قلل عدد النماذج.');if(info.qualitative&&req.distribution!==undefined)fail('مهام الأداء الوصفية لا توزع درجات رقمية.');const manual=info.qualitative?null:distribution(req,info.typesAllowed,info.total),{chosen,counts,minutes}=chooseSlots(pool,scope,info,req,mode,manual);
 // Prefer a restrained visual mix for early grades when an equivalent reviewed
 // alternative is available. Do not change outcomes, type, level, or reserved time.
 if(source.grade<=2&&!paired&&chosen.length>=3){
  const target=Math.max(1,Math.round(chosen.length/3)),visualCount=b=>b.items.filter(x=>x.visual).length/n;
  let current=chosen.reduce((s,b)=>s+visualCount(b),0);
  const used=new Set(chosen.map(b=>b.key));
  for(let i=0;i<chosen.length&&Math.abs(current-target)>.49;i++){
   const old=chosen[i],candidates=pool.filter(b=>!used.has(b.key)&&b.skill.id===old.skill.id&&b.type===old.type&&b.difficulty===old.difficulty&&b.minutes<=old.minutes&&Math.abs(current-visualCount(old)+visualCount(b)-target)<Math.abs(current-target));
   if(!candidates.length)continue;
   candidates.sort((a,b)=>Math.abs(current-visualCount(old)+visualCount(a)-target)-Math.abs(current-visualCount(old)+visualCount(b)-target)||a.key.localeCompare(b.key));
   const next=candidates[0];current+=visualCount(next)-visualCount(old);used.delete(old.key);used.add(next.key);chosen[i]=next;
  }
 }
 if(!info.qualitative){if(manual){const i={};for(const b of chosen){const d=manual.find(x=>x.type===b.type);b.mark=d.marks[i[b.type]||0];i[b.type]=(i[b.type]||0)+1;}}else{const marks=allocate(info.total,chosen);for(const b of chosen)b.mark=marks.get(b.key);}if(chosen.reduce((s,b)=>s+b.mark,0)!==info.total)fail('مجموع غير مطابق.');}
 const typeOrder=manual?manual.map(d=>d.type):info.typesAllowed,slots=[...chosen].sort((a,b)=>typeOrder.indexOf(a.type)-typeOrder.indexOf(b.type)||scope.skills.findIndex(s=>s.id===a.skill.id)-scope.skills.findIndex(s=>s.id===b.skill.id)||a.key.localeCompare(b.key));
 const warnings=scope.all.filter(s=>(counts.get(s.id)||0)<info.min).map(s=>({skillId:s.id,represented:counts.get(s.id)||0,required:info.min,reason:txt(req.excludedSkillReason||'تمثيل جزئي','سبب التمثيل الجزئي',1000)}));
 // Equivalence key does NOT include mode or question identities; pre/post must share
 // exact curriculum, lesson scope, criterion versions, type, difficulty, weights and time.
 const coverage=scope.all.map(s=>({skillId:s.id,lessonId:s.lessonId,reference:s.reference,criterion:s.criterion,weight:s.weight,items:counts.get(s.id)||0,mark:info.qualitative?null:out(slots.filter(b=>b.skill.id===s.id).reduce((x,b)=>x+b.mark,0))}));
 const key=hash({grade:source.grade,subject:source.subject,source:[source.title,source.edition,source.reference],policy:[source.policy.reference,source.policy.edition],semester:info.semester,scope:scope.lessons.map(l=>l.id),coverage,slots:slots.map(b=>({skillId:b.skill.id,type:b.type,difficulty:b.difficulty,mark:info.qualitative?null:out(b.mark),rubrics:b.items.map(x=>hash(x.rubric)).sort()})),minutes:info.minutes});
 const blueprint={mode,semester:info.semester,grade:source.grade,subject:source.subject,source:{title:source.title,edition:source.edition,reference:source.reference,sha256:hash(source)},policy:{reference:source.policy.reference,edition:source.policy.edition,modeReference:info.p.reference||source.policy.reference,assessment:source.policy.assessment,weightMethod:source.policy.weightMethod},lessonIds:scope.lessons.map(l=>l.id),lessons:scope.lessons.map(l=>({id:l.id,title:l.title,page:l.page})),total:info.qualitative?null:out(info.total),minutes:info.minutes,estimatedMinutes:Number(minutes.toFixed(3)),variantCount:n,coverage,comparisonKey:key,qualitative:info.qualitative,partialCoverage:warnings.length>0,distribution:typeOrder.filter(t=>slots.some(b=>b.type===t)).map(type=>({type,count:slots.filter(b=>b.type===type).length,marks:info.qualitative?[]:slots.filter(b=>b.type===type).map(b=>out(b.mark))}))};
 const variants=Array.from({length:n},(_,i)=>({code:code(i),mode,total:blueprint.total,comparisonKey:key,qualitative:info.qualitative,grade:source.grade,subject:source.subject,groups:typeOrder.filter(t=>slots.some(b=>b.type===t)).map(type=>({type,title:types[type],items:slots.filter(b=>b.type===type).map(b=>{const x=b.items[i+(mode==='remedial-post'?n:0)],mark=info.qualitative?null:out(b.mark),parts=info.qualitative?null:partMarks(x.rubric,b.mark);return {id:x.id,skillId:b.skill.id,lessonId:b.skill.lessonId,reference:x.reference||b.skill.reference,prompt:x.prompt,answer:clone(x.answer),rubric:clone(x.rubric),criterion:clone(b.skill.criterion),mark,type,difficulty:x.difficulty,estimatedMinutes:x.estimatedMinutes,...(x.options?{options:[...(monthly&&choiceCount===4&&x.monthlyOptions?x.monthlyOptions:x.options)]}:{}),...(x.visual?{visual:clone(x.visual)}:{}),...(parts?{partMarks:parts}:{}),...(x.matchingSourceItemIds?{matchingSourceItemIds:x.matchingSourceItemIds}:{})};})}))}));

 // An edited question belongs to the teacher's individual draft only. The source,
 // grade, skill, type, difficulty, timing and marks remain immutable.
 // Never substitute teacher-edited items into matched remedial forms.
 if(req.itemEdits!==undefined){
  if(!['monthly1','monthly2','final-first','final-alternate','final-second','diagnostic','skill'].includes(mode))fail('تعديل الفقرة المباشر غير متاح لهذا القياس المرتبط.');
  const edits=list(req.itemEdits,'تعديلات الفقرات',1,150);unique(edits.map(e=>id(requirePlain(e,'تعديل الفقرة').id,'البند')),'تعديلات الفقرات');
  const all=variants.flatMap(v=>v.groups.flatMap(g=>g.items));const original=new Map(all.map(i=>[i.id,i]));
  for(const e of edits){
   if(!Object.keys(e).every(k=>['id','prompt','answer','options','rubric','keepVisual','reviewed'].includes(k))||e.reviewed!==true)fail('راجع الفقرة المعدلة ومطابقتها للناتج والمستوى.');
   const old=original.get(e.id);if(!old)fail('الفقرة المعدلة ليست في المعاينة الحالية.');
   if(old.partMarks)fail('الفقرة ذات سلم الأجزاء تحتاج استبدالًا من البنك المراجع.');
   const x=validateItem({id:old.id,type:old.type,prompt:e.prompt,answer:e.answer,rubric:e.rubric??old.rubric,difficulty:old.difficulty,estimatedMinutes:old.estimatedMinutes,reference:old.reference,...(old.type==='multiple-choice'?{options:e.options}:{}),...(e.keepVisual===true&&old.visual?{visual:old.visual}:{})});
   const revised={...old,...x,teacherEdited:true,originalItemId:old.id};if(!x.visual)delete revised.visual;
   for(const v of variants)for(const g of v.groups){const j=g.items.findIndex(i=>i.id===old.id);if(j>=0)g.items[j]=revised;}
  }
  const contents=variants.flatMap(v=>v.groups.flatMap(g=>g.items.map(i=>contentIdentity(i))));unique(contents,'محتوى الفقرات بعد التعديل');
  // Edited forms remain individually valid; don't imply equivalence with an
  // unedited form or a previous draft merely because the underlying skill matches.
  const editedKey=hash({base:key,edits:edits.map(e=>({id:e.id,prompt:e.prompt,answer:e.answer,options:e.options||null,rubric:e.rubric||null,keepVisual:e.keepVisual===true}))});
  blueprint.comparisonKey=editedKey;for(const v of variants)v.comparisonKey=editedKey;
 }
 if(matchingPairCount)for(const v of variants)for(const g of v.groups)if(g.type==='matching'){if(g.items.length!==1||Object.keys(g.items[0].answer).length!==matchingPairCount)fail('المزاوجة تحتاج سؤالًا واحدًا مطابقًا لعدد الأزواج المحدد.');if(matchingPairMark!==null){if(decimal(g.items[0].mark)!==matchingPairCount*matchingPairMark)fail('مجموع سؤال المزاوجة يجب أن يساوي عدد الفقرات × درجة الفقرة.');g.items[0].matchingPairMarks=Array(matchingPairCount).fill(out(matchingPairMark));}else g.items[0].matchingPairMarks=exactPairMarks(g.items[0].mark,matchingPairCount);}
 if(monthly){
  for(const v of variants){
   for(const g of v.groups){
    if(g.type==='multiple-choice'&&choiceCount)for(const i of g.items){
     if(i.options.length<choiceCount)fail('عدد الخيارات المراجعة لا يكفي. اختر عددًا أقل أو راجع البنك.');
     // Remove only reviewed incorrect options; never invent an option or change the key.
     const keep=i.options.filter(o=>o!==i.answer).slice(0,choiceCount-1);i.options=i.options.filter(o=>o===i.answer||keep.includes(o));
    }
    if(g.type==='fill-blank'&&req.showWordBank!==false){
     const words=g.items.map(i=>typeof i.answer==='string'?i.answer:typeof i.answer==='number'?String(i.answer):fail('أكمل الفراغ يحتاج إجابة واحدة مراجعة.'));
     g.wordBank=words.length>1?words.slice(1).concat(words[0]):words;
    }
    if(g.type==='short-answer'){
     if(g.items.every(i=>/^اذكر\s/u.test(i.prompt)))g.title='اذكر ما يأتي';
     for(const i of g.items){
      const answers=Array.isArray(i.answer)?i.answer:typeof i.answer==='string'?i.answer.split('؛').map(x=>x.trim()):[];
      if(/^اذكر\s/u.test(i.prompt)&&(Array.isArray(i.answer)||/(عاملين|سببين|شيئين|مثالين|اثنين|اثنتين|نوعين|خاصيتين|حالتين|جزأين|عددين|حاجتين|٢|2)/u.test(i.prompt))&&answers.length===2&&answers.every(a=>typeof a==='string'&&a.length>0)&&decimal(i.mark)%2===0){
       i.enumeratedAnswers=answers;i.responsePartMarks=[out(decimal(i.mark)/2),out(decimal(i.mark)/2)];
      }
     }
    }
   }
   if(order)v.groups.sort((a,b)=>(order.includes(a.type)?order.indexOf(a.type):order.length+typeOrder.indexOf(a.type))-(order.includes(b.type)?order.indexOf(b.type):order.length+typeOrder.indexOf(b.type)));
  }
  if(order){const rank=t=>order.includes(t)?order.indexOf(t):order.length+typeOrder.indexOf(t);blueprint.distribution.sort((a,b)=>rank(a.type)-rank(b.type));}
 }
 if(req.chosenVariant!==undefined){const chosen=variants.find(v=>v.code===req.chosenVariant);if(!chosen)fail('اختر أحد النماذج التي عاينتها.');return {blueprint:{...blueprint,variantCount:1,previewVariantCount:n,chosenVariant:chosen.code},variants:[chosen],total:blueprint.total,warnings};}
 return {blueprint,variants,total:blueprint.total,warnings};
}
function scoreReview(form,input){requirePlain(form,'النموذج');requirePlain(input,'رصد الإجابات');const all=list(form.groups,'مجموعات النموذج',1,6).flatMap(g=>list(g.items,'بنود النموذج',1,200));unique(all.map(i=>i.id),'بنود النموذج');const qualitative=form.qualitative===true,status=input.status??'assessed',states=['assessed','absent','deferred','missing','not-assessed'];if(!states.includes(status))fail('حالة القياس غير صحيحة.');const provided=list(input.items||[],'درجات البنود',0,200);unique(provided.map(i=>i.id),'رصد البنود');if(provided.some(i=>!all.some(x=>x.id===i.id)))fail('بند غير موجود في النموذج.');if(status!=='assessed'&&provided.length)fail('الغياب/التأجيل لا يحمل درجات.');
 const result=all.map(i=>{const r=provided.find(x=>x.id===i.id),st=status==='assessed'?(r?.status|| (r?'assessed':'missing')):status;if(!states.includes(st))fail('حالة بند غير صحيحة.');if(st!=='assessed'){if(r&&(r.earned!==undefined&&r.earned!==null||r.descriptor!==undefined))fail('غير المقاس لا يأخذ درجة أو وصفًا.');return {id:i.id,skillId:i.skillId,status:st,earned:null,possible:qualitative?null:out(decimal(i.mark)),descriptor:null};}
 const evidence=r?.evidence?txt(r.evidence,'مرجع الشاهد',1000):null;if(qualitative){if(r.earned!==undefined&&r.earned!==null)fail('لا تحويل للمستوى الوصفي إلى درجة.');const descriptor=txt(r.descriptor,'وصف الأداء',200);if(!i.rubric?.levels?.includes(descriptor))fail('الوصف ليس ضمن معيار الأداء المعتمد.');return {id:i.id,skillId:i.skillId,status:st,earned:null,possible:null,descriptor,evidence,levels:[...i.rubric.levels]};}
 if(r.descriptor!==undefined)fail('استخدم المسار الوصفي للمعيار.');const possible=decimal(i.mark),earned=decimal(r.earned,'الدرجة المكتسبة',true);if(earned>possible)fail('الدرجة المكتسبة تتجاوز المخصصة.');if(earned!==0&&earned!==possible&&(['multiple-choice','true-false','fill-blank'].includes(i.type)||!Array.isArray(i.partMarks)&&!Array.isArray(i.responsePartMarks)&&!Array.isArray(i.matchingPairMarks)))fail('لا درجة جزئية دون سلم صريح لبند غير موضوعي.');
 if(earned!==0&&earned!==possible&&i.matchingPairMarks){if(i.matchingPairMarks.length!==Object.keys(i.answer).length||i.matchingPairMarks.reduce((n,p)=>n+decimal(p),0)!==possible)fail('درجات الأزواج لا تطابق مجموع السؤال.');let sums=new Set([0]);for(const p of i.matchingPairMarks)for(const z of [...sums])sums.add(z+decimal(p));if(!sums.has(earned))fail('الدرجة لا تطابق مجموع فقرات المزاوجة الصحيحة.');}
 if(earned!==0&&earned!==possible&&i.responsePartMarks){if(i.responsePartMarks.length!==2||i.responsePartMarks.reduce((n,p)=>n+decimal(p),0)!==possible||earned!==decimal(i.responsePartMarks[0]))fail('الدرجة الجزئية لا تطابق درجتي الإجابتين.');}
 if(earned!==0&&earned!==possible&&i.partMarks){if(i.partMarks.reduce((n,p)=>n+decimal(p.mark),0)!==possible)fail('سلم الأجزاء لا يطابق درجة البند.');let sums=new Set([0]);for(const p of i.partMarks){const n=decimal(p.mark);for(const x of [...sums])sums.add(x+n);}if(!sums.has(earned))fail('الدرجة الجزئية لا تطابق أجزاء السلم المعلن.');}
 return {id:i.id,skillId:i.skillId,status:st,earned:out(earned),possible:out(possible),descriptor:null,evidence};});
 const perSkill=[...new Set(all.map(i=>i.skillId))].map(skillId=>{const rows=result.filter(x=>x.skillId===skillId),complete=rows.every(x=>x.status==='assessed');return {skillId,complete,earned:qualitative||!complete?null:out(rows.reduce((n,x)=>n+decimal(x.earned,'',true),0)),possible:qualitative?null:out(rows.reduce((n,x)=>n+decimal(x.possible),0)),descriptors:qualitative?rows.filter(x=>x.status==='assessed').map(x=>x.descriptor):[],items:rows};});
 const complete=status==='assessed'&&result.every(i=>i.status==='assessed'),possible=qualitative?null:out(result.reduce((n,i)=>n+decimal(i.possible),0));if(!qualitative&&decimal(form.total)!==decimal(possible))fail('مجموع النموذج غير مطابق.');
 return {status,complete,qualitative,comparisonKey:form.comparisonKey,variant:form.code,mode:form.mode,studentId:input.studentId??null,date:input.date??null,items:result,perSkill,earned:qualitative||!complete?null:out(result.reduce((n,i)=>n+decimal(i.earned,'',true),0)),possible};
}
function validDay(x){if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;const date=new Date(x+'T00:00:00Z');return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===x;}
function comparePrePost(pre,post){const no=reason=>({comparable:false,reason,prePct:null,postPct:null,delta:null});if(!pre||!post||!pre.complete||!post.complete)return no('القياس القبلي أو البعدي غير مكتمل.');if(!pre.studentId||!post.studentId||pre.studentId!==post.studentId)return no('السجلان لطالبين مختلفين.');if(!pre.comparisonKey||pre.comparisonKey!==post.comparisonKey||pre.qualitative!==post.qualitative)return no('المخطط والوزن أو المعيار غير متطابق.');if(pre.mode&&post.mode&&!(pre.mode==='remedial-pre'&&post.mode==='remedial-post'))return no('نوعا القياس غير متوافقين.');if(!validDay(pre.date)||!validDay(post.date)||post.date<=pre.date)return no('تاريخ القياس البعدي يجب أن يلي القبلي.');
 if(pre.qualitative){const transitions=pre.perSkill.map(a=>{const b=post.perSkill.find(x=>x.skillId===a.skillId);return {skillId:a.skillId,from:a.descriptors,to:b?.descriptors||[]};});return {comparable:true,qualitative:true,transitions,prePct:null,postPct:null,delta:null};}
 if(pre.possible!==post.possible||pre.possible===null||decimal(pre.possible)<=0)return no('مقاما القياسين غير متطابقين.');const n=decimal(pre.possible),p=decimal(pre.earned,'',true)/n*100,q=decimal(post.earned,'',true)/n*100;return {comparable:true,qualitative:false,prePct:p,postPct:q,delta:q-p,perSkill:pre.perSkill.map(a=>{const b=post.perSkill.find(x=>x.skillId===a.skillId);if(!b||!a.complete||!b.complete||a.possible!==b.possible)return {skillId:a.skillId,comparable:false};const x=decimal(a.earned,'',true)/decimal(a.possible)*100,y=decimal(b.earned,'',true)/decimal(b.possible)*100;return {skillId:a.skillId,comparable:true,prePct:x,postPct:y,delta:y-x};})};
}
function comparePaired(pairs){list(pairs,'القياسات المزدوجة',0,500);unique(pairs.map(x=>id(x.studentId,'الطالب')),'الطلاب');const reviewed=pairs.map(x=>({studentId:x.studentId,...comparePrePost(x.pre?.studentId===x.studentId?x.pre:null,x.post?.studentId===x.studentId?x.post:null)})),numeric=reviewed.filter(x=>x.comparable&&!x.qualitative),qualitative=reviewed.filter(x=>x.comparable&&x.qualitative);const keys=new Set(pairs.filter((_,i)=>reviewed[i].comparable&&!reviewed[i].qualitative).map(x=>x.pre.comparisonKey));if(keys.size>1)return {n:0,scoped:pairs.length,preMean:null,postMean:null,delta:null,reason:'مخططات مختلفة؛ افصل المجموعات.',reviewed,qualitative};const mean=k=>numeric.length?numeric.reduce((s,x)=>s+x[k],0)/numeric.length:null,p=mean('prePct'),q=mean('postPct');return {n:numeric.length,scoped:pairs.length,preMean:p,postMean:q,delta:p===null?null:q-p,excluded:reviewed.filter(x=>!x.comparable).map(x=>({studentId:x.studentId,reason:x.reason})),qualitative,reviewed};}
function remedialProposal(review,thresholds={}){requirePlain(review,'نتائج الرصد');requirePlain(thresholds,'حدود المعايير');return list(review.perSkill,'أدلة المهارات',1,300).map(s=>{const t=thresholds[s.skillId];if(!s.complete)return {skillId:s.skillId,action:'استكمال القياس الفعلي قبل الحكم',classification:'unavailable'};if(review.qualitative)return {skillId:s.skillId,action:'مراجعة شواهد مستوى الأداء مع معيار المهارة ثم اختيار متابعة أو إثراء',descriptors:s.descriptors,classification:'review'};if(!plain(t)||typeof t.reference!=='string'||!t.reference.trim()||t.minimum===undefined)return {skillId:s.skillId,earned:s.earned,possible:s.possible,action:'راجع البنود والإجابات وشاهد المهارة قبل تحديد هدف العلاج أو الإثراء؛ لا حد إتقان مفترض',classification:'review'};const threshold=decimal(t.minimum,'حد المعيار',true);if(threshold>decimal(s.possible))fail('حد المعيار يتجاوز مقام المهارة.');const below=decimal(s.earned,'',true)<threshold;return {skillId:s.skillId,earned:s.earned,possible:s.possible,criterionReference:txt(t.reference,'مرجع الحد',1000),minimum:out(threshold),classification:below?'proposed-remedial':'proposed-enrichment',action:below?'راجع إجابات البنود لتحديد موضع التعثر، نفّذ نشاطًا علاجيًا مناسبًا للمهارة ثم قياسًا بعديًا مطابقًا':'راجع الشواهد ثم اقترح نشاط إثراء مناسبًا وقياس متابعة؛ لا حكم رسمي على الطالب'};});}
function skillAttempt(input,criterion){requirePlain(input,'محاولة المهارة');requirePlain(criterion,'المعيار الوصفي المعتمد');const levels=list(criterion.levels,'مستويات المعيار',2,12).map(x=>txt(x,'مستوى',200));unique(levels,'المستويات');const status=input.status;if(!['assessed','absent','deferred','missing','not-assessed'].includes(status))fail('حالة محاولة المهارة غير صحيحة.');if(!validDay(input.date))fail('حدّد تاريخ المحاولة الفعلي.');if(input.earned!==undefined||input.score!==undefined)fail('لا تحول المحاولة الوصفية إلى درجة.');let descriptor=null,evidence=null;if(status==='assessed'){descriptor=txt(input.descriptor,'وصف الأداء',200);if(!levels.includes(descriptor))fail('وصف خارج مستويات المعيار.');evidence=txt(input.evidence,'شاهد المحاولة',1000);}else if(input.descriptor!==undefined&&input.descriptor!==null)fail('الغياب/عدم القياس لا ينتج مستوى.');return {studentId:id(input.studentId,'الطالب'),skillId:id(input.skillId,'المهارة'),criterionVersion:txt(criterion.version,'إصدار المعيار',100),criterionReference:txt(criterion.reference,'مرجع المعيار',1000),date:input.date,status,descriptor,evidence,tool:txt(input.tool,'أداة القياس',120),levels,notes:input.notes?txt(input.notes,'ملاحظة',1000):null,next:input.next?txt(input.next,'خطوة المتابعة',1000):null};}
module.exports={validateSource,generate,scoreReview,comparePrePost,comparePaired,remedialProposal,skillAttempt,decimal,modeOf,typeOf};
