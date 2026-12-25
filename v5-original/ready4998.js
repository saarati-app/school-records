/* Ready-to-fill period folders; manual source reconciliation, no invented external records. */
(()=>{'use strict';
const app=document.getElementById('app'),el=(tag,t)=>{let e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e},btn=(t,fn)=>{let b=el('button',t);b.type='button';b.className='tile';b.onclick=fn;return b},grid=()=>{let g=el('div');g.className='grid';return g},periodName=p=>'الفصل '+(p<2?'الأول':'الثاني')+' — الفترة '+(p%2?'الثانية':'الأولى'),years=()=>String(db.year||''),slot=(p,k,n)=>JSON.stringify([years(),p,k,n]);
// Canonical categories: one general meeting list and one integrated folder per role/committee.
const currentSemester=()=>Number(db.sem12)===2?2:1;
const activePeriod=p=>Number.isInteger(p)&&p>=0&&p<4&&Math.floor(p/2)+1===currentSemester();
const catalog=()=>window.schoolCatalog4990||[];
const approvedName=id=>catalog().find(x=>x.id===id)?.name;
const generalIds=[12,13,15,17,27,39,40,41,42];
const extensionIds=[39,40,41,42],isMeetingId=id=>(id>=12&&id<=27)||extensionIds.includes(id);
const examId=id=>id===41||id===42;
const legacyExamTitle=title=>['اجتماع الاختبارات التحريرية - الفترة الأولى','اجتماع الاختبارات التحريرية - الفترة الثانية'].includes(title);
const validExam=(id,p,date,exam)=>!examId(id)||(p%2===(id===41?0:1)&&/^\d{4}-\d{2}-\d{2}$/.test(exam)&&Number.isFinite(Date.parse(exam+'T12:00:00Z'))&&Date.parse(exam+'T12:00:00Z')-Date.parse(date+'T12:00:00Z')>=7*86400000);
for(const entry of [["اجتماع مدونة السلوك الوظيفي","التعريف بمدونة قواعد السلوك الوظيفي وأخلاقيات الوظيفة العامة ومدونة السلوك المهني لشاغلي الوظائف التعليمية.|مناقشة الالتزام بالنزاهة والمسؤولية والاحترام والسرية المهنية والمحافظة على حقوق المستفيدين.|إطلاع الحاضرين على النسخ الرسمية المشار إليها في صفحة المراجع وتوضيح آلية الرجوع إليها.","الالتزام بما ورد في المدونات الرسمية وفق الأنظمة والتعليمات.|توثيق اطلاع الحاضرين وتوقيعهم، ومتابعة ما يتطلبه التطبيق في المدرسة.","قالب الهوية الوزارية الجديد رقم 39"],["اجتماع الدليل التنظيمي والإجرائي وصلاحيات مدير المدرسة","التعريف بالدليل التنظيمي لمدارس التعليم العام والأدوار والاختصاصات الواردة فيه.|مراجعة الإجراءات المدرسية ذات الصلة وتنظيم توثيقها وفق الدليل الإجرائي.|مناقشة صلاحيات مدير المدرسة وفق المرجع الرسمي المعتمد وأثرها في توزيع المسؤوليات.","اطلاع الحاضرين على المراجع الرسمية وتوثيق علمهم بها.|مراجعة الإجراءات والتكليفات بحسب واقع المدرسة والأنظمة السارية.","قالب الهوية الوزارية الجديد رقم 40"],["اجتماع الاختبارات التحريرية الشهرية - الفترة الأولى","الإعداد للاختبارات التحريرية الشهرية للفترة الأولى من الصف الأول الابتدائي إلى الصف السادس، وفق ضوابط التقويم المطبقة على كل صف ومادة.|مراجعة مواعيد الاختبارات الشهرية وتوزيعها وتنوع أدوات التقويم وتهيئة الطلاب لطريقة الإجابة.|تحديد مسؤوليات إعداد الاختبارات الشهرية ومراجعتها وتنفيذها وتوثيق نتائجها.","عقد الاجتماع قبل بداية الاختبارات الشهرية بأسبوع على الأقل وتحديد التاريخين في النظام.|مراجعة الأسئلة وفق المهارات المستهدفة والتعليمات المطبقة، وتوثيق علم المعلمين المشاركين.|مراجعة الأداء بعد الاختبارات الشهرية وتحديد الإجراءات العلاجية.","قالب الهوية الوزارية الجديد رقم 41"],["اجتماع الاختبارات التحريرية الشهرية - الفترة الثانية","الإعداد للاختبارات التحريرية الشهرية للفترة الثانية من الصف الأول الابتدائي إلى الصف السادس، وفق ضوابط التقويم المطبقة على كل صف ومادة.|مراجعة النتائج السابقة والمهارات ذات الأولوية وتحديد توزيع الاختبارات الشهرية ومواعيدها.|تحديد مسؤوليات إعداد الاختبارات الشهرية ومراجعتها وتنفيذها وتوثيق نتائجها.","عقد الاجتماع قبل بداية الاختبارات الشهرية بأسبوع على الأقل وتحديد التاريخين في النظام.|مراجعة الأسئلة وفق المهارات المستهدفة والتعليمات المطبقة، وتوثيق علم المعلمين المشاركين.|مراجعة الأداء بعد الاختبارات الشهرية وتحديد الإجراءات العلاجية.","قالب الهوية الوزارية الجديد رقم 42"]])if(!library32.some(a=>a[0]===entry[0]))library32.push(entry);
// Previous V5 screens permitted opening an inactive term while writing into the
// selected semester's bucket. Preserve those records without migrating or
// changing their signed IDs. Only show such records in their explicit period.
const previousBucket=()=>db.semStore12?.[currentSemester()===1?2:1]||{};
const liveRows=kind=>(db[kind]||[]).filter(x=>!x.cancelled2026);const misplaced=(kind,p=null)=>(Array.isArray(previousBucket()[kind])?previousBucket()[kind]:[]).filter(d=>!d.cancelled2026&&activePeriod(d?.period)&&(p===null||d.period===p)&&!(db[kind]||[]).some(x=>String(x.id)===String(d.id)));
const misplacedSlot=(kind,key)=>misplaced(kind).find(d=>d.readySlot4998===key);
// A sync may redraw the same logical screen. Preview requests are tied to
// route/semester/selection, not a replaceable DOM node. Navigating away and
// returning still increments the generation; a new preview supersedes old.
let meetingViewGeneration=0,meetingLogicalView=null,meetingPreviewEpoch=0;
function logicalMeetingView(){return canonical([route,currentSemester(),years(),draft?.p,draft?.k,draft?.n,draft?.period,draft?.id,draft?.readySlot4998,draft?.meetingId4998,draft?.path]);}
function noteMeetingView(){const key=logicalMeetingView();if(key!==meetingLogicalView){meetingLogicalView=key;meetingViewGeneration++;}}
function beginMeetingPreview(){noteMeetingView();const key=meetingLogicalView,generation=meetingViewGeneration,request=++meetingPreviewEpoch;return ()=>request===meetingPreviewEpoch&&generation===meetingViewGeneration&&logicalMeetingView()===key;}
const archivedStep=(kind,d)=>{
 const showLocal=async(still=beginMeetingPreview())=>{try{const viewer=await meetingPdf(),blob=await pdf(doc(kind,d)),bytes=new Uint8Array(await blob.arrayBuffer());if(still())await viewer.openBytes(bytes,{title:(d.title||'السجل المحفوظ')+' — نسخة تاريخية محفوظة',filename:d.title||'السجل المحفوظ'})}catch(e){if(still())toast(e.message||'تعذر فتح نسخة السجل المحفوظ')}};
 if(hostedMeeting()){let m=kind==='meetings'?d:[...(db.meetings||[]),...misplaced('meetings')].find(x=>String(x.id)===String(d.meetingId));if(m){void openExistingMeeting(m,showLocal,{readOnly:true});return;}}
 void showLocal();
};
const planned=(p,n)=>((db.adminPlanner2026||{}).meetings||[]).find(m=>m.period===p&&m.title===n&&![...db.meetings,...misplaced('meetings',p)].some(x=>x.id===m.id));
const roleRefs={'مدير المدرسة':28,'وكيل المدرسة':20,'الوكيل للشؤون التعليمية':34,'الوكيل لشؤون الطلاب':36,'الوكيل للشؤون المدرسية':35,'معلم':30,'الموجه الطلابي':31,'رائد النشاط':32,'المساعد الإداري':29,'مسؤول الأمن والسلامة':33};
const committeeRefs={'اللجنة الإدارية':16,'لجنة التوجيه والإرشاد':26,'لجنة التحصيل الدراسي':24,'لجنة التميز':25,'فريق الصندوق المدرسي':22,'فريق الأمن والسلامة':21,'فريق عمل الطلاب ذوي الإعاقة':23};
// Preserve the 16 approved meeting templates under their proper folders.
const committees=()=>({...committees32,...(approvedName(23)?{'فريق عمل الطلاب ذوي الإعاقة':['',library32.find(x=>x[0]===approvedName(23))?.[1]||'مراجعة الاحتياجات والمهام بحسب واقع المدرسة']}:{} )});
const meetingItems=ids=>ids.map(ref=>({n:approvedName(ref),i:library32.map(a=>a[0]).lastIndexOf(approvedName(ref)),ref})).filter(x=>x.n&&x.i>=0);
const groupRef=(k,n)=>k==='comm'?(committeeRefs[n]||18):(roleRefs[n]||14);
const roster=()=>[{id:'principal',name:db.director,roles:['مدير المدرسة',...(db.directorRoles40||[])]},...db.staff];
const membersOf=n=>roster().filter(person=>Array.isArray(person.roles)&&person.roles.includes(n));
// التشكيلات المحددة في الدليل التنظيمي لمدارس التعليم العام 1443هـ، ص17،19،21،23،25،27،29.
const deputyRoles=['وكيل المدرسة','الوكيل للشؤون التعليمية','الوكيل لشؤون الطلاب','الوكيل للشؤون المدرسية','وكيل المدرسة للشؤون التعليمية','وكيل المدرسة لشؤون الطلاب','وكيل المدرسة للشؤون المدرسية'];
const roleSpec=(name,designation,aliases=[name],all=false)=>({name,designation,aliases,all});
const schoolDirector=roleSpec('مدير المدرسة','رئيس اللجنة'),deputies=roleSpec('وكلاء المدرسة','أعضاء',deputyRoles,true);
const educationDeputy=designation=>roleSpec('الوكيل للشؤون التعليمية',designation,['الوكيل للشؤون التعليمية','وكيل المدرسة للشؤون التعليمية']);
const studentsDeputy=designation=>roleSpec('الوكيل لشؤون الطلاب',designation,['الوكيل لشؤون الطلاب','وكيل المدرسة لشؤون الطلاب']);
const schoolDeputy=designation=>roleSpec('الوكيل للشؤون المدرسية',designation,['الوكيل للشؤون المدرسية','وكيل المدرسة للشؤون المدرسية']);
const counselor=designation=>roleSpec('الموجه الطلابي',designation,['الموجه الطلابي','المرشد الطلابي']);
const activity=designation=>roleSpec('رائد النشاط',designation),health=designation=>roleSpec('المرشد الصحي',designation,['المرشد الصحي','الموجه الصحي']),admin=designation=>roleSpec('المساعد الإداري',designation,['المساعد الإداري','مساعد إداري']);
const committeePolicies=Object.freeze({
 'اللجنة الإدارية':{page:17,roles:[schoolDirector,deputies,counselor('عضو'),activity('عضو'),admin('مقرر اللجنة')],nominees:3},
 'لجنة التوجيه والإرشاد':{page:19,roles:[studentsDeputy('رئيس اللجنة'),educationDeputy('عضو'),counselor('مقرر اللجنة')],nominees:3},
 'لجنة التحصيل الدراسي':{page:21,roles:[educationDeputy('رئيس اللجنة'),counselor('مقرر اللجنة'),activity('عضو')],nominees:3,rank:'متقدم / خبير'},
 'لجنة التميز':{page:23,roles:[schoolDirector,deputies,counselor('عضو'),activity('مقرر اللجنة')],nominees:3},
 'فريق الصندوق المدرسي':{page:25,roles:[schoolDeputy('رئيس الفريق'),counselor('عضو'),activity('عضو'),admin('مقرر الفريق')],nominees:1,nomination:'ترشيح اللجنة الإدارية'},
 'فريق الأمن والسلامة':{page:27,roles:[schoolDeputy('رئيس الفريق'),counselor('عضو'),health('عضو')],nominees:2,nomination:'ترشيح اللجنة الإدارية'},
 'فريق عمل الطلاب ذوي الإعاقة':{page:29,roles:[studentsDeputy('رئيس الفريق'),counselor('عضو'),health('عضو'),roleSpec('معلم التربية الخاصة','عضو ومقرر الفريق',['معلم التربية الخاصة','معلم تربية خاصة'])],nominees:2,nomination:'ترشيح اللجنة الإدارية'}
});
function formationPlan(name,people){
 const policy=committeePolicies[name];if(!policy)return null;
 const roles=policy.roles.map(r=>({...r,candidates:people.filter(p=>(p.roles||[]).some(x=>r.aliases.includes(x)))}));
 const relevant=new Map();for(const r of roles)for(const p of r.candidates){const id=String(p.id);let entry=relevant.get(id)||{roles:[],auto:false};entry.roles.push(r);if(r.all||r.candidates.length===1)entry.auto=true;relevant.set(id,entry)}
 const nominees=people.filter(p=>p.id!=='principal'&&!relevant.has(String(p.id))&&(p.roles||[]).includes('معلم'));
 return {policy,roles,relevant,nominees};
}
function formationState(plan,selected){
 if(!plan)return {missing:[],ambiguous:[],chair:null,nomineeCount:0};
 const ids=new Set(selected.map(p=>String(p.id))),missing=[],ambiguous=[];
 for(const r of plan.roles){let chosen=r.candidates.filter(p=>ids.has(String(p.id)));if(!chosen.length)missing.push(r.name);if(!r.all&&r.candidates.length>1&&chosen.length!==1)ambiguous.push(r.name)}
 const chairRole=plan.roles.find(r=>r.designation.startsWith('رئيس')),chairs=chairRole?.candidates.filter(p=>ids.has(String(p.id)))||[];
 return {missing,ambiguous,chair:chairs.length===1?{id:String(chairs[0].id),name:chairs[0].name,role:chairRole.name}:null,nomineeCount:plan.nominees.filter(p=>ids.has(String(p.id))).length};
}
const generalMeetings=(p=null)=>{const map=new Map();library32.forEach((a,i)=>map.set(a[0],i));return [...map].filter(([n])=>generalIds.some(id=>approvedName(id)===n&&(p===null||!examId(id)||p%2===(id===41?0:1)))).map(([n,i])=>({n,i,ref:generalIds.find(id=>approvedName(id)===n)}))};
const groupKinds=k=>k==='comm'?['comm']:['job','duty'];
function recordsFor(p,k,n){
 const kinds=groupKinds(k);
 const existingTemplate= k==='comm'&&approvedName(committeeRefs[n]);
 const meetings=liveRows('meetings').filter(d=>kinds.some(kind=>d.readySlot4998===slot(p,kind+'-meeting',n))||(existingTemplate&&d.readySlot4998===slot(p,'meet',existingTemplate)));
 const duties=liveRows('duties').filter(d=>kinds.some(kind=>d.readySlot4998===slot(p,kind,n)));
 return {meetings,duties};
}
function groupPairs(p,k,n,records){
 return groupKinds(k).map(kind=>({kind,m:records.meetings.find(x=>x.readySlot4998===slot(p,kind+'-meeting',n))||(kind==='comm'?records.meetings.find(x=>x.readySlot4998===slot(p,'meet',approvedName(committeeRefs[n]))):null),d:records.duties.find(x=>x.readySlot4998===slot(p,kind,n))}));
}
function tileWithPreview(title,fn,ref,reference=true,meta=null){let b=btn(title,fn);if(ref){b.dataset.groupTemplatePreview=String(ref);b.dataset.groupTemplateReference=reference?'1':'0'}if(meta){const data={year:years(),...meta};b.dataset.meetingGroup=JSON.stringify(data);b.dataset.recordKey='meeting-group:'+slot(meta.p,meta.k,meta.n)}return b}
function openMeeting(p,n,i,key){if(!activePeriod(p))return;let existing=liveRows('meetings').find(d=>d.readySlot4998===key),prior=misplacedSlot('meetings',key);if(!existing&&prior){archivedStep('meetings',prior);return;}if(existing){if(hostedMeeting()&&existing.review4991&&groupIdentity(existing,null)&&!existing.sent4954&&!Object.keys(existing.signatures4951||{}).length&&!existing.signature){void openExistingMeeting(existing,()=>{draft={meetingId4998:existing.id};go('meetingSaved4998')})}else showDoc('meetings',existing);return;}const plan=planned(p,n);draft={id:plan?.id||uid(),period:p,date:plan?.date||today(),...(plan?.examStart4998?{examStart4998:plan.examStart4998}:{}),readySlot4998:key,readyTemplate4998:i,readyTitle4998:n};go('meetingForm')}
function savedNative(button,kind,d,readOnly=false){if(d){button.dataset.savedNativeKind=kind;button.dataset.savedNativeId=String(d.id);if(readOnly)button.dataset.savedNativeReadonly='1';}return button}
function history(title,meetings,duties=[]){meetings=meetings.filter(d=>!d.cancelled2026);duties=duties.filter(d=>!d.cancelled2026);
 if(!meetings.length&&!duties.length)return;
 app.append(el('h3',title));let g=grid();meetings.forEach(d=>g.append(savedNative(btn(d.title,()=>legacyExamTitle(d.title)&&hostedMeeting()?void openExistingMeeting(d,()=>showDoc('meetings',d)):showDoc('meetings',d)),'meetings',d,!d.review4991)));duties.forEach(d=>g.append(savedNative(btn(d.title,()=>showDoc('duties',d)),'duties',d,!d.meetingId)));app.append(g);
}
function annual(){
 // Leave unrelated custom annual folders and Word records in their original positions.
 for(let b of app.querySelectorAll('button[data-go="duties"],button[data-go="committees"]'))b.remove();
 for(let section of app.querySelectorAll('.d92section'))if(section.querySelector('h3')?.textContent==='الوصف الوظيفي')section.remove();
}
function meetingsHome(){
 const semester=currentSemester(),start=(semester-1)*2;
 app.replaceChildren(el('h2','الاجتماعات المدرسية'),el('p','الفصل الدراسي '+(semester===2?'الثاني':'الأول')+' — '+years()));
 const g=grid();for(let f=0;f<2;f++){const p=start+f,b=btn('الفترة '+(f?'الثانية':'الأولى'),()=>go('period'+p));b.dataset.meetingPeriod=String(p);g.append(b)}app.append(g);
 // The active semester's unassigned historical records remain accessible.
 // No record or saved slot is migrated, re-keyed, or deleted.
 history('محاضر وتكليفات سابقة غير مرتبطة بفترة',db.meetings.filter(d=>![0,1,2,3].includes(d.period)),db.duties.filter(d=>![0,1,2,3].includes(d.period)));
 const oldMeetings=misplaced('meetings'),oldDuties=misplaced('duties');if(oldMeetings.length||oldDuties.length){app.append(el('h3','محاضر وتكليفات محفوظة من مسار سابق لهذا الفصل'));const archived=grid();for(const [kind,docs] of [['meetings',oldMeetings],['duties',oldDuties]])for(const d of docs)archived.append(savedNative(btn(d.title||'سجل سابق',()=>archivedStep(kind,d)),kind,d,true));app.append(archived)}
}
// WebKit can lose the native click after a completed primary press while
// the authenticated meeting list settles. Recover only the explicit safe
// meeting navigation cards, not their other controls or any form action.
let meetingPress=null,meetingRecovery=null,lateMeetingClick=null;
const navTarget=target=>target instanceof Element?target.closest('button'):null;
function clearMeetingNavigation(){meetingPress=null;clearTimeout(meetingRecovery);meetingRecovery=null;}
function navKey(node){
 if(!node?.isConnected||node.disabled||!app.contains(node)||document.querySelector('dialog[open]'))return null;
 if(route==='meetings'&&node.dataset.meetingPeriod!==undefined){const p=Number(node.dataset.meetingPeriod);if(activePeriod(p))return 'period:'+p;}
 const period=/^period([0-3])$/.exec(route);if(period&&activePeriod(Number(period[1]))&&['meet','combined'].includes(node.dataset.meetingSection))return 'section:'+period[1]+':'+node.dataset.meetingSection;
 if(route==='packs4998'&&node.dataset.meetingGroup){try{const g=JSON.parse(node.dataset.meetingGroup);if(g.year===years()&&g.p===draft?.p&&activePeriod(g.p)&&['role','comm','meet'].includes(g.k)&&(draft.k==='combined'||draft.k===g.k))return 'group:'+canonical(g);}catch{}}
 return null;
}
const exactNavigation=(node,press)=>logicalMeetingView()===press.view&&navKey(node)===press.key;
document.addEventListener('pointerdown',e=>{clearMeetingNavigation();lateMeetingClick=null;const node=navTarget(e.target),key=navKey(node);if(e.isPrimary!==true||e.button!==0||!key)return;meetingPress={id:e.pointerId,key,view:logicalMeetingView(),x:e.clientX,y:e.clientY};},true);
document.addEventListener('pointermove',e=>{if(meetingPress?.id===e.pointerId&&Math.hypot(e.clientX-meetingPress.x,e.clientY-meetingPress.y)>10)clearMeetingNavigation();},true);
document.addEventListener('pointercancel',e=>{if(meetingPress?.id===e.pointerId)clearMeetingNavigation();},true);
document.addEventListener('click',e=>{clearMeetingNavigation();const late=lateMeetingClick;if(late&&e.isTrusted&&e.detail>0&&Date.now()<late.until&&Math.hypot(e.clientX-late.x,e.clientY-late.y)<=12){lateMeetingClick=null;e.preventDefault();e.stopImmediatePropagation();}},true);
window.addEventListener('blur',()=>{clearMeetingNavigation();lateMeetingClick=null;});
document.addEventListener('pointerup',e=>{const press=meetingPress,node=navTarget(e.target);if(!press||press.id!==e.pointerId)return;if(!exactNavigation(node,press)||Math.hypot(e.clientX-press.x,e.clientY-press.y)>10){clearMeetingNavigation();return;}clearTimeout(meetingRecovery);const x=e.clientX,y=e.clientY;meetingRecovery=setTimeout(()=>{if(meetingPress!==press)return;const visible=navTarget(document.elementFromPoint(x,y));clearMeetingNavigation();if(exactNavigation(visible,press)){lateMeetingClick={x,y,until:Date.now()+400};visible.click();}},200);},true);
const combinedLabel='التكليف وتوزيع المهام والوصف الوظيفي واللجان والفرق';
function packs(p){app.replaceChildren(el('h2',periodName(p)),el('p','اختر الاجتماعات العامة أو الملفات المتكاملة للتكليف والمهام واللجان.'));let g=grid();for(let [k,n] of [['meet','الاجتماعات العامة'],['combined',combinedLabel]]){const b=btn(n,()=>{draft={p,k};go('packs4998')});b.dataset.meetingSection=k;g.append(b);}app.append(g)}
function unclassifiedPeriod(p){
 let knownMeet=new Set([...generalMeetings(p),...meetingItems([14,18,19,20])].map(({n})=>slot(p,'meet',n))),knownDuty=new Set();
 for(let id of Object.values(committeeRefs))if(approvedName(id))knownMeet.add(slot(p,'meet',approvedName(id)));
 for(let [k,items] of [['role',tasks32],['comm',committees()]])for(let n of Object.keys(items))for(let kind of groupKinds(k)){knownMeet.add(slot(p,kind+'-meeting',n));knownDuty.add(slot(p,kind,n))}
 return {meetings:db.meetings.filter(d=>d.period===p&&!knownMeet.has(d.readySlot4998)),duties:db.duties.filter(d=>d.period===p&&!knownDuty.has(d.readySlot4998))};
}
function listPacks(){
 let {p,k}=draft,old=unclassifiedPeriod(p);app.replaceChildren(el('h2',periodName(p)),el('h3',k==='meet'?'الاجتماعات العامة':combinedLabel));
 const meetingCards=items=>{let g=grid();for(let {n,i,ref} of items){let key=slot(p,'meet',n),matches=liveRows('meetings').filter(d=>d.readySlot4998===key),prior=misplacedSlot('meetings',key),b=tileWithPreview(n+' — '+((matches.length||prior)?'محفوظ':'جاهز للتعبئة'),()=>openMeeting(p,n,i,key),ref,false,{p,k:'meet',n});if(matches.length===1&&!prior)savedNative(b,'meetings',matches[0],!matches[0].review4991);g.append(b)}app.append(g)};
 if(k==='meet'){meetingCards(generalMeetings(p));history('محاضر محفوظة سابقًا (غير مصنفة)',old.meetings);return}
 // The combined folder is one screen, not two further categories. Role and
 // committee card metadata stays unchanged for existing slots, reminders,
 // favorites, real PDF identity, and central sequential signatures.
 for(let [kind,title,items] of [['role','ملفات الوظائف والتكليفات',tasks32],['comm','ملفات اللجان والفرق',committees()]]){
  app.append(el('h3',title));let g=grid();
  for(let n of Object.keys(items)){let records=recordsFor(p,kind,n),pairs=groupPairs(p,kind,n,records),complete=pairs.some(x=>x.m&&x.d);let t=n+' — '+(complete?'محفوظ':records.meetings.length||records.duties.length?'جزئي':'جاهز للتعبئة');let b=tileWithPreview(t,()=>{const previous=[...groupKinds(kind).map(x=>misplacedSlot('meetings',slot(p,x+'-meeting',n))),...groupKinds(kind).map(x=>misplacedSlot('duties',slot(p,x,n))),kind==='comm'?misplacedSlot('meetings',slot(p,'meet',approvedName(committeeRefs[n]))):null].find(Boolean);if(previous){archivedStep(misplaced('meetings').includes(previous)?'meetings':'duties',previous);return;}const fallback=()=>{draft={p,k:kind,n};go('pack4998')};const complete=pairs.filter(x=>x.m&&x.d&&x.m.review4991&&x.d.meetingId===x.m.id);if(hostedMeeting()&&complete.length===1&&pairs.filter(x=>x.m||x.d).length===1)void openExistingMeeting(complete[0].m,fallback);else fallback()},groupRef(kind,n),true,{p,k:kind,n});
   if(records.meetings.length===1&&records.duties.length<=1&&(!records.duties.length||records.duties[0].meetingId===records.meetings[0].id))savedNative(b,'meetings',records.meetings[0],!records.meetings[0].review4991);if(kind==='role'){let note=el('small',membersOf(n).map(x=>x.name).join('، ')||'لم يحدد المكلف في إعدادات المدرسة');note.className='muted';b.append(note)}g.append(b)}
  app.append(g);
 }
 let shared=meetingItems([14,20,18,19]);if(shared.length){app.append(el('h3','محاضر التعريف والتكليف والتشكيل المشتركة'));meetingCards(shared)}
 history('تكليفات محفوظة سابقًا (غير مصنفة)',[],old.duties);
}
// Central poll may update unrelated records while a manager taps a period.
// The top-level period/menu buttons are stable navigation, not a live form.
function inMeetingView(){
 return ['meetings','packs4998','pack4998','meetingForm','meetingSaved4998'].includes(route)||/^period[0-3]$/.test(route)||route==='preview'&&typeof draft?.path==='string'&&/محاضر الاجتماعات|توزيع المهام/.test(draft.path);
}
function syncReadOnlyList(){
 if(route==='meetings'||/^period[0-3]$/.test(route))return true;
 return ['packs4998','pack4998','meetingSaved4998'].includes(route)&&!app.querySelector('form,.meeting4998-form');
}
function syncViewKey(){
 const p=/^period([0-3])$/.exec(route),common=[route,currentSemester(),years(),db.school,db.director,db.registry497?.cardPlacement||{},db.favorite4987||[]];
 if(p&&activePeriod(Number(p[1])))return canonical(common);
 if(route==='meetings')return canonical([...common,db.meetings.filter(d=>![0,1,2,3].includes(d.period)),db.duties.filter(d=>![0,1,2,3].includes(d.period)),misplaced('meetings'),misplaced('duties')]);
 if(syncReadOnlyList()&&['packs4998','pack4998','meetingSaved4998'].includes(route)){
  const period=draft?.p??db.meetings.find(m=>m.id===draft?.meetingId4998)?.period;
  if(!activePeriod(period))return null;
  return canonical([...common,draft,db.meetings.filter(d=>d.period===period),db.duties.filter(d=>d.period===period),misplaced('meetings',period),misplaced('duties',period),db.staff.map(p=>({id:p.id,name:p.name,roles:p.roles})),db.directorRoles40||[],(db.adminPlanner2026?.meetings||[]).filter(m=>m.period===period)]);
 }
 return null;
}
function canWriteMeeting(p){
 if(window.HaniRawCentralSync?.pendingSemesterSwitch?.()||Number.isInteger(p)&&!activePeriod(p)){toast('تغير الفصل الدراسي على جهاز آخر. بيانات النموذج باقية؛ اختر الفصل الصحيح من الرئيسية قبل اعتمادها.');return false;}
 return true;
}
window.HaniMeetingGroups=Object.freeze({activePeriod,inMeetingView,syncReadOnlyList,syncViewKey,open(spec){
 if(!spec||spec.year!==years()||![0,1,2,3].includes(spec.p))return false;
 if(!activePeriod(spec.p)){toast('هذا السجل في الفصل الدراسي الآخر؛ اختر الفصل من الرئيسية.');return false;}
 window.HaniViewGuard?.sync();
 let {p,k,n}=spec;if(k==='meet'){let match=[...generalMeetings(p),...meetingItems([14,18,19,20])].find(x=>x.n===n);if(!match)return false;openMeeting(p,n,match.i,slot(p,'meet',n));return true}
 if((k!=='role'&&k!=='comm')||!Object.hasOwn(k==='comm'?committees():tasks32,n))return false;
 const earlier=[...groupKinds(k).map(x=>misplacedSlot('meetings',slot(p,x+'-meeting',n))),...groupKinds(k).map(x=>misplacedSlot('duties',slot(p,x,n))),k==='comm'?misplacedSlot('meetings',slot(p,'meet',approvedName(committeeRefs[n]))):null].find(Boolean);if(earlier){archivedStep(misplaced('meetings').includes(earlier)?'meetings':'duties',earlier);return true;}
 const fallback=()=>{draft={p,k,n};go('pack4998')},pairs=groupPairs(p,k,n,recordsFor(p,k,n)),complete=pairs.filter(x=>x.m&&x.d&&x.m.review4991&&x.d.meetingId===x.m.id);if(hostedMeeting()&&complete.length===1&&pairs.filter(x=>x.m||x.d).length===1)void openExistingMeeting(complete[0].m,fallback);else fallback();return true;
}});
// Raw V5 uses the same central sequential API as the separate portal, not the
// legacy local signature mechanism. A group is immutable once a request exists.
// A role-specific folder uses the approved school-wide job-description (14)
 // or administrative distribution (20) meeting identity. Its actual title,
 // assignees, decision and tasks are kept in the signed integrated appendix.
 // Committees require their own matched approved meeting identity.
 const groupIdentity=(m,d)=>{let exact=catalog().find(x=>isMeetingId(x.id)&&x.name===m.title);const id=exact?.id||(d?(d.jobRole4992?14:!d.comm?20:0):0);return id?catalog().find(x=>x.id===id):null};
 const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
async function centralJson(path,init){const r=await fetch('/api/signing/'+path,{credentials:'same-origin',cache:'no-store',...init});return r}
async function groupSigning(m,d,anchor){
 if(!canWriteMeeting(m?.period))return;
 const combined=!!d;if(!m?.review4991||(combined?d.meetingId!==m.id:!!m.readyGroup4998)){toast('يلزم اعتماد محتوى المحضر وربط التكليف أولاً');return}
 const dlg=el('dialog');dlg.dir='rtl';dlg.style.cssText='width:min(94vw,620px);max-height:85vh;overflow:auto;padding:20px;border-radius:16px';const status=el('p','جارٍ التحقق من الحساب والنسخة المركزية…');status.setAttribute('role','status');
 // Closing the modal must release the background scroll lock immediately.
 // Restore the anchor without scrolling a subsequently opened long form.
 let disposed=false;dlg.dataset.meetingSignDialog='true';
 const disposeGroup=()=>{if(disposed)return;disposed=true;dlg.remove();window.HaniViewGuard?.sync();if(anchor?.isConnected)anchor.focus({preventScroll:true})};
 const closeGroup=()=>{if(dlg.open)dlg.close();disposeGroup()};
 const controls=el('div');dlg.append(el('h2','التوقيع التتابعي المركزي — '+m.title),status,controls,btn('إغلاق',closeGroup));document.body.append(dlg);dlg.addEventListener('close',disposeGroup,{once:true});dlg.showModal();window.HaniViewGuard?.sync();
 let owner=null,id=null; // transactionNumber is assigned by the central server and fetched below for the exact reference; it is not mutable meeting content.
 const contentOf=x=>{if(!x)return x;const {transactionNumber:serverNumber,...content}=x;return content;};
 const snapshot=canonical([contentOf(m),contentOf(d||null)]);const snapshotOf=p=>canonical([contentOf(p?.meetings?.find(x=>x.id===m.id)),contentOf(combined?p?.duties?.find(x=>x.id===d.id):null)]);const unchanged=()=>dlg.open&&snapshotOf(db)===snapshot;
 const open=()=>{const path='/hani-sequential-ui.html?portal=1&role=manager&fromTasks=1&record='+encodeURIComponent(id);closeGroup();window.HaniViewGuard?.remember();(window.HaniViewGuard?.navigate||location.assign.bind(location))(path)};
 try{
  const who=await centralJson('me');if(!who.ok)throw Error('سجّل الدخول بحساب المدير');const actor=await who.json();if(actor.role!=='manager')throw Error('الإجراء من حساب المدير فقط');owner=actor.id;
  id='v5-meeting-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(owner+'\n'+m.id))),x=>x.toString(16).padStart(2,'0')).join('');
  let prior=await centralJson('records/'+id);if(!dlg.open)return;
  if(prior.ok){status.textContent='الطلب محفوظ في المحرك المركزي؛ لن يُنشأ طلب جديد أو يُستبدل المستند.';controls.append(btn('فتح الطلب والتوقيعات والتصدير',open));return}
  if(prior.status!==404)throw Error('تعذر التحقق من الطلب السابق');
  if(!unchanged())throw Error('تغير المحضر أثناء التحقق؛ افتحه مجددًا');
  if(!combined&&(m.sent4954||Object.keys(m.signatures4951||{}).length||m.signature))throw Error('المحضر القديم محفوظ بتوقيعاته؛ لا يُستبدل بطلب جديد.');
  if(m.date>today())throw Error('لا يرسل قبل تاريخ الاجتماع');
  const identity=groupIdentity(m,d);if(!identity)throw Error('لا يوجد قالب اجتماع وزاري معتمد مطابق لهذا الملف؛ لم يُنشأ طلب توقيع');
  const sourceResponse=await fetch(new URL('templates4985/identity-'+String(identity.id).padStart(2,'0')+'.pdf',location.href),{credentials:'same-origin',cache:'no-store'});
  if(!sourceResponse.ok)throw Error('تعذر التحقق من قالب الهوية الوزارية؛ لم يُنشأ الطلب');
  const sourceBytes=new Uint8Array(await sourceResponse.arrayBuffer());
  if(String.fromCharCode(...sourceBytes.slice(0,5))!=='%PDF-')throw Error('قالب الهوية غير صالح؛ لم يُنشأ الطلب');
  const sourceDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',sourceBytes)),x=>x.toString(16).padStart(2,'0')).join('');

  await window.HaniRawCentralSync?.sync();if(!unchanged())throw Error('تغير المحضر أثناء المزامنة؛ افتحه مجددًا');
  const central=await centralJson('legacy-stage');if(!central.ok)throw Error('تعذر التحقق من الحفظ المركزي');const stage=await central.json();
  if(snapshotOf(stage.payload)!==snapshot)throw Error('المحضر والتكليف لم يتزامنا بعد أو تغير الإصدار المركزي');
  const response=await centralJson('legacy-stage/bindings');if(!response.ok)throw Error('تعذر التحقق من الحسابات');const bindings=await response.json();if(bindings.revision!==stage.revision)throw Error('تغيرت النسخة المشتركة؛ أعد فتح الطلب');
  const attendees=m.people||[],members=d?.people||[];
  if((combined&&!members.length)||(!combined&&!attendees.length)||[attendees,members].some(g=>new Set(g.map(p=>String(p.id))).size!==g.length))throw Error('راجع قائمة الحضور والمكلفين الفعليين');
  const resolvePerson=p=>{if(String(p.id)==='principal')return {account:owner,role:'manager'};const matches=bindings.bindings.filter(x=>x.source===String(p.id)&&x.active===true&&bindings.accounts.some(a=>a.id===x.target));if(matches.length!==1)throw Error('لم يرتبط بحساب بوابة بعد: '+p.name+'؛ أكمل الربط قبل طلب التوقيع.');return {account:matches[0].target,role:'teacher'}};
  const slots=[...attendees.map((p,i)=>({id:'attendance-'+(i+1),...resolvePerson(p)})),...members.map((p,i)=>({id:'duty-'+(i+1),...resolvePerson(p)})),{id:'manager',account:owner,role:'manager'}];
  const lines=x=>String(x||'').split('|').filter(Boolean).join('\n');
  status.textContent='الحضور: '+attendees.length+(combined?' • المكلفون: '+members.length:'')+' • ثم توقيع المدير على المحضر، ويكتمل تلقائيًا.';
  const send=btn('إنشاء طلب التوقيع التتابعي',async()=>{send.disabled=true;try{
   if(!unchanged())throw Error('تغير المحضر؛ أعد فتح الطلب');
   const who=await centralJson('me');if(!who.ok||(await who.json()).id!==owner)throw Error('تغير حساب المدير');
   const check=await centralJson('records/'+id);if(check.ok){status.textContent='الطلب محفوظ مسبقًا؛ افتح الطلب';controls.replaceChildren(btn('فتح الطلب والتوقيعات والتصدير',open));return}
   if(check.status!==404)throw Error('تعذر التحقق من الطلب السابق');
   const live=await centralJson('legacy-stage'),fresh=await centralJson('legacy-stage/bindings');
   if(!live.ok||!fresh.ok)throw Error('تعذر إعادة تحقق النسخة والحسابات');
   const liveData=await live.json(),freshData=await fresh.json();
   if(liveData.revision!==freshData.revision||snapshotOf(liveData.payload)!==snapshot||canonical(freshData.bindings)!==canonical(bindings.bindings)||!unchanged())throw Error('تغير المحضر أو الربط المركزي؛ أعد فتح الطلب');
   let no=m.number||'';const numberResponse=await centralJson('document-number',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reference:id})});
   if(numberResponse.ok)no=(await numberResponse.json()).number||no;
   else if(numberResponse.status!==404)throw Error('تعذر تثبيت رقم المعاملة');
   const body=combined?[identity.name,'المدرسة: '+db.school,'رئيس الاجتماع: '+(m.committeeChair4998?.name||db.director),'التاريخ: '+m.date,'رقم الاجتماع: '+no,'الفصل والفترة: '+(m.period<2?'الأول':'الثاني')+' / '+(m.period%2?'الثانية':'الأولى'),'المكان: '+m.place,'الوقت: '+(m.time||'—'),'جدول الأعمال:\nملف متكامل: '+m.title+'\n'+lines(m.agenda),'التوصيات المقترحة:\n'+lines(m.recommendations4991),'القرارات المعتمدة:\n'+lines(m.decisions)+'\nالملف المتكامل للقرار والتكليف والمهام — قالب الهوية '+identity.id+' SHA256:'+sourceDigest+'\n'+(d.comm?'قرار تشكيل اللجنة أو الفريق':'قرار التكليف وتحديد المسؤوليات')+'\n'+(d.committeeFormation4998?'التشكيل وفق الدليل ص '+d.committeeFormation4998.guidePage+' — الأدوار غير المسندة: '+(d.committeeFormation4998.unassigned.join('، ')||'لا يوجد')+' — المعلمون المرشحون: '+d.committeeFormation4998.nomineeCount+' / '+d.committeeFormation4998.expectedNominees+'\n':'')+'المكلفون الفعليون: '+d.people.map(x=>x.name+' ('+x.role+')').join('، ')+'\nالقرارات والتكليفات المرتبطة:\n'+d.title+' — '+d.people.map(x=>x.name+' ('+x.role+')').join('، ')+'\n'+lines(d.tasks),'موعد الاجتماع القادم: '+(m.next||'—'),'مسار التوقيعات: حضور / إقرار المهام / توقيع المدير','الحاضرون:\n'+attendees.map(p=>p.name+' — '+p.role).join('\n'),'المقرون بالمهام والمسؤوليات:\n'+members.map(p=>p.name+' — '+p.role).join('\n')].join('\n'):[identity.name,'المدرسة: '+db.school,'رئيس الاجتماع: '+db.director,'التاريخ: '+m.date,'رقم الاجتماع: '+no,'الفصل والفترة: '+(m.period<2?'الأول':'الثاني')+' / '+(m.period%2?'الثانية':'الأولى'),'المكان: '+(m.place||'—'),'الوقت: '+(m.time||'—'),'جدول الأعمال:\n'+(examId(identity.id)?'بداية الاختبارات الشهرية: '+m.examStart4998+'\n':'')+lines(m.agenda),'التوصيات المقترحة:\n'+lines(m.recommendations4991),'القرارات المعتمدة:\n'+lines(m.decisions)+'\nمحضر الاجتماع العام — قالب الهوية '+identity.id+' SHA256:'+sourceDigest,'موعد الاجتماع القادم: '+(m.next||'—'),'مسار التوقيعات: حضور / توقيع المدير','الحاضرون:\n'+attendees.map(p=>p.name+' — '+p.role).join('\n')].join('\n');
   if(!unchanged())throw Error('تغير المحضر؛ أعد فتح الطلب');
   const posted=await centralJson('records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,body,slots})});
   if(!posted.ok)throw Error('لم يصل تأكيد الإنشاء؛ أعد فتح الطلب للتحقق قبل المحاولة');
   const record=await posted.json();if(record.id!==id)throw Error('لم يصل المرجع المتوقع');
   status.textContent='تم حفظ طلب التوقيع التتابعي — بانتظار التوقيعات';controls.replaceChildren(btn('فتح الطلب والتوقيعات والتصدير',open));
  }catch(e){status.textContent=e.message;send.disabled=false}});
  controls.append(send);
 }catch(e){if(dlg.open)status.textContent=e.message}
}
const beforeCommitteeDoc=doc;doc=function(kind,record){const out=beforeCommitteeDoc(kind,record);if(kind==='meetings'&&record?.committeeChair4998){for(const page of out.pages||[])if(Array.isArray(page.lines))page.lines=page.lines.map(line=>typeof line==='string'&&line.startsWith('برئاسة مدير المدرسة:')?'رئيس الاجتماع: '+record.committeeChair4998.name:line)}return out};

