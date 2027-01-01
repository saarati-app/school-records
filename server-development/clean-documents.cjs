'use strict';
// Standalone clean authoring contract. The server validates canonical roster,
// source and term, and owns all immutable content and transaction numbering.
const {createHash}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const term=require('./academic-terms.cjs'),data=require('./clean-document-data.json'),ext=require('./v5-meeting-extensions.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})},sha=x=>createHash('sha256').update(x).digest('hex');
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const idRe=/^[\w-]{1,128}$/u,uuid=/^[a-f0-9-]{36}$/i;
const clean=(v,n=500,required=false,multiline=false)=>{if(typeof v!=='string')fail(400,'الحقل غير صحيح');v=v.replace(/\r\n?/g,'\n').trim();if(v.length>n||required&&!v||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(v)||!multiline&&v.includes('\n'))fail(400,'راجع الحقل وطوله');return v;};
const text=(v,n=2000,required=false)=>clean(v??'',n,required,true);
const day=v=>{if(!term.day(v))fail(400,'حدد التاريخ الصحيح');return v;};
const generalIds=[12,15,17,27,39,40,41,42]; // Final-exam package is explicitly separate.
const templates=[...require('../hani-v6-catalog.json').filter(c=>/^t(1[2-9]|2[0-7])$/.test(c.id)),...ext.catalog].filter(x=>x.id!=='t13').map(c=>({id:Number(c.id.slice(1)),title:c.title}));
const roleRefs={'مدير المدرسة':14,'وكيل المدرسة':20,'الوكيل للشؤون التعليمية':14,'الوكيل لشؤون الطلاب':14,'الوكيل للشؤون المدرسية':14};
const committeeRefs={'اللجنة الإدارية':16,'لجنة التوجيه والإرشاد':26,'لجنة التحصيل الدراسي':24,'لجنة التميز':25,'فريق الصندوق المدرسي':22,'فريق الأمن والسلامة':21,'فريق عمل الطلاب ذوي الإعاقة':23};
const deputy=['وكيل المدرسة','الوكيل للشؤون التعليمية','الوكيل لشؤون الطلاب','الوكيل للشؤون المدرسية','وكيل المدرسة للشؤون التعليمية','وكيل المدرسة لشؤون الطلاب','وكيل المدرسة للشؤون المدرسية'];
const role=(key,label='عضو',aliases=[key],all=false)=>({key,label,aliases,all});
const director=role('مدير المدرسة','رئيس اللجنة'),deputies=role('وكلاء المدرسة','أعضاء',deputy,true);
const edu=label=>role('الوكيل للشؤون التعليمية',label,['الوكيل للشؤون التعليمية','وكيل المدرسة للشؤون التعليمية']);
const studentDeputy=label=>role('الوكيل لشؤون الطلاب',label,['الوكيل لشؤون الطلاب','وكيل المدرسة لشؤون الطلاب']);
const schoolDeputy=label=>role('الوكيل للشؤون المدرسية',label,['الوكيل للشؤون المدرسية','وكيل المدرسة للشؤون المدرسية']);
const counselor=label=>role('الموجه الطلابي',label,['الموجه الطلابي','المرشد الطلابي']),activity=label=>role('رائد النشاط',label);
const health=label=>role('المرشد الصحي',label,['المرشد الصحي','الموجه الصحي']),admin=label=>role('المساعد الإداري',label,['المساعد الإداري','مساعد إداري']);
const committees={
 'اللجنة الإدارية':{page:17,roles:[director,deputies,counselor('عضو'),activity('عضو'),admin('مقرر اللجنة')],nominees:3},
 'لجنة التوجيه والإرشاد':{page:19,roles:[studentDeputy('رئيس اللجنة'),edu('عضو'),counselor('مقرر اللجنة')],nominees:3},
 'لجنة التحصيل الدراسي':{page:21,roles:[edu('رئيس اللجنة'),counselor('مقرر اللجنة'),activity('عضو')],nominees:3},
 'لجنة التميز':{page:23,roles:[director,deputies,counselor('عضو'),activity('مقرر اللجنة')],nominees:3},
 'فريق الصندوق المدرسي':{page:25,roles:[schoolDeputy('رئيس الفريق'),counselor('عضو'),activity('عضو'),admin('مقرر الفريق')],nominees:1},
 'فريق الأمن والسلامة':{page:27,roles:[schoolDeputy('رئيس الفريق'),counselor('عضو'),health('عضو')],nominees:2},
 'فريق عمل الطلاب ذوي الإعاقة':{page:29,roles:[studentDeputy('رئيس الفريق'),counselor('عضو'),health('عضو'),role('معلم التربية الخاصة','عضو ومقرر الفريق',['معلم التربية الخاصة','معلم تربية خاصة'])],nominees:2}
};
const defaults={
 12:data.general.find(x=>x[0]==='استراتيجيات التعلم'),
 15:data.general.find(x=>x[0]==='الاستعداد لبداية العام الدراسي'),
 17:data.general.find(x=>x[0]==='الاستعداد لبداية العام الدراسي'),
 39:['','التعريف بمدونة قواعد السلوك الوظيفي وأخلاقيات الوظيفة العامة ومدونة السلوك المهني لشاغلي الوظائف التعليمية.|مناقشة الالتزام بالنزاهة والمسؤولية والاحترام والسرية المهنية والمحافظة على حقوق المستفيدين.|إطلاع الحاضرين على النسخ الرسمية المشار إليها في صفحة المراجع وتوضيح آلية الرجوع إليها.','الالتزام بما ورد في المدونات الرسمية وفق الأنظمة والتعليمات.|توثيق اطلاع الحاضرين وتوقيعهم، ومتابعة ما يتطلبه التطبيق في المدرسة.'],
 40:['','التعريف بالدليل التنظيمي لمدارس التعليم العام والأدوار والاختصاصات الواردة فيه.|مراجعة الإجراءات المدرسية ذات الصلة وتنظيم توثيقها وفق الدليل الإجرائي.|مناقشة صلاحيات مدير المدرسة وفق المرجع الرسمي المعتمد وأثرها في توزيع المسؤوليات.','اطلاع الحاضرين على المراجع الرسمية وتوثيق علمهم بها.|مراجعة الإجراءات والتكليفات بحسب واقع المدرسة والأنظمة السارية.'],
 41:['','الإعداد للاختبارات التحريرية الشهرية للفترة الأولى من الصف الأول الابتدائي إلى الصف السادس، وفق ضوابط التقويم المطبقة على كل صف ومادة.|مراجعة مواعيد الاختبارات الشهرية وتوزيعها وتنوع أدوات التقويم وتهيئة الطلاب لطريقة الإجابة.|تحديد مسؤوليات إعداد الاختبارات الشهرية ومراجعتها وتنفيذها وتوثيق نتائجها.','عقد الاجتماع قبل بداية الاختبارات الشهرية بأسبوع على الأقل وتحديد التاريخين في النظام.|مراجعة الأسئلة وفق المهارات المستهدفة والتعليمات المطبقة، وتوثيق علم المعلمين المشاركين.|مراجعة الأداء بعد الاختبارات الشهرية وتحديد الإجراءات العلاجية.'],
 42:['','الإعداد للاختبارات التحريرية الشهرية للفترة الثانية من الصف الأول الابتدائي إلى الصف السادس، وفق ضوابط التقويم المطبقة على كل صف ومادة.|مراجعة النتائج السابقة والمهارات ذات الأولوية وتحديد توزيع الاختبارات الشهرية ومواعيدها.|تحديد مسؤوليات إعداد الاختبارات الشهرية ومراجعتها وتنفيذها وتوثيق نتائجها.','عقد الاجتماع قبل بداية الاختبارات الشهرية بأسبوع على الأقل وتحديد التاريخين في النظام.|مراجعة الأسئلة وفق المهارات المستهدفة والتعليمات المطبقة، وتوثيق علم المعلمين المشاركين.|مراجعة الأداء بعد الاختبارات الشهرية وتحديد الإجراءات العلاجية.']
};
const lineList=v=>String(v||'').split('|').join('\n');
const sourceBytes=n=>{if(!templates.some(t=>t.id===n))fail(404,'القالب غير معتمد');return fs.readFileSync(path.join(__dirname,'..','templates4985','identity-'+n+'.pdf'));};
// Suggestions are editable form aids only. They are never stored as adopted
// decisions until the director explicitly inserts/reviews and submits them.
const decisionSuggestions={
 12:'تحديد الاستراتيجيات الملائمة للمهارات المستهدفة ومتابعة أثرها في تقدم الطلاب.\nتنظيم تبادل الخبرات ومراجعة الشواهد في الاجتماع القادم.',
 14:'إطلاع المكلفين على الأوصاف الوظيفية ذات الصلة وتوثيق علمهم بها.\nمتابعة تنفيذ المسؤوليات المسندة وفق الصلاحيات المعتمدة.',
 15:'تحديد الاحتياجات اللازمة لاستقبال الطلاب ومتابعة استكمالها.\nمتابعة الجداول وانتظام الدراسة خلال الأيام الأولى.',
 16:'توزيع إجراءات متابعة العمل حسب المسؤوليات الفعلية وتحديد مواعيد المراجعة.\nرفع المعوقات التي تحتاج دعمًا للجهة المختصة.',
 17:'إعداد برنامج تهيئة مناسب للطلاب المستجدين ومتابعة تكيفهم.\nمراجعة جاهزية الفصول والمرافق وتوثيق الملاحظات.',
 18:'مراجعة تشكيل اللجان المنطبقة على المدرسة وإعداد القرارات الخاصة بكل لجنة بعد التحقق من الأعضاء والصلاحيات.\nتحديد آلية متابعة أعمال اللجان.',
 19:'حصر فرق العمل المطلوبة وتحديد مخرجاتها ومواعيد المتابعة.\nإعداد قرارات التشكيل حسب الأعضاء الفعليين والاختصاصات.',
 20:'مراجعة توزيع الأعمال حسب الاختصاصات والاحتياجات الفعلية.\nإبلاغ المكلفين بالتكليفات المعتمدة ومتابعة التنفيذ.',
 21:'مراجعة إجراءات السلامة والإخلاء وتحديد الاحتياجات والبلاغات.\nجدولة التوعية والتدريب ومتابعة معالجة الملاحظات.',
 22:'حصر الاحتياجات والأولويات ومراجعة المستندات وفق الضوابط والصلاحيات.\nرفع المقترحات للجهة المخولة ومتابعة التقارير.',
 23:'تحديد احتياجات الدعم والتيسيرات للحالات الفعلية إن وجدت، بالتنسيق مع المختصين.\nمتابعة أثر الدعم ومراجعة الخطة.',
 24:'تحديد المهارات ذات الأولوية وخطط المعالجة والإثراء ووسائل قياس التحسن.\nمراجعة نتائج التقويم البعدي وتحديث الإجراءات.',
 25:'تحديد أولويات التحسين ومؤشرات المتابعة والشواهد المتحققة.\nمراجعة تقدم الخطة في الموعد المحدد.',
 26:'متابعة الحضور والسلوك وتحديد إجراءات الدعم والتواصل مع أولياء الأمور للحالات الفعلية.\nتوثيق المتابعة ومراجعة أثرها.',
 27:'تحديد إجراءات تحسين متابعة الواجبات والتصحيح والتغذية الراجعة.\nمراجعة عينات المتابعة اللاحقة وقياس التحسن.',
 39:'توثيق اطلاع الحاضرين على مدونات السلوك الوظيفي المعتمدة.\nمتابعة تطبيق المتطلبات ذات الصلة وفق التعليمات.',
 40:'توثيق اطلاع الحاضرين على الأدلة الرسمية ذات الصلة.\nمراجعة توزيع المسؤوليات والإجراءات وفق اختصاصات المدرسة الفعلية.',
 41:'تحديد موعد الاختبارات التحريرية الشهرية للفترة الأولى ومراجعة إعدادها وفق الضوابط المطبقة.\nمتابعة النتائج والإجراءات العلاجية بعد التنفيذ.',
 42:'تحديد موعد الاختبارات التحريرية الشهرية للفترة الثانية ومراجعة المهارات المستهدفة وإعدادها وفق الضوابط المطبقة.\nمتابعة النتائج والإجراءات العلاجية بعد التنفيذ.'
};
// الدليل التنظيمي لمدارس التعليم العام، ص 29: فريق عمل التربية الخاصة. 
// Meaning-preserving summary, not a claim that any particular school has this program.
const specialEducationTasks='المساهمة في تقييم الطلاب ذوي الإعاقة وتشخيص احتياجاتهم.\nتحديد استحقاق الخدمات وفق نتائج التقييم والتشخيص.\nاقتراح البيئة التعليمية الأنسب لكل طالب مستهدف.\nمراجعة الخدمات المقدمة، بما فيها غرف المصادر، وقياس أثرها.\nإحالة الحالات إلى مراكز الدعم المتخصصة عند الضرورة.\nمراجعة الخطط التربوية الفردية دوريًا.\nرصد تقدم الطلاب ذوي صعوبات التعلم والإعاقة، ولا سيما المستفيدين المستهدفين.\nتوعية وتدريب العاملين بالمدرسة حول برامج التربية الخاصة وأساليب التعامل الملائمة.';
const committeeTasks=name=>name==='فريق عمل الطلاب ذوي الإعاقة'?specialEducationTasks:lineList(data.committees[name]?.[1]);
// Umbrella meetings coordinate formation/assignment; they do not appoint an
// attendee to any specific committee or assign a job title. Specific decisions
// and actual incumbents remain in the separately selected role/committee path.
const genericDuties={
 14:{purpose:'مراجعة الوصف الوظيفي',tasks:'مراجعة الوصف الوظيفي المتعلق بالمسؤوليات المسندة فعليًا.\nتوضيح حدود الاختصاص وآلية التنسيق ورفع الاستفسارات إلى مدير المدرسة.\nتوثيق الاطلاع ومتابعة تنفيذ المسؤوليات وفق التكليفات المعتمدة.'},
 18:{purpose:'متابعة إعداد تشكيل اللجان',tasks:'مراجعة اللجان التي تنطبق على المرحلة واحتياج المدرسة وفق الدليل التنظيمي.\nالتحقق من الأدوار المطلوبة والأعضاء المرشحين فعليًا ورفع الملاحظات للمدير.\nالمساهمة في إعداد قرارات التشكيل المستقلة وخطة المتابعة قبل اعتمادها؛ لا يعد هذا المحضر قرار تعيين في لجنة محددة.'},
 19:{purpose:'متابعة إعداد تشكيل فرق العمل',tasks:'حصر فرق العمل الملائمة للمدرسة وبيان نطاق عمل كل فريق.\nمراجعة الأدوار والمهام المطلوبة والأعضاء المرشحين فعليًا مع المدير.\nالمساهمة في إعداد قرارات التشكيل المستقلة ومواعيد المتابعة والتقارير؛ لا يعد هذا المحضر قرار تعيين في فريق محدد.'},
 20:{purpose:'متابعة توزيع الأعمال',tasks:'حصر الأعمال اللازمة ومراجعة المسؤوليات الحالية وفق الاختصاص والنصاب.\nرفع مقترحات توزيع الأعمال والمعوقات والتعارضات إلى المدير قبل إصدار التكليفات.\nمتابعة الأعمال المسندة فعليًا وتوثيق الإنجاز وفق التكليف المعتمد.'}
};
const catalogTemplates=()=>templates.map(t=>{const p=data.prepared.find(x=>x.id===t.id);return {...t,group:generalIds.includes(t.id)?'general':'integrated',agenda:lineList(p?.agenda||defaults[t.id]?.[1]),recommendations:lineList(p?.recommendations||defaults[t.id]?.[2]),decisionSuggestions:decisionSuggestions[t.id]||'',tasks:genericDuties[t.id]?.tasks||''};});
function available(a,r){if(r.cleanDocument?.kind==='certificate'){const d=r.cleanDocument,f=d.fields||{};return f.teacherIssuer?a.role==='teacher'&&a.id===f.teacherIssuer||a.role==='manager'&&a.id===d.participants?.find(p=>p.slot==='manager')?.account&&!!r.slots?.[0]?.ink:a.role==='manager'&&d.issuer===a.id;}if(r.cleanDocument?.kind==='exam'&&['grade-adjustment','excused-absence'].includes(r.cleanDocument.fields?.examKind)&&a.role!=='manager'&&!(a.role==='teacher'&&r.cleanDocument.fields.committeeRoles?.some(x=>x.account===a.id)))return false;if(a.role==='teacher'&&r.cleanDocument?.authority?.actorAccount===a.id)return false;return !r.cleanDocument||a.role==='manager'||(r.cleanDocument.completion==='all-signatures'?!!r.slots[0]?.ink:r.cleanDocument.published===true);}
function eligible(r,slot){if(r.cleanDocument?.kind==='certificate')return r.slots.find(s=>!s.ink);if(!r.cleanDocument||r.cleanDocument.completion!=='all-signatures'||!r.slots[0]?.ink)return r.slots.find(s=>!s.ink);return slot?r.slots.find(s=>s.id===slot&&!s.ink):r.slots.find(s=>!s.ink);}
function ownsNext(r,a){if(r.cleanDocument?.kind==='certificate')return r.slots.find(s=>!s.ink);const s=r.cleanDocument?.completion==='all-signatures'&&r.slots[0]?.ink?r.slots.find(s=>!s.ink&&s.account===a.id&&s.role===a.role):r.slots.find(s=>!s.ink);return s;}
async function profile(c,a,{requireProfile=true,authority=null}={}){
 if(a.role!=='manager'&&!require('./clean-document-authority.cjs').allows(authority,a,['read','fill','issue','approve']))fail(403,'المدير فقط');
 const stage=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload||{};
 const school=clean(String(stage.school||''),150),director=clean(String(stage.director||''),150);
 const profileReady=!!school&&!!director;
 if(requireProfile&&!profileReady)fail(409,'أكمل اسم المدرسة واسم المدير في الإعدادات قبل إصدار المعاملة.');
 return {stage,school,director,profileReady};
}
// One read-only projection from the live APPROVED timetable. This serves
// both catalog choices and issuance validation; neither draft/reference nor
// prior generated documents are source data. A class and subject must map to
// one active linked teacher over all effective weekdays.
async function approvedWeeklyProjection(c,a,scope,teachers,students,requestedDate){
 const today=new Date().toISOString().slice(0,10),date=requestedDate==null?(scope?.from&&today<scope.from?scope.from:scope?.to&&today>scope.to?scope.to:today):day(requestedDate);
 if(requestedDate!=null&&scope)term.checkDates(scope,date,date);
 const byAccount=new Map(teachers.map(t=>[t.account,t.account])),bySource=new Map(teachers.map(t=>[t.source,t.account]));
 const rows=(await c.query("SELECT DISTINCT ON(grade,section,weekday) grade,section,weekday,periods FROM hani_class_timetable WHERE school=$1 AND effective<=$2 ORDER BY grade,section,weekday,effective DESC",[a.school,date])).rows;
 const gradeAuthority=require('./school-grade-authority.cjs'),gradePlan=gradeAuthority.enabled(a.school)?await gradeAuthority.inspect(c,a.school,date):null,activeRows=rows.filter(x=>Array.isArray(x.periods)&&x.periods.length&&(!gradePlan||!gradePlan.ambiguous.includes(Number(x.grade))));if(gradePlan)students=students.map(st=>gradePlan.canonical[st.grade]?{...st,section:gradePlan.canonical[st.grade]}:st);const groups=new Map(),classKey=(g,s)=>JSON.stringify([g,s]),classSet=new Set(activeRows.map(cl=>classKey(cl.grade,cl.section)));
 for(const cl of activeRows)for(const p of cl.periods||[]){if(typeof p.subject!=='string'||!p.subject.trim())continue;const key=JSON.stringify([cl.grade,cl.section,p.subject]),entry=groups.get(key)||{grade:cl.grade,section:cl.section,subject:p.subject,owners:new Set()};const direct=byAccount.get(p.teacher),bound=bySource.get(p.teacher);entry.owners.add(direct&&bound&&direct!==bound?null:direct||bound||null);groups.set(key,entry);}
 const assignments=[];for(const entry of groups.values())if(entry.owners.size===1){const account=[...entry.owners][0];if(account)assignments.push({account,grade:entry.grade,section:entry.section,subject:entry.subject});}
 const weeklyReadiness=teachers.map(t=>{const eligible=assignments.filter(x=>x.account===t.account),classes=[...new Map(eligible.map(x=>[classKey(x.grade,x.section),{grade:x.grade,section:x.section}])).values()],missing=classes.filter(cl=>!students.some(st=>st.grade===cl.grade&&st.section===cl.section)),studentCount=students.filter(st=>classes.some(cl=>st.grade===cl.grade&&st.section===cl.section)).length,unmatchedClasses=[...new Map(students.filter(st=>!classSet.has(classKey(st.grade,st.section))).map(st=>[classKey(st.grade,st.section),{grade:st.grade,section:st.section}])).values()];
 return {account:t.account,reason:!students.length?'no-students':!rows.length?'no-approved-timetable':!eligible.length?'no-approved-assignment':!studentCount?'no-matching-students':'ready',missingClasses:missing,unmatchedClasses};});
 return {assignmentDate:date,assignments,weeklyReadiness,students};
}
async function info(c,a,scope,options){
 const {stage,school,director:directorName,profileReady}=await profile(c,a,options);
 const roster=[{account:options?.authority?.principalAccount||a.id,name:directorName,role:'manager',roles:['مدير المدرسة',...(stage.directorRoles40||[]).filter(x=>typeof x==='string')]}];
 // Binding rows are immutable: the production role has SELECT/INSERT only.
 // The school stage FOR SHARE above stabilizes roster edits and binding creation;
 // lock mutable accounts and credential rows, not the append-only binding table.
 const bound=(await c.query("SELECT b.source_staff_id AS source,b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts s ON s.id=b.account AND s.school=b.school AND s.active=true AND s.role='teacher' JOIN hani_sign_credentials k ON k.account=s.id WHERE b.school=$1 FOR SHARE OF s,k",[a.school])).rows;
 for(const x of bound){const candidates=(stage.staff||[]).filter(p=>String(p.id)===x.source);if(candidates.length===1){const p=candidates[0];roster.push({account:x.account,source:x.source,name:clean(p.name,150,true),role:'teacher',roles:(p.roles||[]).filter(x=>typeof x==='string').slice(0,30)});}}
 const supervisors=(await c.query("SELECT s.id FROM hani_sign_accounts s JOIN hani_sign_credentials k ON k.account=s.id WHERE s.school=$1 AND s.role='supervisor' AND s.active=true AND s.id NOT LIKE 'supervisor-shared-%' FOR SHARE OF s,k",[a.school])).rows;
 const students=options?.authority&&options.authority.target.module!=='weekly-editorial'?[]:(await c.query("SELECT p.student AS id,p.name,p.grade,p.section FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active=true AND s.role='student' WHERE p.school=$1 ORDER BY p.grade,p.name",[a.school])).rows;
 // Actual approved timetable is authoritative; canonical bound source IDs are
 // resolved to central accounts, with exact class/subject matching on chosen date.
 const teachers=roster.filter(x=>x.role==='teacher');
  const unavailableStaff=(stage.staff||[]).filter(p=>p.id!=null&&(stage.staff||[]).filter(x=>String(x.id)===String(p.id)).length===1&&!teachers.some(t=>t.source===String(p.id))).map(p=>{try{return {source:String(p.id),name:clean(p.name,150,true)}}catch{return {source:String(p.id),name:'ملف معلم يحتاج استكمال الاسم'}}});
 const projection=options?.authority&&options.authority.target.module!=='weekly-editorial'?{assignmentDate:null,assignments:[],weeklyReadiness:[]} : await approvedWeeklyProjection(c,a,scope,teachers,students,options?.assignmentDate);
 const {assignmentDate,assignments,weeklyReadiness}=projection;
 const guides=require('../official-guides/manifest.json');return {school,director:directorName,profileReady,roster,unavailableStaff,students:projection.students||students,assignmentDate,assignments,weeklyReadiness,supervisors:supervisors.map(x=>({account:x.id,name:'المشرف التربوي',role:'supervisor'})),meetingTemplates:catalogTemplates(),meetingCollectionPlans:meetingCollectionCatalog(),roles:Object.entries(data.role).map(([name,[page,tasks]])=>({name,page,tasks:lineList(tasks),templateId:roleRefs[name]||14,agenda:'استعراض الوصف الوظيفي لدور '+name+' وحدود اختصاصاته.\nمناقشة المسؤوليات المسندة فعليًا وآلية متابعتها.',recommendations:'إتاحة الوصف الوظيفي للمعنيين ومراجعة توزيع الأعمال وفق الصلاحيات.',decisionSuggestions:'توثيق اطلاع المكلفين على الوصف الوظيفي لدور '+name+' وإقرار المهام المسندة إليهم فعليًا.\nمتابعة التنفيذ ومراجعة الحاجة إلى تعديلات وفق التعليمات.'})),committees:Object.entries(committees).map(([name,p])=>({name,...p,templateId:committeeRefs[name],tasks:committeeTasks(name),...(name==='فريق عمل الطلاب ذوي الإعاقة'?{guideTitle:'فريق عمل التربية الخاصة',scopeNote:'يختص بالمدارس التي لديها برامج التربية الخاصة، ويُشكّل وفق اعتماد اللجنة الإدارية.'}:{}),decisionSuggestions:decisionSuggestions[committeeRefs[name]]||''})),guides:{documents:guides.documents.map(({id,title,edition,category,pages})=>({id,title,edition,category,pages})),unavailable:guides.unavailable}};
}
async function teacherCertificateCatalog(c,a,scope,date=null){
 if(a.role!=='teacher'||!scope)fail(403,'شهادات طلاب المعلم في حسابه الشخصي والفصل المعتمد فقط.');
 const snapshot=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1 FOR SHARE',[a.school])).rows[0]?.payload||{},school=clean(String(snapshot.school||''),150,true),director=clean(String(snapshot.director||''),150,true);
 const mgr=(await c.query("SELECT id FROM hani_sign_accounts WHERE school=$1 AND active=true AND role='manager' ORDER BY id FOR SHARE",[a.school])).rows;
 if(mgr.length!==1)fail(409,'حدد حساب مدير المدرسة المعتمد أولًا.');
 const bindings=(await c.query("SELECT b.source_staff_id AS source,b.account FROM hani_staff_account_bindings b JOIN hani_sign_accounts s ON s.id=b.account AND s.school=b.school AND s.active=true AND s.role='teacher' JOIN hani_sign_credentials k ON k.account=s.id WHERE b.school=$1 FOR SHARE OF s,k",[a.school])).rows;
 const roster=bindings.flatMap(x=>{const p=(snapshot.staff||[]).filter(v=>String(v.id)===x.source);return p.length===1?[{account:x.account,source:x.source,name:clean(p[0].name,150,true)}]:[];});
 const me=roster.find(x=>x.account===a.id);if(!me)fail(409,'اربط حسابك بملف المعلم أولًا.');
 const students=(await c.query("SELECT p.student AS id,p.name,p.grade,p.section FROM hani_student_profiles p JOIN hani_sign_accounts s ON s.id=p.student AND s.school=p.school AND s.active=true AND s.role='student' WHERE p.school=$1 ORDER BY p.grade,p.name",[a.school])).rows;
 const assigned=await approvedWeeklyProjection(c,a,scope,roster,students,date),classes=new Set(assigned.assignments.filter(x=>x.account===a.id).map(x=>JSON.stringify([x.grade,x.section])));
 return {school,director,manager:mgr[0].id,teacher:me.name,assignmentDate:assigned.assignmentDate,students:assigned.students.filter(x=>classes.has(JSON.stringify([x.grade,x.section])))};
}
function checkedCertificate(fields,doc,role){
 const templates=require('../clean-v5/certificates-design.mjs');
 if(!['student','teacher'].includes(role)||Object.keys(fields).some(k=>!['role','recipient','grade','design','reason','phrase','date','stampRevision'].includes(k)))fail(400,'حقول الشهادة غير معتمدة.');
 const nominee=role==='student'?doc.students.find(p=>p.id===fields.recipient&&Number(p.grade)===Number(fields.grade)):doc.roster.find(p=>p.role==='teacher'&&p.account===fields.recipient);
 if(!nominee||role==='teacher'&&fields.grade!=null)fail(409,'المستفيد غير موجود في الصف أو السجل المعتمد.');
 const design=templates.availableDesigns(role,nominee.grade).find(d=>d.id===fields.design),reason=templates.optionsFor(role,fields.design,nominee.grade).find(x=>x.id===fields.reason);
 if(!design||!reason)fail(400,'التصميم أو العبارة لا تطابق فئة المستفيد والصف.');
 const phrase=clean(fields.phrase,240,true),recipientName=clean(nominee.name,150,true);
 return {title:design.title,details:{role,recipient:fields.recipient,recipientName,grade:role==='student'?Number(nominee.grade):null,design:design.id,reason:reason.id,purpose:reason.label,phrase},body:[design.title,'المستفيد: '+recipientName,'المناسبة: '+reason.label,phrase].join('\n')};
}
async function buildTeacherCertificate(c,a,input,scope,number,id){
 const fields=input?.fields||{};if(a.role!=='teacher'||input.expectedAccount!==a.id||input.kind!=='certificate'||fields.role!=='student'||Object.hasOwn(fields,'stampRevision'))fail(403,'المعلم ينشئ شهادة لطلابه دون ختم أو توقيع المدير.');
 const date=day(fields.date);await term.lockCurrent(c,a,scope,date,date);await require('./reviewed-calendar.cjs').assertActualSchoolDay(c,a.school,date);
 const doc=await teacherCertificateCatalog(c,a,scope,date),cert=checkedCertificate(fields,doc,'student');
 const participants=[{slot:'teacher',role:'teacher',account:a.id,name:doc.teacher,purpose:'توقيع المعلم'},{slot:'manager',role:'manager',account:doc.manager,name:doc.director,purpose:'اعتماد مدير المدرسة'}];
 const r=require('./sequential-policy.cjs').createTeacherCertificate(a,id,cert.body,doc.manager);
 r.cleanDocument={schema:1,kind:'certificate',title:cert.title,date,school:doc.school,director:doc.director,participants,completion:'all-signatures',issuer:a.id,fields:{date,...cert.details,teacherIssuer:a.id,teacherName:doc.teacher},requestHash:sha(JSON.stringify(canonical(input)))};
 r.transactionNumber=number;r.academicScope=term.selection(scope.academicYear,scope.semester);return r;
}
function people(ids,roster){if(!Array.isArray(ids)||ids.length>30||new Set(ids).size!==ids.length)fail(400,'حدد الموقعين دون تكرار');return ids.map(id=>{const p=roster.find(x=>x.account===id);if(!p)fail(409,'حساب موقع غير مرتبط أو غير متاح');return p;});}
function reserved(v){if(/\bSHA256\b|\b[a-f0-9]{64}\b|قالب الهوية\s+\d+|الأدوار غير المسندة|المعلمون المرشحون:\s*\d+/i.test(v)||/^(?:بداية الاختبارات(?: الشهرية)?|جدول الأعمال|التوصيات المقترحة|القرارات المعتمدة|موعد الاجتماع القادم|مسار التوقيعات|الحاضرون|المقرون بالمهام والمسؤوليات|الملف المتكامل للقرار والتكليف والمهام|محضر الاجتماع العام)(?:$|[ :])/m.test(v))fail(400,'لا تدخل عناوين القالب داخل حقل النص');return v;}
function formation(committee,roster,chosen){
 const spec=committees[committee];if(!spec)fail(400,'اللجنة غير معتمدة');const ids=new Set(chosen.map(x=>x.account)),missing=[],matched=new Map();
 for(const r of spec.roles){const eligible=roster.filter(p=>p.roles.some(x=>r.aliases.includes(x))),select=eligible.filter(p=>ids.has(p.account));if(!select.length||r.all&&select.length!==eligible.length)missing.push(r.key);if(!r.all&&select.length>1)fail(400,'حدد مكلفًا واحدًا لدور '+r.key);for(const p of select){const set=matched.get(p.account)||[];set.push((p.roles.find(actual=>r.aliases.includes(actual))||r.key)+' ('+r.label+')');matched.set(p.account,set);}}
 const nominees=chosen.filter(p=>!matched.has(p.account));if(nominees.some(p=>p.role!=='teacher'||!p.roles.includes('معلم'))||nominees.length>spec.nominees)fail(400,'تشكيل اللجنة لا يطابق أدوار الدليل');for(const p of nominees)matched.set(p.account,['معلم مرشح']);
 return {matched,missing,nominees:nominees.length,expected:spec.nominees,page:spec.page};
}
function reference(a,input){if(!uuid.test(input?.requestId||'')||!['meeting','letter','assignment','weekly','certificate'].includes(input?.kind))fail(400,'Invalid clean document request');return (input.kind==='meeting'?'v5-meeting-':input.kind==='weekly'?'v5-editorial-':'clean-document-')+sha(a.school+'\nclean-v1\n'+input.kind+'\n'+input.requestId);}
// A stamp is copied once from the authenticated manager's own saved identity.
/// The client chooses a revision explicitly; it never supplies image bytes.
async function assignmentStamp(c,a,fields,authority=null){
 if(Object.hasOwn(fields,'stamp')||Object.hasOwn(fields,'stampData'))fail(400,'اختر ختم المدرسة المحفوظ من إعدادات المدير.');
 const revision=fields.stampRevision;
 if(authority){
  const approval=require('./approval-stamp.cjs');
  if(authority.action==='fill'){
   const meta=await approval.authorityStampMeta(c,a,authority);if(revision!=null&&(!meta.available||meta.revision!==revision))fail(409,'تغير ختم المدرسة.');
   return {stampRevision:revision??null}; // preview only; no seal bytes for fill permission
  }
  const seal=await approval.savedForAuthority(c,a,fields,authority,{required:true});
  const {data,...metadata}=seal;
  return {stampRevision:seal.revision,stamp:'data:image/png;base64,'+data,authoritySeal:metadata};
 }
 if(revision===undefined||revision===null)return {};
 if(!Number.isSafeInteger(revision)||revision<1)fail(400,'اختر الختم المحفوظ قبل إرسال الخطاب.');
 const saved=(await c.query('SELECT revision,stamp_png FROM public.hani_manager_identity WHERE account=$1 AND school=$2',[authority?.principalAccount||a.id,a.school])).rows[0];
 if(!saved||saved.revision!==revision||!saved.stamp_png)fail(409,'تغير ختم المدرسة أو أزيل. اختر الختم المحفوظ مرة أخرى.');
 const stamp=require('./manager-identity.cjs').safeStamp({type:'image/png',data:saved.stamp_png.toString('base64')});
 return {stampRevision:revision,stamp:'data:image/png;base64,'+stamp.toString('base64')};
}
async function build(c,a,input,scope,number,recordId,authority=null){
 if(authority&&!require('./clean-document-authority.cjs').allows(authority,a,['fill','issue','approve']))fail(403,'غير مصرح.');
 if(authority&&input.kind==='weekly'&&authority.target.module!=='weekly-editorial')fail(403,'نطاق المتابعة غير مصرح.');
 if(!scope||![1,2].includes(Number(scope.semester)))fail(409,'اعتمد حدود الفصل الدراسي قبل إنشاء المعاملة');
 const kind=input.kind,fields=input.fields||{},date=day(fields.date);await term.lockCurrent(c,a,scope,date,date);await require('./reviewed-calendar.cjs').assertActualSchoolDay(c,a.school,date);const doc=await info(c,a,scope,{authority,...(kind==='weekly'?{assignmentDate:date}:{})}),manager=doc.roster[0];
 const person=(slot,p,purpose)=>({slot,account:p.account,role:p.role,name:p.name,purpose}),managerEntry=person('manager',authority?{account:a.id,role:a.role,name:authority.actorName}:manager,authority?'توقيع المكلف المخول':'توقيع المدير'),participants=[],school=doc.school;
 if(authority&&kind!=='meeting'){
  const accounts=[...(fields.attendance||[]),...(fields.duties||[]),...(fields.signers||[]),fields.teacher,...(Array.isArray(fields.table)?fields.table.flat().map(x=>x?.account):[])];
  if(accounts.includes(a.id)||accounts.includes(authority.principalAccount))fail(409,'يلزم فصل اعتماد المكلّف عن توقيعه الشخصي وعن توقيع المدير.');
 }
 const completion=kind==='weekly'?'weekly-row-signature':'all-signatures';let body,title,details;
 if(kind==='meeting'){
  const t=templates.find(t=>t.id===Number(fields.templateId));if(!t)fail(400,'قالب الاجتماع غير معتمد');const combined=!!fields.roleName||!!fields.committee||!generalIds.includes(t.id);
  const period=Number(fields.period);if(![0,1].includes(period)||((t.id===41||t.id===42)&&period!==(t.id===41?0:1)))fail(400,'الفترة لا تطابق القالب');
  const issuerAccounts=new Set([a.id,...(authority?.mode==='acting'?[authority.principalAccount]:[])]);
  const attendees=people(fields.attendance||[],doc.roster).filter(p=>!issuerAccounts.has(p.account)),duties=people(fields.duties||[],doc.roster),teacherDuties=duties.filter(p=>!issuerAccounts.has(p.account));if(!attendees.length&&!teacherDuties.length||combined&&!duties.length||!combined&&duties.length)fail(400,'حدد الحاضرين والمكلفين حسب نوع الاجتماع');
  const agenda=reserved(text(fields.agenda,2000,true)),recs=reserved(text(fields.recommendations)),decisions=reserved(text(fields.decisions,2000,true));const place=clean(fields.place||'المدرسة',150,true),time=clean(fields.time||'—',30),next=fields.next?day(fields.next):'—';if(next!=='—'){term.checkDates(scope,next);await require('./reviewed-calendar.cjs').assertActualSchoolDay(c,a.school,next);}let exam='';
  if([41,42].includes(t.id)){exam=day(fields.examStart);if(Date.parse(exam+'T12:00:00Z')-Date.parse(date+'T12:00:00Z')<7*86400000)fail(400,'موعد الاجتماع قبل الاختبارات بأسبوع على الأقل');term.checkDates(scope,exam);await require('./reviewed-calendar.cjs').assertActualSchoolDay(c,a.school,exam,'students');}
  const selectedRole=fields.roleName||'',selectedCommittee=fields.committee||'';if(selectedRole&&selectedCommittee)fail(400,'اختر مسارًا واحدًا للتكليف');let dutyLabels=new Map(),formationDetails=null,tasks='';
  if(selectedRole){const spec=data.role[selectedRole];if(!Object.hasOwn(data.role,selectedRole)||t.id!==(roleRefs[selectedRole]||14)||duties.some(p=>!p.roles.includes(selectedRole)))fail(400,'المكلف لا يطابق الوصف الوظيفي');tasks=lineList(spec[1]);for(const p of duties)dutyLabels.set(p.account,selectedRole);}
  else if(selectedCommittee){if(committeeRefs[selectedCommittee]!==t.id)fail(400,'قالب اللجنة غير مطابق');const plan=formation(selectedCommittee,doc.roster,duties);for(const [key,labels] of plan.matched)dutyLabels.set(key,labels.join('، '));formationDetails={guidePage:plan.page,missingRoles:plan.missing,nominees:plan.nominees,expectedNominees:plan.expected};tasks=committeeTasks(selectedCommittee);}
  else if(combined){const shared=genericDuties[t.id];if(!shared)fail(400,'اختر اسم اللجنة من القائمة');tasks=shared.tasks;for(const p of duties)dutyLabels.set(p.account,shared.purpose);}
  const attending=attendees.map(p=>p.name+' — '+(p.roles[0]||'معلم')),duty=teacherDuties.map(p=>p.name+' — '+dutyLabels.get(p.account));
  participants.push(managerEntry,...attendees.map((p,i)=>person('attendance-'+(i+1),p,'حضور الاجتماع')),...teacherDuties.map((p,i)=>person('duty-'+(i+1),p,'تكليف – '+dutyLabels.get(p.account))));
  const digest=sha(sourceBytes(t.id));title=selectedCommittee||selectedRole||t.title;
  body=[t.title,'المدرسة: '+school,'رئيس الاجتماع: '+manager.name,'التاريخ: '+date,'رقم الاجتماع: '+number,'الفصل والفترة: '+(Number(scope.semester)===2?'الثاني':'الأول')+' / '+(period?'الثانية':'الأولى'),'المكان: '+place,'الوقت: '+time,'جدول الأعمال:\n'+(exam?'بداية الاختبارات الشهرية: '+exam+'\n':'')+agenda,'التوصيات المقترحة:\n'+recs,'القرارات المعتمدة:\n'+decisions,'موعد الاجتماع القادم: '+next,'مسار التوقيعات: حضور / '+(teacherDuties.length?'إقرار المهام / ':'')+'توقيع المدير','الحاضرون:\n'+attending.join('\n'),...(teacherDuties.length?['المقرون بالمهام والمسؤوليات:\n'+duty.join('\n')]:[])].join('\n');
  details={templateId:t.id,templateDigest:digest,period,place,time,agenda,recommendations:recs,decisions,next:fields.next||'',examStart:exam,roleName:selectedRole,committee:selectedCommittee,tasks,issuerSignsAllRoles:true,dutyAssignments:duties.map(p=>({name:authority?.mode==='acting'&&p.account===authority.principalAccount?p.name+' (عنه '+authority.actorName+')':p.name,role:selectedRole||p.roles.filter(x=>x!=='معلم').join('، ')||'معلم',purpose:dutyLabels.get(p.account),issuer:issuerAccounts.has(p.account)})),...(formationDetails?{formation:formationDetails}:{}),attendance:attendees.map(p=>p.account),duties:duties.map(p=>p.account),...await assignmentStamp(c,a,fields,authority)};
 }else if(kind==='letter'){
  const incident=await require('./school-calendar.cjs').linkSnapshot(c,a,fields,recordId);if(authority&&incident.calendarEventId)fail(403,'تقويم المدرسة للمدير فقط.');const recipient=clean(fields.recipient,250,true),topic=clean(fields.topic,200,true),content=text(fields.content,8000,true);let table=[];
  if(fields.table!==undefined){if(!Array.isArray(fields.table)||fields.table.some(row=>!Array.isArray(row)))fail(400,'جدول الخطاب غير صحيح');const normalized=require('./native-letter-table.cjs').normalize({version:1,rows:fields.table.map(row=>row.map(cell=>({text:cell.text, ...(cell.account?{signer:(()=>{const p=[...doc.roster,...doc.supervisors].find(x=>x.account===cell.account);if(!p)fail(409,'الموقع غير متاح');return {account:p.account,role:p.role,...(p.source?{sourceStaff:p.source}:{})};})()}: {})})))});table=normalized.rows.map((row,i)=>row.map((cell,j)=>{if(cell.signer){const p=[...doc.roster,...doc.supervisors].find(x=>x.account===cell.signer.account);participants.push(person('cell-'+(i+1)+'-'+(j+1),p,'توقيع الخطاب'));}return {text:cell.text,...(cell.signer?{account:cell.signer.account}:{})};}));}
  const quick=people(fields.signers||[],doc.roster).filter(p=>p.account!==a.id);if(incident.calendarDocumentRole==='letter'&&(incident.calendarEventSnapshot?.dayMode==='remote'||['extended','official'].includes(incident.calendarEventSnapshot?.kind)&&incident.calendarEventSnapshot?.dayMode==='holiday')&&quick.some(p=>participants.some(x=>x.account===p.account)))fail(409,'لا تكرر توقيع المعلم في جدول الخطاب واختيارات التوقيع.');if(incident.calendarDocumentRole==='minutes'&&!quick.some(p=>p.role==='teacher'))fail(400,'حدد معلماً واحداً على الأقل للإقرار.');participants.push(...quick.map((p,i)=>person('signer-'+(i+1),p,incident.calendarDocumentRole==='minutes'?'إقرار الاطلاع على محضر الحالة':'إقرار الاطلاع على الخطاب')));participants.unshift(managerEntry);title=incident.calendarDocumentRole==='minutes'?'محضر إثبات حالة وإقرار المعلمين':'خطاب رسمي — '+topic;body=title+'\nتاريخ الخطاب: '+date+'\nمن: مدير '+school+'\nإلى: '+recipient+'\n'+content;details={recipient,topic,content,table,signers:quick.map(x=>x.account),...incident,...await assignmentStamp(c,a,fields,authority)};
 }else if(kind==='assignment'){
  const p=people([fields.teacher],doc.roster)[0];if(p.role!=='teacher')fail(400,'اختر المعلم المكلف');const from=day(fields.from),to=day(fields.to);term.checkDates(scope,from,to);require('./reviewed-calendar.cjs').assertSchoolEndpoints(from,to);const overlaps=await require('./school-authority.cjs').absenceRanges(c,a.school,p.account,from,to);if(overlaps.length)fail(409,'المعلم المكلف مسجل غائبًا خلال مدة التكليف؛ اختر معلمًا متاحًا أو غيّر المدة.');const reason=clean(fields.reason,300,true),content=text(fields.content||'',3000);title='تكليف معلم بالقيام بأعمال مدير المدرسة';body=title+'\nتاريخ الخطاب: '+date+'\nالمعلم: '+p.name+'\nمن: '+from+'\nإلى: '+to+'\n'+reason+'\n'+content;participants.push(managerEntry,person('teacher',p,'إقرار استلام التكليف'));details={teacher:p.account,from,to,reason,content,...await assignmentStamp(c,a,fields,authority)};
 }else if(kind==='certificate'){
  if(authority||a.role!=='manager')fail(403,'شهادات المدرسة للمدير فقط.');
  const cert=checkedCertificate(fields,doc,fields.role),stamp=await assignmentStamp(c,a,fields);if(!stamp.stamp||!Number.isSafeInteger(stamp.stampRevision))fail(409,'اختر ختم المدرسة المحفوظ أولًا.');
  title=cert.title;participants.push(managerEntry);details={...cert.details,...stamp};body=cert.body;
 }else {
  const p=people([fields.teacher],doc.roster)[0];if(p.role!=='teacher')fail(400,'اختر المعلم');const student=doc.students.find(x=>x.id===fields.student),subject=clean(fields.subject,100,true);if(!student)fail(409,'الطالب غير موجود');if(!doc.assignments.some(x=>x.account===p.account&&x.grade===student.grade&&x.section===student.section&&x.subject===subject))fail(409,'الطالب والمادة خارج الإسناد المعتمد للمعلم في التاريخ المحدد');
  const count=Number(fields.homeworkCount),checks=fields.checks;if(!Number.isInteger(count)||count<1||count>6||!Array.isArray(checks)||checks.length!==5||checks.some(x=>typeof x!=='boolean'))fail(400,'حدد عدد الواجبات من ١ إلى ٦ وبنود المتابعة');const notes=clean(fields.notes||'',500),labels=['مناسبة الواجبات','تتابع التصحيح','دقة التصحيح','معالجة الأخطاء','التعزيز'];title='سجل متابعة الأعمال التحريرية للطلاب';body=[title,'المدرسة: '+school,'المعلم: '+p.name,'تاريخ المتابعة: '+date,'الطالب: '+student.name+' — الصف '+student.grade,'المادة: '+subject,'عدد الواجبات: '+count,...labels.map((l,i)=>l+': '+(checks[i]?'مناسب':'يحتاج متابعة')),'التوصيات والتوجيهات: '+(notes||'—')].join('\n');participants.push(person('teacher-1',p,'إقرار المتابعة'));details={teacher:p.account,student:student.id,studentName:student.name,grade:student.grade,section:student.section,subject,homeworkCount:count,checks,notes,teacherName:p.name,managerName:authority?.actorName||manager.name};
 }
 const cleanDocument={schema:1,kind,title,date,school,director:manager.name,participants,completion,issuer:a.id,...(authority?{authority:require('./clean-document-authority.cjs').snapshot(authority)}:{}),...(kind==='weekly'?{published:false}:{}),fields:{date,...details},requestHash:sha(JSON.stringify(canonical(input)))};
 const slots=participants.map(({slot,account,role})=>({id:slot,account,role}));const record=require('./sequential-policy.cjs').create(a,recordId,body,slots,null,null,null,authority);record.cleanDocument=cleanDocument;record.transactionNumber=number;record.academicScope=term.selection(scope.academicYear,scope.semester);
 if(kind==='weekly')record.editorial={schema:2,teacherName:details.teacherName,managerName:details.managerName};return record;
}
function isClean(r){return r?.cleanDocument?.schema===1&&['meeting','letter','assignment','weekly','weekly-footer','exam','certificate'].includes(r.cleanDocument.kind);}
function shape(r){if(r?.cleanDocument?.kind==='certificate'){const d=r.cleanDocument,f=d.fields||{},slots=r.slots||[],expected=f.teacherIssuer?['teacher','manager']:['manager'];if(d.schema!==1||d.completion!=='all-signatures'||d.authority||slots.length!==expected.length||d.participants?.length!==expected.length||slots.some((x,i)=>x.id!==expected[i]||x.role!==expected[i]||x.account!==d.participants[i]?.account||x.role!==d.participants[i]?.role||x.delegation)||d.issuer!==slots[0].account||f.teacherIssuer&&(f.teacherIssuer!==slots[0].account||f.role!=='student')||(!f.teacherIssuer||slots.at(-1)?.ink)&&(!f.stamp||!Number.isSafeInteger(f.stampRevision)))fail(409,'الشهادة تتطلب التوقيعات الشخصية الصحيحة وختم المدير عند الاعتماد.');return;}if(r?.cleanDocument?.kind==='exam')require('./exam-control-records.cjs').shape(r);if(r?.cleanDocument?.authority)require('./clean-document-authority.cjs').shape(r);if(!isClean(r)||!r.cleanDocument.participants?.length||(r.cleanDocument.completion!=='weekly-row-signature'&&r.cleanDocument.issuer!==r.cleanDocument.participants.find(p=>p.slot==='manager')?.account)||r.slots.some(s=>s.delegation)||r.slots.length!==r.cleanDocument.participants.length||r.slots.some((s,i)=>s.id!==r.cleanDocument.participants[i].slot||s.account!==r.cleanDocument.participants[i].account||s.role!==r.cleanDocument.participants[i].role)||(r.cleanDocument.kind==='weekly'?!['manager-approval','weekly-row-signature'].includes(r.cleanDocument.completion):r.cleanDocument.completion!=='all-signatures')||r.cleanDocument.completion==='weekly-row-signature'&&(r.slots.length!==1||r.slots[0].id!=='teacher-1'||r.slots[0].account!==r.cleanDocument.fields.teacher||r.slots[0].role!=='teacher')||r.cleanDocument.completion==='all-signatures'&&r.slots[0].id!=='manager')fail(409,'تعذر مطابقة العقد والتوقيعات');}

async function weeklyRows(c,a,{teacher,scope,anchor=null,approvedOnly=false,authority=null}){
 const delegated=authority&&require('./clean-document-authority.cjs').allows(authority,a,['read','fill','issue','approve'])&&authority.target.module==='weekly-editorial';
 if(!scope||![1,2].includes(Number(scope.semester)))fail(409,'حدد الفصل الدراسي');
 let owner=teacher,anchorRow=null;
 if(anchor){const q=await c.query("SELECT state FROM hani_sign_records WHERE school=$1 AND id=$2",[a.school,anchor]);anchorRow=q.rows[0]?.state;if(anchorRow?.cleanDocument?.kind!=='weekly'||anchorRow.cancelled||anchorRow.academicScope?.academicYear!==scope.academicYear||anchorRow.academicScope?.semester!==scope.semester||a.role!=='manager'&&!delegated&&(a.role!=='teacher'||anchorRow.cleanDocument.fields.teacher!==a.id||anchorRow.cleanDocument.published!==true))fail(404,'المتابعة غير متاحة');owner=anchorRow.cleanDocument.fields.teacher;}
 if(!idRe.test(owner||'')||a.role!=='manager'&&!delegated&&(a.role!=='teacher'||owner!==a.id||!anchor))fail(403,'المعلم أو المدير المصرح فقط');
 const q=await c.query(`SELECT state FROM hani_sign_records WHERE school=$1 AND state->'cleanDocument'->>'kind'='weekly' AND state->'cleanDocument'->'fields'->>'teacher'=$2 AND state->'academicScope'->>'academicYear'=$3 AND state->'academicScope'->>'semester'=$4 AND NOT(state?'cancelled') ORDER BY state->'cleanDocument'->>'date', (state->>'transactionNumber')::bigint,id LIMIT 301`,[a.school,owner,scope.academicYear,String(scope.semester)]);
 if(q.rows.length>300)fail(409,'السجل كبير؛ حدد فترة أو راجع الأرشيف');
 const policy=require('./sequential-policy.cjs');let rows=q.rows.map(x=>x.state);
 for(const r of rows)if(r.approval&&!policy.verify(r))fail(409,'تعارض سلامة المتابعة');
 if(a.role==='teacher'&&!delegated){const idx=rows.findIndex(r=>r.id===anchor);if(idx<0)fail(404,'المتابعة غير متاحة');rows=rows.filter((r,i)=>r.id===anchor||i<idx&&!!r.approval);}
 if(approvedOnly)rows=rows.filter(r=>!!r.approval);
 return {teacher:owner,anchor:anchorRow,rows};
}
function rowData(r){const d=r.cleanDocument,f=d.fields,slot=r.slots.find(s=>s.role==='teacher'&&s.account===f.teacher);if(!slot)return null;const legacy=f.homeworkCount===undefined;return {id:r.id,version:r.version,date:d.date,number:r.transactionNumber,student:f.studentName||String(r.body).split('\n')[4]?.replace(/^الطالب: /,'').split(' — الصف ')[0]||'',grade:f.grade||Number(String(r.body).split('\n')[4]?.split(' — الصف ')[1]),subject:f.subject,homeworkCount:legacy?'—':f.homeworkCount,checks:legacy?f.checks.slice(1).map(x=>x==='yes'):f.checks,notes:f.notes||'',teacher:f.teacher,teacherName:f.teacherName,school:d.school,slot,approved:!!r.approval};}
function stampData(value){if(!value)return null;if(typeof value!=='string'||value.length>450000||!/^data:image\/(png|jpeg);base64,[\w+/=]+$/.test(value))fail(400,'ختم المدرسة يجب أن يكون صورة PNG أو JPG');const [,kind,encoded]=value.match(/^data:image\/(png|jpeg);base64,(.+)$/),bytes=Buffer.from(encoded,'base64');if(bytes.length>320000||kind==='png'&&!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||kind==='jpeg'&&!(bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217))fail(400,'صورة الختم غير صحيحة');return value;}
async function footer(c,a,input,scope,number,id,{requireApprovalStamp=false,authority=null}={}){
 const delegated=authority&&require('./clean-document-authority.cjs').allows(authority,a,['approve'])&&authority.target.module==='weekly-editorial';
 if(a.role!=='manager'&&!delegated||input.expectedAccount!==a.id||!uuid.test(input.requestId||''))fail(403,'المدير فقط');
 const doc=await info(c,a,scope,{authority}),p=doc.roster.find(x=>x.account===input.teacher&&x.role==='teacher');if(!p||delegated&&p.account===a.id)fail(409,'المعلم غير مرتبط أو نفس صاحب الصلاحية');
 const list=await weeklyRows(c,a,{teacher:p.account,scope,approvedOnly:true,authority});if(!list.rows.length)fail(409,'لا توجد متابعات موقعة للتصدير');
 for(const r of list.rows){const archive=(await c.query('SELECT approval_digest,byte_digest,pdf FROM hani_sign_pdf_archive WHERE record=$1 AND version=$2',[r.id,r.version])).rows[0];if(!archive||archive.approval_digest!==r.approval.digest||sha(archive.pdf)!==archive.byte_digest)fail(409,'تعذر إثبات أصل متابعة موقعة؛ لم يصدر PDF');}
 const proof=delegated?await require('./approval-stamp.cjs').savedForAuthority(c,a,input,authority,{required:true}):requireApprovalStamp?await require('./approval-stamp.cjs').saved(c,a,input):null;const authoritySeal=delegated?Object.fromEntries(Object.entries(proof).filter(([k])=>k!=='data')):null;const fields={teacher:p.account,teacherName:p.name,rows:list.rows.map(rowData),...(requireApprovalStamp||delegated?{stampRevision:proof?.revision??null,stamp:proof?'data:image/png;base64,'+proof.data:null,...(delegated?{authoritySeal}:{})}:{stamp:stampData(input.stamp)})};if(Buffer.byteLength(JSON.stringify(fields))>6000000)fail(409,'السجل كبير؛ احتفظ بالنسخة السابقة وراجع المدة');
 const participants=[{slot:'manager',account:a.id,role:a.role,name:delegated?authority.actorName:doc.director,purpose:delegated?'توقيع المكلف على السجل التراكمي':'توقيع المدير على السجل التراكمي'}];
 if(input.supervisor){const s=doc.supervisors.find(x=>x.account===input.supervisor);if(!s)fail(409,'اختر حساب المشرف الشخصي المصرح');participants.push({slot:'supervisor',account:s.account,role:'supervisor',name:s.name,purpose:'اطلاع المشرف التربوي'});}
 const date=list.rows.at(-1).cleanDocument.date;await term.lockCurrent(c,a,scope,date);const title='سجل متابعة الأعمال التحريرية للطلاب — نسخة تراكمية';
 const r=require('./sequential-policy.cjs').create(a,id,title+'\nالتاريخ: '+date+'\nالمعلم: '+p.name,participants.map(({slot,account,role})=>({id:slot,account,role})),null,null,null,authority);
 r.cleanDocument={schema:1,kind:'weekly-footer',title,date,school:doc.school,director:doc.director,participants,completion:'all-signatures',issuer:a.id,...(delegated?{authority:require('./clean-document-authority.cjs').snapshot(authority)}:{}),fields,requestHash:sha(JSON.stringify(canonical(input)))};r.transactionNumber=number;r.academicScope=term.selection(scope.academicYear,scope.semester);return r;
}

function authorityKeys(){
 const general=templates.filter(t=>generalIds.includes(t.id)||[14,18,19,20].includes(t.id)).map(t=>({kind:'template',key:String(t.id),title:t.title,fields:{templateId:t.id}}));
 const roles=Object.keys(data.role).map((name,i)=>({kind:'template',key:'role-'+(i+1),title:name,fields:{templateId:roleRefs[name]||14,roleName:name}}));
 const teams=Object.keys(committees).map(name=>({kind:'team',key:'committee-'+committeeRefs[name],title:name,fields:{templateId:committeeRefs[name],committee:name}}));
 return [...general,...roles,...teams];
}
// Minimal catalogue projection shared by manager and supervisor. No roster, draft text or identities.
const meetingCollectionKey=(templateId,roleName='',committee='')=>[String(Number(templateId)),String(roleName||''),String(committee||'')].join('|');
function meetingCollectionCatalog(){
 const rows=[],add=(category,templateId,title,roleName='',committee='')=>{rows.push({category,key:meetingCollectionKey(templateId,roleName,committee),templateId,title,...(roleName?{roleName}:{}),...(committee?{committee}:{})});};
 for(const t of templates.filter(t=>generalIds.includes(t.id)))add('general',t.id,t.title);
 for(const t of templates.filter(t=>[14,19,20].includes(t.id)))add('teams',t.id,t.title);
 for(const [name] of Object.entries(data.role))add('teams',roleRefs[name]||14,name,name);
 for(const t of templates.filter(t=>t.id===18))add('committees',t.id,t.title);
 for(const name of Object.keys(committees))add(name.startsWith('فريق')?'teams':'committees',committeeRefs[name],name,'',name);
 return rows;
}
function meetingCollectionPlan(record,plans=meetingCollectionCatalog()){
 const f=record?.cleanDocument?.fields||{},id=Number(f.templateId),roleName=String(f.roleName||''),committee=String(f.committee||'');
 return plans.find(p=>p.key===meetingCollectionKey(id,roleName,committee))||(!roleName&&!committee?plans.find(p=>p.templateId===id&&!p.roleName&&p.committee):null)||null;
}
module.exports={teacherCertificateCatalog,buildTeacherCertificate,authorityKeys,info,profile,meetingCollectionCatalog,meetingCollectionPlan,templateIds:()=>templates.map(t=>t.id),build,reference,shape,isClean,available,eligible,ownsNext,sourceBytes,weeklyRows,rowData,footer,requestHash:input=>sha(JSON.stringify(canonical(input)))};