// Hosted manager authoring only: actual ministry template before creation,
// actual exact central PDF when it exists. Never label a local rendering as
// the centrally signed document. Preview modal leaves the form unchanged.
const hostedMeeting=()=>/^\/api\/signing\/v5-original\//.test(location.pathname);
let meetingPdfLoading;
function meetingPdf(){if(window.HaniPdfPreview)return Promise.resolve(window.HaniPdfPreview);if(!meetingPdfLoading)meetingPdfLoading=new Promise((resolve,reject)=>{const script=el('script');script.src='/hani-pdf-preview.js';script.onload=()=>window.HaniPdfPreview?resolve(window.HaniPdfPreview):reject(Error('عارض PDF غير متاح'));script.onerror=()=>reject(Error('تعذر تحميل عارض PDF'));document.head.append(script)}).catch(e=>{meetingPdfLoading=null;throw e});return meetingPdfLoading}
async function readMeetingCentral(m){
 const who=await centralJson('me');if(!who.ok)throw Error('تعذر التحقق من حساب المدير');const actor=await who.json();if(actor.role!=='manager')throw Error('المدير فقط');
 const ref='v5-meeting-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(actor.id+'\n'+m.id))),x=>x.toString(16).padStart(2,'0')).join('');
 const rec=await centralJson('records/'+ref);if(rec.status===404)return null;if(!rec.ok)throw Error('تعذر التحقق من المستند المركزي');const record=await rec.json();if(record.id!==ref)throw Error('مرجع المستند غير مطابق');return {ref,record,actor};
}
async function verifyMeetingPreview(ref,version,actor){
 const [identity,current]=await Promise.all([centralJson('me'),centralJson('records/'+encodeURIComponent(ref))]);
 if(!identity.ok||!current.ok)throw Error('تعذر تأكيد الحساب والمستند المركزي');
 const who=await identity.json(),record=await current.json();
 if(who.id!==actor.id||who.school!==actor.school||who.role!=='manager')throw Error('تغير الحساب؛ لم تُعرض المعاينة');
 if(record.id!==ref||record.version!==version||record.cancelled)throw Error('تغيرت نسخة المستند؛ افتح المعاينة من جديد');
}
async function openExistingMeeting(m,fallback,{readOnly=false}={}){
 const still=beginMeetingPreview();
 try{
 const current=await readMeetingCentral(m);if(!still())return;if(!current){fallback(still);return}
 const {ref,record,actor}=current;if(record.cancelled)throw Error('المستند ملغى ولا توجد معاينة معتمدة حالية');
 const viewer=await meetingPdf();const bytes=await viewer.fetchBytes('/api/signing/records/'+encodeURIComponent(ref)+'/preview-pdf?version='+record.version);
 await verifyMeetingPreview(ref,record.version,actor);if(!still())return;
 const next=record.slots?.find(x=>!x.ink),state=record.approval?(record.meetingCompletion?.mode==='all-required-signatures-v1'?'مكتمل بالتوقيعات':'معتمد'):next?.role==='manager'?'بانتظار توقيع المدير':next?'بانتظار توقيعات الحضور أو المكلفين':'بانتظار اعتماد المدير';
 const dialog=await viewer.openBytes(bytes,{title:m.title+' — '+state,filename:m.title});if(!still()){if(dialog.open)dialog.close();return;}
 if(!readOnly&&dialog.open&&!record.approval){const action=el('button',record.meetingCompletion?.mode==='all-required-signatures-v1'?'متابعة التوقيعات':'متابعة التوقيعات والاعتماد');action.type='button';action.onclick=()=>{dialog.close();window.HaniViewGuard?.remember();(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-sequential-ui.html?portal=1&role=manager&fromTasks=1&record='+encodeURIComponent(ref))};dialog.querySelector('div')?.append(action)}
 // Only the exact authenticated manager record may expose correction, and only for the displayed version.
 if(readOnly)return;
 try{const editable=await centralJson('records/'+encodeURIComponent(ref)+'/reissue');if(editable.ok&&dialog.open&&still()){const projected=await editable.json();const who=await centralJson('me');if(dialog.open&&still()&&projected.id===ref&&projected.version===record.version&&who.ok){const manager=await who.json();if(manager.id===actor.id&&manager.role==='manager'&&dialog.open&&still()){const action=el('button','تعديل المستند وإعادة التوقيعات');action.type='button';action.onclick=()=>{dialog.close();window.HaniViewGuard?.remember();(window.HaniViewGuard?.navigate||location.assign.bind(location))('/hani-record-revision.html?portal=1&role=manager&record='+encodeURIComponent(ref))};dialog.querySelector('div')?.append(action)}}}}catch{}
 }catch(e){if(still())toast(e.message||'تعذر فتح المستند المركزي')}
}
// Hosted meeting dates: Hijri picker is the only visible input; Gregorian ISO
// remains the wire value, never infer a second date or silently change archives.
function meetingDateField(title,date,{optional=false}={}){
 if(!hostedMeeting())return label(title,date);
 const wrap=el('div');wrap.className='meeting4998-date-field';const heading=el('span',title);heading.className='meeting4998-date-title';date.type='hidden';date.hidden=true;date.setAttribute('aria-hidden','true');date.tabIndex=-1;
 const choose=el('button');choose.type='button';choose.className='meeting4998-date-picker';choose.setAttribute('aria-haspopup','dialog');choose.setAttribute('aria-label',title+' — اختيار التاريخ الهجري');const primary=el('bdi');primary.dir='ltr';const secondary=el('bdi');secondary.dir='ltr';const hint=el('small');hint.append(secondary,el('span',' م'));const suffix=el('span',' هـ ▾');choose.append(primary,suffix);
 const update=()=>{const has=!!date.value;primary.textContent=has?schoolDate4991.dateDisplay(date.value,'islamic-umalqura'):'اختيار التاريخ الهجري';suffix.hidden=!has;secondary.textContent=has?schoolDate4991.dateDisplay(date.value,'gregory'):'';hint.hidden=!has};
 const commit=v=>{date.value=v;date.dispatchEvent(new Event('input',{bubbles:true}));date.dispatchEvent(new Event('change',{bubbles:true}));update()};choose.onclick=()=>window.schoolCalendar5000?.pick(date.value,commit);date.addEventListener('change',update);wrap.append(heading,date,choose,hint);
 if(optional){const clear=el('button','مسح الموعد');clear.type='button';clear.className='meeting4998-date-clear';clear.onclick=()=>commit('');wrap.append(clear)}update();return wrap;
}
function meetingDetails(title,children){const d=el('details'),sum=el('summary',title);d.className='meeting4998-details';d.append(sum,...children);return d}
function meetingTemplate(id,title,m=null,d=null){
 const identity=catalog().find(x=>x.id===id);if(!identity)return el('p','قالب الهوية غير متاح');
 const section=el('section');section.className='meeting4998-preview';const image=el('img');image.alt='مصغرة قالب الهوية: '+identity.name;image.src=new URL('template-previews/identity-'+String(id).padStart(2,'0')+'.jpg',location.href).href;image.loading='eager';
 const action=el('button',m?'معاينة PDF':'معاينة قالب PDF');action.type='button';action.className='meeting4998-preview-action';action.append(image);const caption=el('span',m?'عرض المستند المركزي إن وجد، وإلا القالب الفارغ':'تكبير قالب الهوية الوزارية قبل التعبئة');action.append(caption);const status=el('small');status.setAttribute('role','status');section.append(action,status);
 action.onclick=async()=>{action.disabled=true;const still=beginMeetingPreview();try{
 let exact=null,url=new URL('templates4985/identity-'+String(id).padStart(2,'0')+'.pdf',location.href),heading=identity.name+' — القالب الفارغ قبل الاعتماد';
 if(m){const who=await centralJson('me');if(!who.ok)throw Error('تعذر التحقق من حساب المدير');const actor=await who.json();if(actor.role!=='manager')throw Error('المدير فقط');const ref='v5-meeting-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(actor.id+'\n'+m.id))),x=>x.toString(16).padStart(2,'0')).join('');const rec=await centralJson('records/'+ref);if(rec.ok){const record=await rec.json();if(record.id!==ref||!Number.isSafeInteger(record.version)||record.cancelled)throw Error('مرجع المستند غير مطابق');exact={ref,version:record.version,actor};url='/api/signing/records/'+encodeURIComponent(ref)+'/preview-pdf?version='+record.version;heading=m.title+' — '+(record.meetingCompletion?.mode==='all-required-signatures-v1'?(record.approval?'المحضر المكتمل بالتوقيعات':'معاينة المحضر قبل اكتمال التوقيعات'):(record.approval?'المستند المعتمد':'معاينة المستند المركزي قبل الاعتماد'))}else if(rec.status!==404)throw Error('تعذر التحقق من المستند المركزي')}
 const viewer=await meetingPdf();const bytes=await viewer.fetchBytes(url);if(exact)await verifyMeetingPreview(exact.ref,exact.version,exact.actor);if(!still())return;const dialog=await viewer.openBytes(bytes,{title:heading,filename:title});if(!still()&&dialog.open)dialog.close();
 }catch(e){if(still()){if(action.isConnected)status.textContent=e.message||'تعذر فتح PDF';else toast(e.message||'تعذر فتح PDF')}}finally{action.disabled=false}};
 return section;
}
function compactGeneral(){
 const entry=draft,template=library32[entry.readyTemplate4998],identity=catalog().find(x=>x.name===entry.readyTitle4998&&isMeetingId(x.id));if(!template||!identity)return false;
 const f=el('form');f.id='editor';f.className='panel form meeting4998-form';const date=input('date');date.name='date';date.required=true;date.value=entry.date||today();const exam=input('date');exam.name='examStart4998';exam.value=entry.examStart4998||'';const place=input();place.name='place';place.value='إدارة المدرسة';const next=input('date');next.name='next';const agenda=el('textarea');agenda.name='agenda4991';agenda.value=String(template[1]||'').replaceAll('|','\n');const recommendations=el('textarea');recommendations.name='recommendations4991';recommendations.value=String(template[2]||'').replaceAll('|','\n');const decisions=el('textarea');decisions.name='decisions4991';decisions.value='';
 const attendee=el('div');attendee.className='meeting4998-roster';const people=roster();for(const person of people){const ch=input('checkbox');ch.name='meetingPeople';ch.value=String(person.id);attendee.append(label(person.name,ch))}
 const review=input('checkbox');review.name='review4991';review.required=true;const reviewLabel=label('راجعت المحضر والحضور الفعلي',review);reviewLabel.className='check';const submit=el('button','حفظ المحضر');submit.type='submit';submit.className='primary';
 f.append(meetingTemplate(identity.id,entry.readyTitle4998),meetingDateField(examId(identity.id)?'التاريخ الهجري للاجتماع':'التاريخ الهجري',date));if(examId(identity.id)){f.append(meetingDateField('تاريخ بداية الاختبارات الشهرية (هجري)',exam),el('p','حدد موعد الاجتماع قبل الاختبارات الشهرية بأسبوع على الأقل. هذا الموعد للاختبارات الشهرية فقط، وليس للاختبارات النهائية. يمكنك حفظ الموعد دون إثبات انعقاد الاجتماع أو توقيع المعلمين.'));const schedule=btn('حفظ موعد الاجتماع والتذكير',async()=>{if(!canWriteMeeting(entry.period))return;if(!date.value||!validExam(identity.id,entry.period,date.value,exam.value)){toast('حدد موعد الاجتماع قبل بداية الاختبارات الشهرية بأسبوع على الأقل');return}let before=db.adminPlanner2026,planner={...(before||{weekly:null,checked:{},meetings:[],editorial:[]})};const existing=planned(entry.period,entry.readyTitle4998);planner.meetings=(planner.meetings||[]).filter(x=>x.id!==existing?.id&&x.id!==entry.id);planner.meetings.push({id:entry.id,title:entry.readyTitle4998,period:entry.period,date:date.value,examStart4998:exam.value});schedule.disabled=true;db.adminPlanner2026=planner;try{if(!await save())throw Error('تعذر حفظ موعد الاجتماع');toast('تم حفظ موعد الاجتماع والتذكير');go('period'+entry.period)}catch(e){db.adminPlanner2026=before;schedule.disabled=false;toast(e.message)}});f.append(schedule)}f.append(label('المكان',place),el('h3','الحاضرون الفعليون'),attendee,meetingDetails('محاور الاجتماع والتوصيات والقرارات',[label('محاور الاجتماع',agenda),label('التوصيات المقترحة',recommendations),label('القرارات الفعلية',decisions),meetingDateField('موعد الاجتماع القادم (اختياري)',next,{optional:true})]),reviewLabel,submit);
 f.addEventListener('input',e=>{if(e.target!==review)review.checked=false});
 f.onsubmit=async ev=>{ev.preventDefault();if(!canWriteMeeting(entry.period))return;const selected=new Set([...f.querySelectorAll('[name=meetingPeople]:checked')].map(x=>x.value));if(examId(identity.id)&&(!validExam(identity.id,entry.period,date.value,exam.value)||date.value>today())){toast('حدد تاريخًا صحيحًا قبل الاختبارات الشهرية بأسبوع؛ للمواعيد المستقبلية استخدم حفظ موعد الاجتماع');return}if(!selected.size||!review.checked||!agenda.value.trim()||!date.value||next.value&&next.value<date.value){toast('أكمل المحضر وحدد الحضور الفعلي وأكد المراجعة');return}const join=x=>x.value.split(/\n/).map(t=>t.trim()).filter(Boolean).join('|');const data={...entry,...(examId(identity.id)?{examStart4998:exam.value}:{}),period:entry.period,title:template[0],number:db.meetings.length+1,date:date.value,place:place.value,next:next.value,agenda:join(agenda),recommendations4991:join(recommendations),decisions:join(decisions),source:template[3],review4991:true,people:people.filter(p=>selected.has(String(p.id))).map(p=>({id:p.id,name:p.name,role:(p.roles||[]).join('، ')||'معلم'}))};submit.disabled=true;db.meetings.push(data);try{if(!await save())throw Error('تعذر حفظ المحضر');draft={meetingId4998:data.id};route='meetingSaved4998';draw();toast('تم حفظ المحضر')}catch(e){db.meetings=db.meetings.filter(x=>x.id!==data.id);submit.disabled=false;toast(e.message)}};
 app.replaceChildren(el('h2',entry.readyTitle4998),f);return true;
}
function savedGeneral(){const m=liveRows('meetings').find(x=>x.id===draft?.meetingId4998),identity=m&&groupIdentity(m,null);if(!m||!identity){app.replaceChildren(el('p','المحضر غير متاح'));return}const b=btn('إرسال ومتابعة التوقيع التتابعي المركزي',()=>groupSigning(m,null,b));app.replaceChildren(el('h2',m.title),meetingTemplate(identity.id,m.title,m),el('p','الحاضرون: '+(m.people||[]).map(x=>x.name).join('، ')),el('p','توقيع الحضور أولًا، ثم توقيع المدير على المحضر، ويُحفظ تلقائيًا.'),b)}
const meetingStyle=el('style');meetingStyle.textContent='#app .meeting4998-date-field{display:grid;gap:4px;min-width:0}#app .meeting4998-date-field input[hidden]{display:none!important}#app .meeting4998-date-title{font-weight:700}#app .meeting4998-date-picker{display:flex;align-items:center;justify-content:center;gap:6px;background:#edf5f0;color:#174c43;border:1px solid #bdd9cd;border-radius:10px;font-size:18px;font-weight:700;min-height:44px;max-width:100%}#app .meeting4998-date-field small{color:#536b61;text-align:center}#app .meeting4998-date-field bdi{direction:ltr;unicode-bidi:isolate;white-space:nowrap}#app .meeting4998-date-field [hidden]{display:none!important}#app .meeting4998-date-clear{justify-self:end;min-height:34px;padding:4px 10px;font-size:13px}#app .meeting4998-preview{display:flex;flex-direction:column;align-items:center;gap:6px;margin:8px 0 16px}#app .meeting4998-preview-action{display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap;min-height:100px;max-width:100%;padding:8px 16px;border-radius:14px;background:#edf5f0;color:#174c43;border:1px solid #c6dacf;font-weight:700}#app .meeting4998-preview img{height:112px;width:auto;max-width:100%;object-fit:contain;box-shadow:0 3px 8px #1233;background:#fff}#app .meeting4998-form{display:grid;gap:10px}#app .meeting4998-form h3{margin:8px 0 2px}#app .meeting4998-details{padding:10px;border:1px solid #d3e4dd;border-radius:12px;background:#f6faf8;min-width:0}#app .meeting4998-details summary{font-weight:700;cursor:pointer;min-height:36px;padding:4px;color:#176b60}#app .meeting4998-roster{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:6px;min-width:0}#app .meeting4998-roster label{display:flex;align-items:center;justify-content:space-between;gap:9px;min-height:44px;border:1px solid #d3e4dd;border-radius:10px;padding:7px 10px;margin:0;background:#f7faf8;overflow-wrap:anywhere}#app .meeting4998-roster input[type=checkbox]{width:21px!important;height:21px!important;min-height:21px!important;flex:none;margin:0}';document.head.append(meetingStyle);

function combinedPreview(p,k,n,m,d){let a=doc('meetings',m),b=doc('duties',d);let title=k==='comm'?'قرار تشكيل '+n:k==='job'?'قرار التكليف — '+n:'قرار التكليف وتوزيع المهام — '+n;let {signatures4951,signature,...unsigned}=d;let decision={...unsigned,title:'معاينة غير معتمدة — '+title,tasks:'المكلفون / الأعضاء المبينون أدناه|يعمل بالتكليف وفق المهام والاختصاصات المرفقة',people:d.people};let c=doc('duties',decision);let bundle={title:n+' — معاينة الملف المحلي (الاعتماد من التوقيع المركزي)',path:'السجلات/السجلات السنوية/'+years()+'/'+periodName(p)+'/'+k+'/'+n+'.pdf',pages:[...a.pages,...c.pages,...b.pages]};showPreview(bundle)}
function pack(){let {p,k,n}=draft,records=recordsFor(p,k,n),pairs=groupPairs(p,k,n,records),pair=pairs.find(x=>x.m&&x.d)||pairs.find(x=>x.m||x.d)||pairs[0];k=pair.kind;let m=pair.m,d=pair.d,mkey=slot(p,k+'-meeting',n),dkey=slot(p,k,n),v=(k==='comm'?committees():tasks32)[n];if(!v){app.replaceChildren(el('p','النموذج غير متاح'));return}app.replaceChildren(el('h2',n),el('p',periodName(p)));history('الوثائق الموجودة — دون تغيير مستند أو توقيع محفوظ',records.meetings,records.duties);
 for(let pair of pairs)if(pair.m&&pair.d){const title='معاينة وتصدير الملف المتكامل'+(pairs.filter(x=>x.m&&x.d).length>1?' — '+(pair.kind==='job'?'الوصف الوظيفي':'توزيع المهام'):'');const identity=hostedMeeting()&&groupIdentity(pair.m,pair.d);if(identity){const section=meetingTemplate(identity.id,n,pair.m,pair.d);section.querySelector('button').setAttribute('aria-label',title);app.append(section)}else app.append(btn(title,()=>combinedPreview(p,pair.kind,n,pair.m,pair.d)));
 if(/^\/api\/signing\/v5-original\//.test(location.pathname)&&pair.m.review4991&&pair.d.meetingId===pair.m.id){let b=btn('إرسال ومتابعة التوقيع التتابعي المركزي',()=>groupSigning(pair.m,pair.d,b));app.append(b)}}
 if(m&&d){app.append(el('p','التوقيعات والاعتماد من المحرك المركزي.'));return}
 // A complete record in an old differently named slot must not be regenerated.
 if(records.meetings.length&&records.duties.length){app.append(el('p','الأجزاء محفوظة في ملفات سابقة مختلفة؛ افتحها أعلاه دون إعادة إنشاء أو دمج توقيعاتها.'));return}let f=el('form');f.className='panel form meeting4998-form';let date=input('date');date.value=m?.date||d?.date||today();date.required=true;let place=input();place.value=m?.place||'إدارة المدرسة';let agenda=el('textarea'),approvedMeeting=k==='comm'?library32.find(x=>x[0]===approvedName(committeeRefs[n])):null;agenda.value=(m?.agenda||approvedMeeting?.[1]||'مناقشة '+n+'|مراجعة الاختصاصات وتحديد المسؤوليات|'+v[1]).replaceAll('|','\n');let recommendations=el('textarea');recommendations.value=(m?.recommendations4991||approvedMeeting?.[2]||'متابعة تنفيذ المهام وتوثيق النتائج').replaceAll('|','\n');let decisions=el('textarea');decisions.value=(m?.decisions||'').replaceAll('|','\n');let tasks=el('textarea');tasks.value=(d?.tasks||v[1]).replaceAll('|','\n');if(hostedMeeting())f.append(meetingTemplate(k==='comm'?committeeRefs[n]:k==='job'?14:20,n));f.append(el('h3','١. محضر الاجتماع'),meetingDateField('التاريخ الهجري',date),label('المكان',place),meetingDetails('محاور الاجتماع والتوصيات والقرارات',[label('محاور الاجتماع',agenda),label('التوصيات المقترحة',recommendations),label('القرارات الفعلية',decisions)]),el('h3','٢. قرار التشكيل أو التكليف'));let people=roster(),checks=[],attendeeChecks=[],known=k==='comm'&&!d&&!m?formationPlan(n,people):null,freshCommittee=k==='comm'&&!d&&!m,formationStatus=null,extraReview=null,chairSelect=null;
 if(known){f.append(el('p','الدليل التنظيمي، ص '+known.policy.page+' — الأدوار من ملفات المنسوبين.'));formationStatus=el('p');formationStatus.setAttribute('role','status');formationStatus.style.color='#78520c';f.append(formationStatus)}
 else if(freshCommittee){f.append(el('p','لم يحدد المرجع المرفق أعضاء هذا التشكيل بالأسماء أو المسميات؛ اختر الأعضاء والرئيس الفعليين دون افتراض.'))}
 const selectedPeople=()=>people.filter((_,i)=>checks[i]?.checked);
 const updateFormation=()=>{
  if(known){const now=formationState(known,selectedPeople()),issues=[...now.missing.map(x=>'لم يُسند: '+x),...now.ambiguous.map(x=>'حدد شخصًا واحدًا: '+x),...(now.nomineeCount!==known.policy.nominees?['المعلمون المرشحون: '+now.nomineeCount+' من '+known.policy.nominees]:[])];formationStatus.textContent=issues.join(' • ')||'اكتمل تحديد الأعضاء حسب التشكيل.';
  if(extraReview){extraReview.parentElement.hidden=!issues.length;extraReview.checked=false}}
  if(chairSelect){const prior=chairSelect.value;chairSelect.replaceChildren(new Option('اختر الرئيس الفعلي',''));for(const person of selectedPeople())chairSelect.add(new Option(person.name,String(person.id)));if([...chairSelect.options].some(o=>o.value===prior))chairSelect.value=prior}
 };
 const assignees=el('div');assignees.className='meeting4998-roster';f.append(assignees);for(let person of people){let ch=input('checkbox');ch.name='groupAssignee4998';ch.value=String(person.id);let info=known?.relevant.get(ch.value),nominee=known?.nominees.some(x=>String(x.id)===ch.value);
  ch.checked=known?!!info?.auto:!!(d?.people||m?.people||[]).find(x=>String(x.id)===ch.value)||(!freshCommittee&&!m&&!d&&membersOf(n).some(x=>String(x.id)===ch.value));checks.push(ch);
  if(known&&!info&&!nominee)continue;
  if(info?.auto){ch.disabled=true;ch.title='مسند في ملف المنسوب'}
  ch.onchange=updateFormation;
  const assignedRole=info?info.roles.map(r=>r.designation+' — '+r.name).join('، '):nominee?'معلم مرشح (اختيار صريح)':(person.roles||[]).join('، ');
  assignees.append(label(person.name+' — '+assignedRole,ch));
 }
 if(known){let note='اختر '+known.policy.nominees+' من المعلمين بترشيح فعلي.';if(known.policy.rank)note+=' الرتبة المطلوبة: '+known.policy.rank+'؛ لا يفترض النظام الرتبة، تحقق منها قبل الحفظ.';if(known.policy.nomination)note+=' '+known.policy.nomination+'.';f.append(el('p',note));extraReview=input('checkbox');const warning=label('راجعت الشواغر والعدد الناقص الظاهر؛ لا أعتبرها عضويات مكتملة',extraReview);warning.className='check';f.append(warning)}
 else if(freshCommittee){chairSelect=select([['','اختر الرئيس الفعلي']]);f.append(label('رئيس اللجنة أو الفريق',chairSelect))}
 if(!m){const attendees=el('div');attendees.className='meeting4998-roster';f.append(el('h3','الحاضرون الفعليون في الاجتماع'),attendees);
 for(let person of people){let ch=input('checkbox');ch.name='groupAttendee4998';ch.value=String(person.id);ch.checked=false;attendeeChecks.push(ch);attendees.append(label(person.name,ch))}
 }
 updateFormation();
 f.append(el('h3','٣. المهام والاختصاصات'),meetingDetails('عرض أو تعديل المهام',[label('المهام',tasks)]),el('p','توقيع الحضور وإقرار المهام مستقلان، ثم توقيع المدير على المحضر، ويُحفظ تلقائيًا.'));if(m||d)f.append(el('p','يوجد جزء محفوظ سابقاً؛ سيبقى دون تعديل ويضاف الجزء الناقص فقط.'));let review=input('checkbox'),reviewLabel=label('راجعت البيانات الفعلية وأوافق على حفظها',review);reviewLabel.className='check';reviewLabel.style.minHeight='44px';reviewLabel.style.scrollMarginBlock='72px';review.style.flex='0 0 21px';f.append(reviewLabel);let submit=el('button','حفظ وفتح الملف المتكامل');submit.type='submit';submit.className='primary';f.append(submit);app.append(f);f.onsubmit=async ev=>{ev.preventDefault();if(!canWriteMeeting(p))return;if(!review.checked||!date.value||!checks.some(x=>x.checked)||!agenda.value.trim()||!tasks.value.trim()||(!m&&!attendeeChecks.some(x=>x.checked)&&!(n==='مدير المدرسة'&&k==='job'&&checks.filter(x=>x.checked).length===1&&checks.some(x=>x.checked&&x.value==='principal')))){toast('أكمل البيانات واختر المكلفين والحاضرين الفعليين وأكد المراجعة');return}let chosen=selectedPeople(),resolution=formationState(known,chosen);
 if(known&&(resolution.ambiguous.length||resolution.nomineeCount>known.policy.nominees)){toast('راجع التشكيل: اختر صاحب كل دور الملتبس ولا تتجاوز عدد المعلمين المطلوب');return}
 if(known&&(resolution.missing.length||resolution.nomineeCount!==known.policy.nominees)&&!extraReview.checked){toast('راجع الشواغر وعدد المرشحين قبل الحفظ');return}
 const explicitChair=freshCommittee?(known?resolution.chair:(()=>{const person=chosen.find(x=>String(x.id)===chairSelect.value);return person?{id:String(person.id),name:person.name,role:'رئيس اللجنة أو الفريق'}:null})()):null;
 if(freshCommittee&&!explicitChair){toast('لا يمكن افتراض رئيس اللجنة. عيّن الدور في ملف المنسوب أولًا.');return}
 submit.disabled=true;let selected=chosen.map(x=>({id:x.id,name:x.name,role:known?(known.relevant.get(String(x.id))?.roles.map(r=>r.designation+' — '+r.name).join('، ')||'عضو — معلم مرشح'):k==='job'?n:(x.roles||[]).join('، ')})),join=x=>x.value.split(/\n/).map(t=>t.trim()).filter(Boolean).join('|');let attendees=people.filter(person=>attendeeChecks.some(ch=>ch.checked&&ch.value===String(person.id))).map(person=>({id:person.id,name:person.name,role:(person.roles||[]).join('، ')||'معلم'}));let mm=m||{id:uid(),period:p,date:date.value,number:db.meetings.length+1,place:place.value,title:approvedMeeting?.[0]||'محضر اجتماع '+n,agenda:join(agenda),recommendations4991:join(recommendations),decisions:join(decisions),people:attendees,...(freshCommittee?{committeeChair4998:explicitChair}:{}),review4991:true,readyGroup4998:n==='مدير المدرسة'&&k==='job'?'director':'integrated',readySlot4998:mkey};let dd=d||{id:uid(),period:p,date:date.value,title:(k==='comm'?'مهام واختصاصات ':k==='job'?'الوصف الوظيفي — ':'توزيع المهام — ')+n,comm:k==='comm',tasks:join(tasks),people:selected,...(known?{committeeFormation4998:{guidePage:known.policy.page,unassigned:resolution.missing,nomineeCount:resolution.nomineeCount,expectedNominees:known.policy.nominees,rank:known.policy.rank||null}}:{}),...(!m?{meetingId:mm.id}:{}),readySlot4998:dkey,...(k==='job'?{jobRole4992:n}:{})};if(!m)db.meetings.push(mm);if(!d)db.duties.push(dd);try{if(!await save())throw Error('تعذر حفظ الملف');toast('تم حفظ الملف');draw()}catch(e){if(!m)db.meetings=db.meetings.filter(x=>x.id!==mm.id);if(!d)db.duties=db.duties.filter(x=>x.id!==dd.id);toast(e.message);submit.disabled=false}}}
const state=()=>db.sources4998||{files:{},rows:[],days:[],manual:[]};async function update(fn){let old=db.sources4998,next=structuredClone(state());fn(next);db.sources4998=next;if(!await save()){db.sources4998=old;throw Error('تعذر الحفظ')}toast('تم الحفظ');draw()}
function input(type='text'){let e=el('input');e.type=type;return e}function label(t,e){let l=el('label',t);l.append(e);return l}function select(values){let s=el('select');for(let [v,t] of values)s.add(new Option(t,v));return s}function staff(){return select(db.staff.map(p=>[p.id,p.name]))}function attach(file){return new Promise((res,rej)=>{if(!file||file.size>2*1024*1024)return rej(Error('اختر ملفاً لا يتجاوز ٢ ميغابايت في النسخة التجريبية'));let r=new FileReader();r.onload=()=>res({name:file.name,data:r.result,size:file.size});r.onerror=rej;r.readAsDataURL(file)})}function downloadSource(f){let a=el('a');a.href=f.data;a.download=f.name;a.click()}function safe(fn){return async()=>{try{await fn()}catch(e){toast(e.message||'تعذر الإجراء')}}}
function sources(){app.replaceChildren(el('h2','مطابقة حضوري وفارس / بوابة التعلم'),el('p','مستقل عن متابعة استكمال الإجراءات. المرفقات تحفظ كمرجع؛ أدخل الصفوف المؤكدة يدوياً. لا يوجد استخراج آلي من PDF أو Excel أو الصور بعد.'));let st=state();for(let [k,t] of [['hud','تقرير حضوري'],['far','تقرير فارس / بوابة التعلم']]){let s=el('section');s.className='panel';let f=input('file');f.accept='.pdf,.xlsx,.xls,.csv,image/*';s.append(el('h3',t),f,btn('حفظ التقرير',safe(async()=>{let a=await attach(f.files[0]);await update(x=>{x.files[k]=[...(x.files[k]||[]),a]})})));for(let a of st.files[k]||[])s.append(btn(a.name,()=>downloadSource(a)));app.append(s)}let g=grid();g.append(btn('إدخال صف مؤكد من التقرير',()=>go('sourceRow4998')),btn('الإجازات وتعليق الدراسة',()=>go('daysOff4998')),btn('الحضور اليدوي عند تعذر حضوري',()=>go('manual4998')),btn('نتائج المطابقة',()=>go('result4998')));app.append(g)}
function entry(kind){let d=input('date');d.value=today();let p=staff(),n=input(),end=input('date');end.value=today();let f=input('file');f.accept='.pdf,image/*';let a=input('time'),b=input('time');app.replaceChildren(el('h2',kind==='row'?'إدخال بيانات التقرير':kind==='day'?'الإجازات وتعليق الدراسة':'الحضور اليدوي — سجل مرجعي'));let src=select([['hud','حضوري'],['far','فارس / بوابة التعلم']]),v=select([['absence','غياب مرصود'],['approved','إجازة معتمدة'],['pending','طلب قيد المراجعة']]);if(kind==='row')app.append(label('المصدر',src),label('المعلم',p),label('التاريخ',d),label('الحالة',v),label('نوع الإجازة / ملاحظة',n));if(kind==='day')app.append(label('من',d),label('إلى',end),label('الحدث (إجازة رسمية أو تعليق)',n),label('التعميم',f));if(kind==='manual')app.append(label('المعلم',p),label('التاريخ',d),label('الحضور',a),label('الانصراف',b),label('السبب',n),label('إثبات حضور موقع',f));app.append(btn('حفظ',safe(async()=>{if(!d.value||kind!=='day'&&!p.value||kind==='day'&&(!end.value||end.value<d.value||!n.value.trim())||kind==='manual'&&(!a.value||!b.value||!f.files[0]))throw Error('أكمل البيانات المطلوبة');let attachment=f.files[0]?await attach(f.files[0]):null;await update(x=>{if(kind==='row'){if(src.value==='hud'&&v.value!=='absence'||src.value==='far'&&v.value==='absence')throw Error('اختر حالة تناسب مصدر التقرير');x.rows.push({src:src.value,staff:p.value,date:d.value,status:v.value,note:n.value})}if(kind==='day')x.days.push({from:d.value,to:end.value,note:n.value,attachment});if(kind==='manual')x.manual.push({staff:p.value,date:d.value,in:a.value,out:b.value,note:n.value,attachment})});back()})));let rows=kind==='row'?state().rows:kind==='day'?state().days:state().manual;for(let r of rows)app.append(el('p',[r.date||r.from,r.to,name(r.staff),r.note].filter(Boolean).join(' — ')))}
function result(){let s=state();app.replaceChildren(el('h2','نتائج مطابقة المدخلات المؤكدة'),el('p','عدم وجود إجازة في المدخلات لا يعني عدم رفعها. التعليق أو الإثبات اليدوي يحتاج مراجعة المدير.'));for(let r of s.rows.filter(x=>x.src==='hud'&&x.status==='absence')){let external=s.rows.filter(x=>x.src==='far'&&x.staff===r.staff&&x.date===r.date),off=s.days.filter(x=>x.from<=r.date&&x.to>=r.date),manual=s.manual.filter(x=>x.staff===r.staff&&x.date===r.date),events=db.events.filter(x=>String(x.absent)===r.staff&&x.date===r.date);let panel=el('section');panel.className='panel';panel.append(el('h3',name(r.staff)+' — '+r.date),el('p','منظومتي المدرسية: '+(events.length?'واقعة محفوظة':'لا توجد واقعة مطابقة')),el('p','نظام الإجازات: '+(external.map(x=>x.status==='approved'?'إجازة معتمدة '+x.note:'طلب قيد المراجعة').join('، ')||'لم يظهر في المدخلات')),el('p','التقويم: '+(off.map(x=>x.note).join('، ')||'لا يوجد حدث مدخل')),el('p','الحضور اليدوي: '+(manual.length?'إثبات مرفق — يحتاج مراجعة':'لا يوجد إثبات مدخل')));app.append(panel)}if(!s.rows.some(x=>x.src==='hud'))app.append(el('p','أدخل الغيابات المؤكدة من حضوري أولاً.'))}
let old=draw;draw=function(){const period=/^period([0-3])$/.exec(route);if(period&&!activePeriod(Number(period[1]))||['packs4998','pack4998'].includes(route)&&!activePeriod(draft?.p)||route==='meetingForm'&&draft?.readySlot4998&&!activePeriod(draft?.period)){route='meetings';draft=null;}noteMeetingView();old();if(route==='cat3')annual();else if(route==='meetings')meetingsHome();else if(/^period[0-3]$/.test(route))packs(+route.slice(6));else if(route==='packs4998')listPacks();else if(route==='pack4998')pack();else if(route==='meetingSaved4998')savedGeneral();else if(route==='sources4998')sources();else if(route==='sourceRow4998')entry('row');else if(route==='daysOff4998')entry('day');else if(route==='manual4998')entry('manual');else if(route==='result4998')result();else if(route==='attendance'){let g=app.querySelector('#operations4991 .ops91grid');if(g)g.append(btn('مركز مطابقة التقارير والمرفقات',()=>go('sources4998')),btn('الإجازات وتعليق الدراسة',()=>go('daysOff4998')),btn('مشكلات حضوري — إثباتات الحضور',()=>go('manual4998')))}else if(route==='preview'&&/^\/api\/signing\/v5-original\//.test(location.pathname)){if(draft?.path){let m=db.meetings.find(x=>draft.path.endsWith('/محاضر الاجتماعات/'+x.id+'.pdf')),d=db.duties.find(x=>x.meetingId===m?.id&&m)||db.duties.find(x=>x.meetingId&&draft.path.endsWith('/توزيع المهام/'+x.id+'.pdf'));m=m||db.meetings.find(x=>x.readyGroup4998&&x.id===d?.meetingId);if(m&&(!m.readyGroup4998||d)){app.querySelector('[data-sign4951]')?.remove();let b=btn('إرسال ومتابعة التوقيع التتابعي المركزي',()=>groupSigning(m,d,b));app.prepend(b)}}}else if(route==='meetingForm'&&draft?.readySlot4998){if(hostedMeeting()){if(compactGeneral())return;app.replaceChildren(el('h2','القالب غير متاح'),el('p','لا يوجد لهذا الاجتماع قالب معتمد بالهوية الوزارية الجديدة؛ لم يُنشأ محضر من نموذج قديم.'));return;}let f=app.querySelector('#editor'),s=f?.querySelector('[name=template]'),p=f?.querySelector('[name=period]');if(s){s.value=String(draft.readyTemplate4998);s.dispatchEvent(new Event('change'));s.closest('label').hidden=true}if(p){p.value=String(draft.period);p.closest('label').hidden=true}let h=app.querySelector('h2');if(h)h.textContent=draft.readyTitle4998}};draw();
})();
