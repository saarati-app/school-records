import {mount as mountResultsAnalysis} from './results-analysis.js';
import {mount as mountExamControl} from './exam-control.js';
import {addAnnualPortfolioAction} from './portfolio-annual.js';
import {mountDocumentScan} from './document-scan.js';
import {portfolioIllustrations,portfolioIcons,portfolioCategoryIcon,portfolioScene} from './portfolio-art.mjs';
import {positionPopup} from './popup.js';
import {managerAssignmentOptions,managerAssignmentBadge} from './authority-ui.js';
import {isolatedDate,todayISO,schoolDatePicker,schoolDateDefault,schoolDay} from './dates.js';
// Clean, same-document ancillary views. No inherited UI or external frames.
const labels={'exam-control':'كنترول الاختبارات النهائية','results-analysis':'تحليل النتائج','teacher-assessment':'مصادر تقييم المعلمين','administration-requests':'ملفات طلبات الإدارة','school-calendar':'تقويم المدرسة وحالات التعليق',home:'الرئيسية',records:'سجلاتي المدرسية','records-daily':'السجلات اليومية','records-weekly':'السجلات الأسبوعية','records-monthly':'السجلات الشهرية','records-annual':'السجلات السنوية','records-general':'السجلات العامة','student-review':'متابعات الطلاب وإفاداتهم','absence-folder':'الغياب والانتظار','absence-days':'الغياب حسب اليوم','absence-event':'مساءلة الغياب','waiting-day':'انتظار اليوم',messages:'المراسلات',reminders:'التذكيرات',absence:'مساءلات المعلمين','absence-new':'تسجيل غياب معلم','absence-teacher':'ملف غياب المعلم','absence-day':'غياب حسب اليوم',waiting:'حصص الانتظار',cumulative:'السجل التراكمي',meetings:'الاجتماعات',meeting:'الاجتماع',letters:'خطاباتي','blank-letter':'خطاب فارغ','assignment-letter':'خطاب تكليف',weekly:'متابعة الأعمال التحريرية',guides:'الأدلة',timetable:'الجدول المدرسي','student-attendance':'سجل غياب الطلاب','student-review':'سجل أداء الطلاب','class-followup':'حصصي ومتابعة الطلاب',hodoor:'تعطل حضوري',portfolio:'ملف الإنجاز',notices:'إعلانات المدرسة',tasks:'المهام','documents-archive':'السجلات المحفوظة','other-files':'ملفات أخرى','student-certificates':'شهادات شكر الطلاب','teacher-certificates':'شهادات شكر المعلمين'};
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const button=(title,fn,cls='btn')=>{const b=el('button',cls,title);b.type='button';b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){b.dispatchEvent(new CustomEvent('clean-error',{detail:e.message,bubbles:true}));}finally{b.disabled=false;}});return b};
const title=(root,t,sub)=>{root.append(el('h1','',t));if(sub)root.append(el('p','muted',sub))};
const tile=(t,fn,sub)=>{const b=button('',fn,'card extra-tile');b.append(el('strong','',t));if(sub)b.append(el('small','muted',sub));return b};
// Organizer metadata never changes the underlying route, record, template or account IDs.
const defaultParents=Object.freeze({
 records:'home','absence-folder':'home',letters:'home',timetable:'home','other-files':'home',
 'records-daily':'records','records-weekly':'records','records-monthly':'records','records-annual':'records','records-general':'records',
 absence:'records-daily',weekly:'records-weekly',meetings:'records-annual','student-attendance':'records-daily','student-review':'records-daily','documents-archive':'records-general',messages:'records-general',
 'absence-new':'absence-folder','absence-days':'absence-folder',waiting:'absence-folder',cumulative:'absence-folder',
 'school-calendar':'other-files',guides:'other-files',hodoor:'other-files',notices:'other-files',portfolio:'other-files',reminders:'other-files','student-certificates':'other-files','teacher-certificates':'other-files'
});
const containers=['home','records','records-daily','records-weekly','records-monthly','records-annual','records-general','absence-folder','other-files','favorites'];
const folderNames=new Set(Object.keys(defaultParents));
const routeParams={absence:['teacher','date'],'absence-new':['teacher','from','to'],'absence-teacher':['teacher'],'absence-event':['teacher','key'],'absence-day':['date'],'waiting-day':['date'],meetings:['meetingPeriod'],meeting:['id','template','templateId','roleName','committee','meetingPeriod'],weekly:['id','date'],letters:['id'],portfolio:['teacher','category'],notices:['edit','before'],'class-followup':['teacher','class','date','period'],hodoor:['id'],tasks:['id'],'documents-archive':['id']};
const safeRoute=r=>{
 if(!r||typeof r.name!=='string'||!Object.hasOwn(labels,r.name)||r.name==='home')return null;
 const allowed=routeParams[r.name]||[],params=Object.fromEntries(Object.entries(r.params||{}).map(([k,v])=>[k,k==='templateId'&&Number.isInteger(v)?String(v):v]).filter(([k,v])=>allowed.includes(k)&&typeof v==='string'&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v)));
 if(params.meetingPeriod!==undefined&&!['1','2'].includes(params.meetingPeriod))return null;
 if(r.name==='meeting'&&(params.templateId||params.template)){const t=Number(params.templateId||params.template);if(![12,14,15,16,17,18,19,20,21,22,23,24,25,26,27,39,40,41,42].includes(t)||params.roleName&&params.committee)return null;delete params.template;params.templateId=String(t);}
 return {name:r.name,params};
};
const key=r=>JSON.stringify([r.name,Object.entries(r.params||{}).sort()]);
const legitimateDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
function canPlace(organizer,name,parent){
 if(!folderNames.has(name)||!containers.includes(parent)||name===parent)return false;
 let cursor=parent,seen=new Set();
 while(cursor&&cursor!=='home'&&cursor!=='favorites'){
  if(cursor===name||seen.has(cursor))return false;seen.add(cursor);
  cursor=organizer[cursor]?.parent||defaultParents[cursor];
 }
 return true;
}
function cleanOrganizer(x){
 const out=Object.create(null);
 for(const [name,value] of Object.entries(x||{})){
  if(!folderNames.has(name)||!value||typeof value!=='object')continue;
  const entry={};if(typeof value.label==='string'&&value.label.trim()&&value.label.trim().length<=48&&!/[\x00-\x1f\x7f]/.test(value.label))entry.label=value.label.trim();
  if(containers.includes(value.parent)&&value.parent!==name)entry.parent=value.parent;
  if(Number.isInteger(value.rank)&&Math.abs(value.rank)<=1000)entry.rank=value.rank;
  if(Object.keys(entry).length)out[name]=entry;
 }
 // Invalid/cyclic persisted preferences fall back to the known original hierarchy.
 for(const [name,value] of Object.entries(out))if(value.parent&&!canPlace(out,name,value.parent))delete value.parent;
 return out;
}
const timingLabels={daily:'يومي',weekly:'أسبوعي',monthly:'شهري هجري',date:'تاريخ محدد','term-start':'بداية كل فصل دراسي'};
const defaultTermReminders=[['15','اجتماع التهيئة وبداية الفصل الدراسي'],['14','اجتماع التعريف بالأوصاف الوظيفية'],['20','اجتماع توزيع المهام الإدارية'],['18','اجتماع تشكيل اللجان المدرسية'],['19','اجتماع تشكيل فرق العمل']].map(([templateId,title])=>({id:'term-start-'+templateId,target:{name:'meeting',params:{templateId}},title,frequency:'term-start',start:'1970-01-01'}));
const templateContainers=[...containers,'meetings','letters'];
const displayName=(v,n=160)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=n&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
const templateOrigin=r=>r?.name==='meeting'&&r.params?.templateId&&!r.params.id?'meetings':['blank-letter','assignment-letter'].includes(r?.name)&&Object.keys(r.params||{}).length===0?'letters':null;
function cleanShortcuts(raw){const out=Object.create(null);for(const v of Object.values(raw||{}).slice(0,100)){const target=safeRoute(v?.target),origin=templateOrigin(target),title=displayName(v?.title);if(!origin||!title||!templateContainers.includes(v.parent))continue;out[key(target)]={target,title,origin,parent:v.parent,...(displayName(v.label,48)?{label:displayName(v.label,48)}:{})};}return out}
function templateView(shortcuts,route,title,origin){const target=safeRoute(route);if(!target||templateOrigin(target)!==origin)return null;const stored=shortcuts[key(target)];return {target,origin,key:key(target),title:stored?.title||title,label:stored?.label||title,parent:stored?.parent||origin};}
const norm=x=>{
 const favorites=Array.isArray(x?.favorites)?x.favorites.map(safeRoute).filter(Boolean).slice(0,80):[];
 const reminders=Array.isArray(x?.reminders)?x.reminders.flatMap(r=>{const t=safeRoute(r?.target);if(!t||typeof r.id!=='string'||r.id.length>80||!Object.hasOwn(timingLabels,r.frequency)||!legitimateDate(r.start))return[];if(r.frequency==='weekly'&&(!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6))return[];if(r.frequency==='monthly'&&(!Number.isInteger(r.day)||r.day<1||r.day>30))return[];return [{id:r.id,target:t,frequency:r.frequency,start:r.start,weekday:r.weekday,day:r.day,...(displayName(r.title)?{title:displayName(r.title)}:{})}]}).slice(0,100):[];
 if(x?.termRemindersInitialized!==true)for(const r of defaultTermReminders){if(!reminders.some(v=>v.id===r.id||v.frequency==='term-start'&&key(v.target)===key(r.target)))reminders.push(r);}
 return {...(x&&typeof x==='object'&&!Array.isArray(x)?x:{}),favorites:[...new Map(favorites.map(f=>[key(f),f])).values()],reminders:reminders.slice(0,100),termRemindersInitialized:true,organizer:cleanOrganizer(x?.organizer),shortcuts:cleanShortcuts(x?.shortcuts)};
};
const storageKey=ctx=>'manzoomati.clean.preferences.'+ctx.me.id;
async function prefs(ctx){
 if(ctx.me.role==='manager'){
  const snapshot=await ctx.api('legacy-stage',{term:false});
  return {data:norm(snapshot.payload?.cleanPreferences),snapshot};
 }
 let p;try{p=JSON.parse(localStorage.getItem(storageKey(ctx))||'{}')}catch{}return {data:norm(p)};
}
async function mutate(ctx,fn){
 for(let attempt=0;attempt<4;attempt++){
  const {data,snapshot}=await prefs(ctx),next=norm(fn(data));
  if(ctx.me.role!=='manager'){localStorage.setItem(storageKey(ctx),JSON.stringify(next));return next}
  const payload={...(snapshot.payload||{schema:1,staff:[],events:[]}),cleanPreferences:next};
  try{await ctx.api('legacy-stage',{method:'POST',term:false,body:{revision:snapshot.revision||0,expectedAccount:ctx.me.id,payload}});return next}catch(e){if(e.status!==409||attempt===3)throw e}
 }
}
const routeTitle=(data,r,fallback)=>r.name==='meetings'&&r.params?.meetingPeriod==='2'?'اجتماعات الفترة الثانية':data.shortcuts?.[key(r)]?.label||data.shortcuts?.[key(r)]?.title||fallback||data.organizer[r.name]?.label||labels[r.name]||r.name;
export async function toggleFavorite(ctx,route){
 const r=safeRoute(route);if(!r){ctx.notice('هذا القسم لا يُضاف للمفضلة.','error');return false}
 if(ctx.me.role!=='manager')r.params={};
 let added=false;await mutate(ctx,p=>{const old=p.favorites.some(x=>key(x)===key(r));added=!old;p.favorites=old?p.favorites.filter(x=>key(x)!==key(r)):[...p.favorites,r];if(old&&p.organizer[r.name]?.parent==='favorites'&&!Object.keys(r.params).length)delete p.organizer[r.name].parent;if(old&&p.shortcuts[key(r)]?.parent==='favorites')p.shortcuts[key(r)].parent=p.shortcuts[key(r)].origin;return p});
 ctx.notice(added?'أضيف إلى المفضلة':'أزيل من المفضلة');return added;
}
export async function loadOrganizer(ctx){return (await prefs(ctx)).data.organizer}
export async function organizeCards(ctx,parent,items){
 if(ctx.me.role!=='manager')return items;
 const data=ctx.readPresentationPreferences?norm(await ctx.readPresentationPreferences()):(await prefs(ctx)).data,organizer=data.organizer,seen=new Set(),out=[];
 for(const item of items){if(seen.has(item.name))continue;seen.add(item.name);const placement=organizer[item.name]?.parent;if(!placement||placement===parent)out.push({...item,title:organizer[item.name]?.label||item.title});}
 for(const [name,value] of Object.entries(organizer))if(value.parent===parent&&!seen.has(name)){out.push({name,title:value.label||labels[name],subtitle:'قسم من أقسام المنظومة'});seen.add(name)}
 for(const v of Object.values(data.shortcuts||{}))if(v.parent===parent&&v.origin!==parent)out.push({name:v.target.name,params:v.target.params,key:key(v.target),title:v.label||v.title,originalTitle:v.title,subtitle:'نموذج معتمد',template:true,origin:v.origin});
 return out.map((x,i)=>({...x,order:i+(x.template?0:organizer[x.name]?.rank||0)})).sort((a,b)=>a.order-b.order).map(({order,...rest})=>rest);
}
const dialog=(heading,ctx)=>{if(!document.querySelector('link[data-module="extras"]')){const style=el('link');style.rel='stylesheet';style.href='/clean-v5/extras.css'+new URL(import.meta.url).search;style.dataset.module='extras';document.head.append(style)}const d=el('dialog','extra-organizer-dialog');d.append(el('h2','',heading));document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});ctx.signal?.addEventListener('abort',()=>{if(d.open)d.close()},{once:true});return d};
const error=(box,e)=>{box.textContent=e.message||'تعذر تنفيذ العملية';};
function preferenceDialog(ctx,route,parent,action){
 const back=()=>ctx.navigate(parent||route.name,parent?{}:route.params||{});
 void (async()=>{
  try{const {data}=await prefs(ctx);if(ctx.signal?.aborted)return;const current=data.organizer[route.name]||{},d=dialog(action==='rename'?'إعادة تسمية القسم':'نقل القسم إلى…',ctx),status=el('p','muted');
   let selected=action==='rename'?current.label||labels[route.name]:current.parent||defaultParents[route.name];
   if(action==='rename'){const field=line(d,'اسم العرض',input('text',selected));field.maxLength=48;field.oninput=()=>{selected=field.value.trim()};}
   else{
    const group=el('div','extra-destination-grid'),path=el('p','muted'),parents=target=>data.organizer[target]?.parent||defaultParents[target];const showBranch=target=>{selected=target;group.replaceChildren();path.textContent='وجهة النقل: '+(labels[target]||'المفضلة');
     if(target!=='home')group.append(button('رجوع إلى الأقسام الرئيسية',()=>showBranch('home'),'btn'));
     const here=button(target==='home'?'النقل إلى الرئيسية':'النقل إلى هذا القسم',()=>{selected=target;path.textContent='الوجهة المحددة: '+(labels[target]||'المفضلة')},'btn primary');here.disabled=!canPlace(data.organizer,route.name,target);group.append(here);
     const children=containers.filter(x=>x!=='home'&&x!=='favorites'&&parents(x)===target);if(target==='home')children.push('favorites');
     for(const child of children){const b=button(labels[child]||'المفضلة',()=>showBranch(child),'card');b.dataset.destination=child;b.disabled=!canPlace(data.organizer,route.name,child);group.append(b)}
    };
    showBranch('home');d.append(path,group);
   }
   const save=button(action==='rename'?'حفظ الاسم':'نقل القسم',async()=>{try{
    if(action==='rename'&&(!selected||selected.length>48||/[\x00-\x1f\x7f]/.test(selected)))throw Error('اكتب اسمًا واضحًا لا يتجاوز ٤٨ حرفًا');
    await mutate(ctx,p=>{const entry={...p.organizer[route.name]};if(action==='rename')entry.label=selected;else{if(!canPlace(p.organizer,route.name,selected))throw Error('لا يمكن نقل القسم داخل نفسه أو فرع تابع له');entry.parent=selected;if(selected==='favorites'){const fav={name:route.name,params:{}};if(!p.favorites.some(r=>key(r)===key(fav)))p.favorites.push(fav)}}p.organizer[route.name]=entry;return p});
    d.close();ctx.notice(action==='rename'?'تم تحديث اسم العرض':'تم نقل القسم');back();
   }catch(e){error(status,e)}},'btn primary');
   d.append(status,el('p','muted','لا تتغير البيانات أو ملفات السجل؛ يتغيّر مكان عرضه فقط.'),save,button('تراجع',()=>d.close()));d.showModal();
  }catch(e){ctx.notice(e.message,'error')}
 })();
}
export function folderMenu(ctx,route,{parent,title,origin}={}){
 if(!safeRoute(route))return null;
 const details=el('details','extra-folder-menu'),summary=el('summary','','⋮'),menu=el('div','extra-folder-options');summary.setAttribute('aria-label','خيارات '+(labels[route.name]||'القسم'));details.append(summary,menu);positionPopup(details,summary,menu,{width:220});
 const add=(label,fn)=>menu.append(button(label,async()=>{details.open=false;try{await fn()}catch(e){ctx.notice(e.message,'error')}}));
 if(ctx.me.role==='manager'&&origin&&templateOrigin(safeRoute(route))===origin){for(const [name,fn] of templateActions(ctx,route,title||labels[route.name],origin,parent))add(name,fn);return details;}
 add('المفضلة',()=>toggleFavorite(ctx,route));
 if(ctx.me.role==='manager'){
  for(const [label,fn] of managerAssignmentOptions(ctx,route))add(label,fn);
  add('توقيت / تذكير',()=>ctx.navigate('reminders',{targetView:route.name,...(route.params&&Object.keys(route.params).length?{targetParams:JSON.stringify(safeRoute(route).params)}:{})}));
  if(folderNames.has(route.name)&&Object.keys(route.params||{}).length===0){
   add('إعادة التسمية',()=>preferenceDialog(ctx,route,parent,'rename'));add('نقل القسم',()=>preferenceDialog(ctx,route,parent,'move'));
   for(const [label,delta] of [['تقديم البطاقة',-10],['تأخير البطاقة',10]])add(label,async()=>{await mutate(ctx,p=>{const e={...p.organizer[route.name]};e.rank=Math.min(1000,Math.max(-1000,(e.rank||0)+delta));p.organizer[route.name]=e;return p});ctx.navigate(parent||route.name,{});});
   add('استعادة المكان والاسم الأصليين',async()=>{await mutate(ctx,p=>{delete p.organizer[route.name];return p});ctx.notice('تمت استعادة العرض الأصلي');ctx.navigate(parent||route.name,{});});
  }
 }
 return details;
}
export async function loadTemplatePreferences(ctx){return (ctx.readPresentationPreferences?norm(await ctx.readPresentationPreferences()):(await prefs(ctx)).data).shortcuts;}
export function resolveTemplateView(prefs,route,title,origin){return templateView(prefs||{},route,title,origin);}
export function relocatedTemplates(prefs,parent){return Object.values(prefs||{}).filter(v=>v.parent===parent&&v.origin!==parent);}
function templatePreferenceDialog(ctx,route,title,origin,parent,kind){
 void(async()=>{try{const {data}=await prefs(ctx);if(ctx.signal?.aborted)return;const v=templateView(data.shortcuts,route,title,origin);if(!v)throw Error('النموذج غير متاح');
 const d=dialog(kind==='rename'?'إعادة تسمية النموذج':'نقل النموذج',ctx),status=el('p','muted');
 const control=kind==='rename'?line(d,'اسم العرض',input('text',v.label)):line(d,'المجلد',select(templateContainers.map(k=>[k,labels[k]||(k==='favorites'?'المفضلة':'ملفات أخرى')]),v.parent));if(kind==='rename')control.maxLength=48;
 d.append(status,el('p','muted','يتغير مكان عرض النموذج أو اسمه فقط، ولا يتغير المستند الرسمي أو السجل المحفوظ.'),button('حفظ',async()=>{try{if(kind==='rename'&&!displayName(control.value,48))throw Error('اكتب اسمًا واضحًا لا يتجاوز ٤٨ حرفًا');if(kind==='move'&&!templateContainers.includes(control.value))throw Error('حدد المجلد');await mutate(ctx,p=>{const current=templateView(p.shortcuts,route,title,origin),entry={target:current.target,origin,title:current.title,parent:kind==='move'?control.value:current.parent,label:kind==='rename'?control.value.trim():current.label};p.shortcuts[key(current.target)]=entry;if(entry.parent==='favorites'&&!p.favorites.some(f=>key(f)===key(current.target)))p.favorites.push(current.target);else if(current.parent==='favorites'&&entry.parent!=='favorites')p.favorites=p.favorites.filter(f=>key(f)!==key(current.target));return p});d.close();ctx.notice(kind==='rename'?'تم تحديث اسم العرض':'تم نقل النموذج');ctx.navigate(parent||origin,parent==='meetings'&&origin==='meetings'?{tab:route.params?.roleName?'teams':route.params?.committee?(route.params.committee.startsWith('فريق')?'teams':'committees'):[14,19,20].includes(Number(route.params?.templateId))?'teams':Number(route.params?.templateId)===18?'committees':'general',...(route.params?.meetingPeriod?{meetingPeriod:route.params.meetingPeriod}:{})}:{})}catch(e){error(status,e)}},'btn primary'),button('تراجع',()=>d.close()));d.showModal();
 }catch(e){ctx.notice(e.message,'error')}})();
}
export function templateActions(ctx,route,title,origin,parent=origin){
 const target=safeRoute(route);if(!target||templateOrigin(target)!==origin)return [];
 return [...managerAssignmentOptions(ctx,target),['المفضلة',async()=>{let added=false;await mutate(ctx,p=>{const current=templateView(p.shortcuts,target,title,origin);if(!p.shortcuts[key(target)])p.shortcuts[key(target)]={target,origin,title:current.title,parent:current.parent};const old=p.favorites.some(f=>key(f)===key(target));added=!old;p.favorites=old?p.favorites.filter(f=>key(f)!==key(target)):[...p.favorites,target];if(old&&p.shortcuts[key(target)]?.parent==='favorites')p.shortcuts[key(target)].parent=origin;return p});ctx.notice(added?'أضيف إلى المفضلة':'أزيل من المفضلة');if(parent==='favorites')ctx.navigate('favorites');}],['توقيت / تذكير',()=>ctx.navigate('reminders',{targetView:target.name,targetParams:JSON.stringify(target.params),targetTitle:title})],['إعادة التسمية',()=>templatePreferenceDialog(ctx,target,title,origin,parent,'rename')],['نقل القسم',()=>templatePreferenceDialog(ctx,target,title,origin,parent,'move')]];
}
const today=todayISO;
const ar=s=>String(s).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const hijri=d=>legitimateDate(d)?isolatedDate(d):'غير محدد';
export async function dueReminders(ctx){if(ctx.me.role!=='manager')return [];const result=await ctx.api('clean-reminders',{term:ctx.secondTermRecords?true:false});return Array.isArray(result.items)?result.items:[];}
const line=(parent,label,input)=>{const l=el('label','extra-label',label);if(!input.hasAttribute('aria-label'))input.setAttribute('aria-label',label);l.append(input);parent.append(l);return input};
const input=(type,value='')=>{const i=el('input');i.type=type;i.value=value;return i};
function dateField(parent,label,value,{allowWeekend=false,min=null,max=null}={}){const p=schoolDatePicker({label,value,min,max,allowWeekend});p.root.classList.add('extra-label');parent.append(p.root);return p.input}
const select=(opts,value)=>{const s=el('select');for(const [k,l] of opts){const o=el('option','',l);o.value=k;s.append(o)}if(value!==undefined)s.value=value;return s};
async function encode(file){if(!file)return null;if(!['image/png','image/jpeg','application/pdf'].includes(file.type)||file.size>5*1024*1024)throw Error('اختر صورة أو ملف PDF بحجم لا يتجاوز ٥ ميغابايت');const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(file)});return {name:file.name,type:file.type,data}}
function attachmentPicker(parent){const box=el('input');box.type='file';box.accept='image/png,image/jpeg,application/pdf';box.setAttribute('aria-label','إضافة مرفق أو صورة');return line(parent,'إضافة مرفق أو صورة',box)}
async function favorites(root,ctx){title(root,'المفضلة');const {data}=await prefs(ctx);const grid=el('div','grid');root.append(grid);if(!data.favorites.length)grid.append(el('p','muted','لا توجد سجلات مفضلة. أضف سجلًا من خياراته.'));for(const r of data.favorites){const item=el('article','card extra-fav'),t=data.shortcuts?.[key(r)];item.append(tile(routeTitle(data,r),()=>ctx.navigate(r.name,r.params)),button('إزالة',async()=>{await toggleFavorite(ctx,r);ctx.navigate('favorites')},'btn'));if(ctx.me.role==='manager'&&t){const menu=folderMenu(ctx,r,{parent:'favorites',title:t.title,origin:t.origin});if(menu)item.append(menu)}grid.append(item)}}
async function reminders(root,ctx,route){
 title(root,'تذكيرات السجلات','تظهر التذكيرات في مهامي اليومية تلقائيًا عند موعدها.');
 if(ctx.me.role!=='manager'){root.append(el('p','muted','تذكيرات الإدارة متاحة للمدير.'));return}
 const {data}=await prefs(ctx),dueItems=await dueReminders(ctx).catch(()=>[]);if(ctx.signal?.aborted)return;if(dueItems.length){const todayBox=el('section','panel home-reminders');todayBox.setAttribute('aria-label','تذكيرات اليوم');todayBox.append(el('h2','','مهامي اليومية'));const actions=el('div','row');for(const item of dueItems){const dates=(item.originalOccurrences||[]).map(x=>hijri(x.date)+' (الفصل '+x.semester+'، '+x.academicYear+')');const label=[item.name+' — '+hijri(item.day),item.nativeDue?'تذكير اليوم أيضًا':'',dates.length?'مؤجل من: '+dates.join('، '):'',item.requiresReview?'راجع الأصل قبل التنفيذ':''].filter(Boolean).join(' · ');const card=el('div','due-reminder-card');card.append(button(label,()=>ctx.navigate(item.route.name,item.route.params),'btn due-reminder'));if(ctx.schoolCalendar)for(const x of (item.originalOccurrences||[]).filter((x,i,a)=>x.event&&a.findIndex(y=>y.event===x.event)===i))card.append(button('أصل الترحيل '+hijri(x.date),()=>ctx.navigateCalendarOrigin(x),'btn'));actions.append(card);}todayBox.append(actions);root.append(todayBox);}
 const panel=el('section','panel extra-form'),selectedRoute=safeRoute({name:route.params?.targetView||'absence-new',params:(()=>{try{return JSON.parse(route.params?.targetParams||'{}')}catch{return {}}})()}),existing=data.reminders.find(r=>r.id===route.params?.editReminder)||((route.params?.targetView&&selectedRoute)?data.reminders.find(r=>key(r.target)===key(selectedRoute)):null),targetRoute=existing?.target||selectedRoute||{name:'absence-new',params:{}},targetTitle=routeTitle(data,targetRoute,existing?.title||displayName(route.params?.targetTitle)),hasSpecific=targetRoute&&Object.keys(targetRoute.params||{}).length>0,periodTwo=targetRoute?.name==='meetings'&&targetRoute.params?.meetingPeriod==='2';
 const choices=Object.keys(labels).filter(k=>k!=='home'&&k!=='meeting').map(k=>[k,routeTitle(data,{name:k})]);if(hasSpecific)choices.unshift(['@selected',targetTitle]);
 const s=line(panel,'السجل',select(choices,hasSpecific?'@selected':targetRoute?.name||'absence-new')),f=line(panel,'التكرار',select(Object.entries(timingLabels),existing?.frequency||(targetRoute?.name==='meetings'&&targetRoute.params?.meetingPeriod==='2'?'date':targetRoute?.name==='weekly'?'weekly':'daily'))),start=dateField(panel,'التاريخ',existing?.frequency==='term-start'?schoolDateDefault(today(),ctx.term):existing?.start||schoolDateDefault(today(),ctx.term,periodTwo?{min:ctx.term?.from,max:ctx.term?.to}:{})),w=line(panel,'اليوم الأسبوعي',select([[0,'الأحد'],[1,'الاثنين'],[2,'الثلاثاء'],[3,'الأربعاء'],[4,'الخميس']].map(([v,l])=>[String(v),l]),String(existing?.weekday??0))),day=line(panel,'اليوم من الشهر الهجري',input('number',String(existing?.day??1))),termHelp=el('p','muted','يظهر في بداية كل فصل من المواعيد المعتمدة في الإعدادات فقط. لا يفعّل أي فصل ولا ينشئ محضرًا تلقائيًا.');
 panel.append(termHelp);if(periodTwo){s.value='@selected';s.disabled=true;f.value='date';f.disabled=true;}day.min='1';day.max='30';const visibility=()=>{w.parentElement.hidden=f.value!=='weekly';day.parentElement.hidden=f.value!=='monthly';start.parentElement.hidden=f.value==='term-start';termHelp.hidden=f.value!=='term-start'};f.addEventListener('change',visibility);visibility();
 panel.append(button(existing?'حفظ تعديل التذكير':'حفظ التذكير',async()=>{
  if(f.value!=='term-start'&&!schoolDay(start.value)||f.value==='monthly'&&(!Number.isInteger(+day.value)||+day.value<1||+day.value>30)||f.value==='weekly'&&(!w.value||!Number.isInteger(+w.value)||+w.value<0||+w.value>4))throw Error('حدد التاريخ واليوم الصحيح');
  const target=s.value==='@selected'?targetRoute:safeRoute({name:s.value,params:{}}),item={id:existing?.id||crypto.randomUUID(),target,frequency:f.value,start:f.value==='term-start'?(existing?.frequency==='term-start'?existing.start:'1970-01-01'):start.value,weekday:+w.value,day:+day.value,...(s.value==='@selected'&&displayName(targetTitle)?{title:targetTitle}:{})};
  if(!target)throw Error('اختر سجلًا صالحًا');if(target.name==='meetings'&&target.params.meetingPeriod==='2'&&(item.frequency!=='date'||!ctx.term||item.start<ctx.term.from||item.start>ctx.term.to||new Date(item.start+'T12:00:00Z').getUTCDay()>4))throw Error('اختر تاريخ دوام محددًا داخل الفصل الدراسي للفترة الثانية.');await mutate(ctx,d=>({...d,reminders:[...d.reminders.filter(x=>x.id!==item.id),item]}));ctx.notice('تم حفظ التذكير');ctx.navigate('reminders')
 },'btn primary'));root.append(panel);
 const groups=[['daily','التذكيرات اليومية'],['weekly','التذكيرات الأسبوعية'],['monthly','التذكيرات الشهرية الهجرية'],['term-start','تذكيرات بداية كل فصل دراسي'],['date','تذكيرات بتاريخ محدد']];
 const sections=el('div','extra-reminder-groups');root.append(sections);
 if(!data.reminders.length)sections.append(el('p','muted','لا توجد تذكيرات.'));
 const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
 for(const [frequency,heading] of groups){
  const section=el('section','panel extra-reminder-group'),headingId='reminder-group-'+frequency;section.dataset.reminderFrequency=frequency;section.setAttribute('aria-labelledby',headingId);const h=el('h2','',heading);h.id=headingId;section.append(h);
  const list=el('div','grid');section.append(list);sections.append(section);const rows=data.reminders.filter(r=>r.frequency===frequency);if(!rows.length)list.append(el('p','muted','لا توجد تذكيرات ضمن هذا النوع.'));
  for(const r of rows){const c=el('article','card');c.dataset.reminderId=r.id;c.append(el('strong','',routeTitle(data,r.target,r.title)),el('p','muted',[timingLabels[r.frequency],r.frequency==='weekly'?days[r.weekday]:r.frequency==='monthly'?ar(r.day):'',r.frequency==='term-start'?'':hijri(r.start)].filter(Boolean).join(' · ')),button('تعديل التذكير',()=>ctx.navigate('reminders',{editReminder:r.id})),button('حذف التذكير',async()=>{if(!confirm('حذف هذا التذكير؟'))return;await mutate(ctx,d=>({...d,reminders:d.reminders.filter(x=>x.id!==r.id)}));ctx.navigate('reminders')}));list.append(c)}
 }
}
function renderNoticeCard(root,ctx,row,date,before){
 const c=el('article','card extra-notice'),h=el('h2','',row.title),status=ctx.me.role==='manager'?(row.published?(date>row.through?'انتهى العرض':date<row.from?'مجدول للنشر':'منشور'):'مسودة / موقوف'):'';
 c.append(h,el('p','muted',[hijri(row.from)+' — '+hijri(row.through),status].filter(Boolean).join(' · ')),el('p','extra-notice-body',row.body));
 const actions=el('div','row');for(const f of row.attachments||[])actions.append(button(f.name,()=>ctx.pdf('school-notices/files/'+encodeURIComponent(row.id)+'/'+encodeURIComponent(f.id),f.name)));
 if(ctx.me.role==='manager')actions.append(button('تعديل',()=>ctx.navigate('notices',{edit:row.id,...(before?{before}:{})})),button(row.published?'إيقاف النشر':'نشر',async()=>{await ctx.api('school-notices',{method:'POST',body:{id:row.id,revision:row.revision,title:row.title,body:row.body,from:row.from,through:row.through,audienceTeacher:row.audienceTeacher,audienceParent:row.audienceParent,published:!row.published}});ctx.notice(row.published?'أوقف عرض الإعلان':'تم نشر الإعلان');ctx.navigate('notices')}));
 c.append(actions);root.append(c)
}
async function notices(root,ctx,route){
 title(root,'إعلانات المدرسة');const data=await ctx.api('school-notices'+(route.params?.before?'?before='+encodeURIComponent(route.params.before):''));
 const edit=data.items?.find(x=>x.id===route.params?.edit);
 if(ctx.me.role==='manager'&&route.params?.edit&&!edit){root.append(el('p','muted','الإعلان المطلوب غير موجود في الصفحة الحالية. افتح أرشيف الإعلانات.'),button('الإعلانات',()=>ctx.navigate('notices')));return}
 if(ctx.me.role==='manager'&&(route.params?.new==='1'||edit)){
  const form=el('section','panel extra-form'),subject=line(form,'عنوان الإعلان',input('text',edit?.title||''));subject.maxLength=160;const content=line(form,'نص الإعلان',el('textarea'));content.value=edit?.body||'';content.maxLength=6000;
  const from=dateField(form,'عرض الإعلان من',edit?.from||today(),{allowWeekend:true}),through=dateField(form,'عرض الإعلان إلى',edit?.through||today(),{allowWeekend:true}),teacher=line(form,'المعلمون',input('checkbox')),parent=line(form,'أولياء الأمور',input('checkbox'));
  teacher.checked=edit?.audienceTeacher??true;parent.checked=edit?.audienceParent??false;const file=attachmentPicker(form);
  if(edit?.attachments?.length){const detail=el('p','muted','المرفق السابق محفوظ ما لم تختر مرفقًا بديلًا.');form.append(detail)}
  let pending=false;
  const save=async published=>{
   if(pending)return;
   if(!subject.value.trim()||!content.value.trim()||!legitimateDate(from.value)||!legitimateDate(through.value)||through.value<from.value||!teacher.checked&&!parent.checked)throw Error('أكمل عنوان الإعلان والنص والتاريخ والمستلمين');
   pending=true;for(const b of form.querySelectorAll('button'))b.disabled=true;
   try{const attach=await encode(file.files[0]),body={title:subject.value,body:content.value,from:from.value,through:through.value,audienceTeacher:teacher.checked,audienceParent:parent.checked,published,...(edit?{id:edit.id,revision:edit.revision}:{}),...(attach?{attachments:[attach]}:{})};await ctx.api('school-notices',{method:'POST',body});ctx.setDirty?.(false);ctx.notice(published?'تم نشر الإعلان':'تم حفظ المسودة');ctx.navigate('notices')}finally{pending=false;for(const b of form.querySelectorAll('button'))b.disabled=false}
  };
  for(const e of form.querySelectorAll('input,textarea,select'))e.addEventListener('change',()=>ctx.setDirty?.(true));content.addEventListener('input',()=>ctx.setDirty?.(true));
  form.append(button('حفظ ونشر الإعلان',()=>save(true),'btn primary'),button('حفظ مسودة',()=>save(false)));root.append(form);return
 }
 if(ctx.me.role==='manager')root.append(button('إعلان جديد',()=>ctx.navigate('notices',{new:'1'}),'btn primary'));
 if(!data.items?.length)root.append(el('p','muted','لا توجد إعلانات.'));
 for(const row of data.items||[])renderNoticeCard(root,ctx,row,data.date,route.params?.before);
 if(data.next)root.append(button('الإعلانات الأقدم',()=>ctx.navigate('notices',{before:data.next})));
}
// Decorative, local-only marks; routes and portfolio authority are unchanged.
const portfolioTones=['jade','blue','gold','plum','rose','teal','olive'];
// Hand-drawn local vector illustrations: no identities, network images or resources.
function portfolioVector(kind,cls){const svg=portfolioIllustrations[kind];if(!svg)return null;return portfolioSvg(svg,cls)}
function portfolioSvg(source,cls){const node=new DOMParser().parseFromString(source,'image/svg+xml').documentElement;node.setAttribute('class',cls);node.setAttribute('aria-hidden','true');node.setAttribute('focusable','false');return document.importNode(node,true)}
function portfolioIcon(kind,cls){return portfolioSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(portfolioIcons[kind]||portfolioIcons.book)+'</svg>',cls)}
function portfolioHero(root,heading,subtitle,kind){
 const hero=el('section','portfolio-hero'),copy=el('div','portfolio-hero-copy'),mark=el('div','portfolio-emblem');mark.setAttribute('aria-hidden','true');mark.append(portfolioVector(kind==='director'?'director':'teacher','portfolio-hero-art'));hero.dataset.kind=kind;copy.append(el('span','portfolio-kicker','منظومتي المدرسية • ملف الإنجاز'),el('h1','',heading),el('p','',subtitle));hero.append(copy,mark);root.append(hero);
}
function portfolioIdentity(root,role,school,term,year){
 const meta=el('div','portfolio-identity');const value=(label,text)=>{if(!text)return;const item=el('span','portfolio-identity-field');item.append(el('small','',label),el('strong','',String(text)));meta.append(item)};
 value('الصفة المهنية',role);value('المدرسة',school);value('العام الدراسي',ar(term?.academicYear||year)+(term?.academicYear?' هـ':''));if(term?.semester)value('الفصل الدراسي',Number(term.semester)===2?'الثاني':'الأول');root.append(meta);
}
function preparePortfolioIdle(ctx,path){const timer=setTimeout(()=>{if(ctx.signal?.aborted||document.hidden||document.querySelector('dialog[open]'))return;ctx.api(path,{headers:{'X-Hani-Pdf-Prepare':'1'}}).catch(()=>{});},350);ctx.signal?.addEventListener('abort',()=>clearTimeout(timer),{once:true});}
async function supervisorPortfolio(root,ctx,route){
 const from=(ctx.secondTermRecords&&ctx.reviewedTerms?.find(t=>Number(t.semester)===1&&String(t.academicYear)===String(ctx.term?.academicYear))?.from)||ctx.term?.from||today(),year=String(from.slice(0,4))+'-'+(Number(from.slice(0,4))+1),scope=ctx.secondTermRecords&&ctx.term?{academicYear:String(ctx.term.academicYear),semester:String(ctx.term.semester)}:{},data=await ctx.api('supervisor-portfolio?'+new URLSearchParams({year,...scope}));
 if(ctx.signal?.aborted)return;
 portfolioHero(root,'ملفات الإنجاز','عرض الملفات المصرح بها فقط','supervisor');
 const owners=Array.isArray(data.owners)?data.owners.filter(o=>['teacher','director'].includes(o.kind)&&typeof o.id==='string'&&typeof o.name==='string'):[],selected=owners.find(o=>o.id===route.params?.owner&&o.kind===route.params?.kind)||owners.find(o=>o.kind==='director')||owners[0];
 if(!selected){root.append(el('p','muted','لا توجد ملفات إنجاز مصرح بعرضها.'));return;}portfolioIdentity(root,selected.kind==='director'?'مدير المدرسة':'معلم',data.schoolName,ctx.term,year);
 const key=o=>o.kind+':'+o.id,chooser=select(owners.map(o=>[key(o),(o.kind==='director'?'مدير المدرسة — ':'المعلم — ')+o.name]),key(selected));chooser.setAttribute('aria-label','اختر ملف الإنجاز');const selector=el('label','portfolio-selector');selector.append(el('span','','الملف المصرح بعرضه'),chooser);root.append(selector);
 chooser.addEventListener('change',()=>{const owner=owners.find(o=>key(o)===chooser.value);if(owner)ctx.navigate('portfolio',{owner:owner.id,kind:owner.kind})});
 const pdfPath='supervisor-portfolio/pdf?'+new URLSearchParams({year,...scope,owner:selected.id,kind:selected.kind});preparePortfolioIdle(ctx,pdfPath);
 const actions=el('section','portfolio-actions');actions.setAttribute('aria-label','ملف الإنجاز');const hint=el('small','','ملف واحد بجميع البنود والشواهد'),b=button('',async()=>{hint.textContent='جارٍ تجهيز الملف الكامل…';try{await ctx.pdf(pdfPath,selected.kind==='director'?'ملف إنجاز - مدير المدرسة':'ملف إنجاز - المعلم '+selected.name)}finally{hint.textContent='ملف واحد بجميع البنود والشواهد'}},'card portfolio-command');b.dataset.portfolioAction='pdf';b.setAttribute('aria-label','عرض ملف الإنجاز الكامل');const icon=el('span','portfolio-command-icon');icon.append(portfolioVector('pdf','portfolio-command-art'));icon.setAttribute('aria-hidden','true');b.append(icon,el('strong','','عرض ملف الإنجاز الكامل'),hint);actions.append(b);root.append(actions);
}
async function portfolio(root,ctx,route){
 if(ctx.me.role==='supervisor')return supervisorPortfolio(root,ctx,route);
 const from=(ctx.secondTermRecords&&ctx.reviewedTerms?.find(t=>Number(t.semester)===1&&String(t.academicYear)===String(ctx.term?.academicYear))?.from)||ctx.term?.from||today(),year=String(from.slice(0,4))+'-'+(Number(from.slice(0,4))+1),manager=ctx.me.role==='manager',ownDirector=manager&&(!route.params?.teacher||route.params.teacher===ctx.me.id),endpoint=ownDirector?'director-portfolio':'teacher-portfolio';
 const periodData=ctx.authority?null:await ctx.api('academic-terms',{term:false}),second=periodData?.secondTermPortfolio===true&&ctx.term?periodData.terms.find(t=>String(t.academicYear)===String(ctx.term.academicYear)&&Number(t.semester)===2&&t.from&&t.to&&t.revision):null;
 const chosen=!ctx.secondTermRecords&&second&&String(route.params?.portfolioSemester)==='2'?second:ctx.term,scopeParams=second?{academicYear:String(chosen.academicYear),semester:String(chosen.semester)}:{},scopeRoute=!ctx.secondTermRecords&&second&&chosen===second?{portfolioSemester:'2'}:{},q=new URLSearchParams({year,...scopeParams,...(!ownDirector&&route.params?.teacher?{teacher:route.params.teacher}:{})}),data=await ctx.api(endpoint+'?'+q);
 if(ctx.signal?.aborted)return;
 if(!data.teacher){title(root,'ملف الإنجاز');root.append(el('p','muted',ownDirector?'تعذر تحديد ملف المدير.':'لا يوجد معلم مسجل.'));return}
 const teacher=(data.teachers||[]).find(t=>t.id===data.teacher),ownerName=ownDirector?(data.director||data.name||data.owner?.name||ctx.profile?.director||ctx.me.displayName||'مدير المدرسة'):(teacher?.name||data.name||'المعلم'),canAdd=ctx.me.role==='teacher'||ownDirector,adding=canAdd&&(route.params?.mode==='add'||!!route.params?.category),baseParams={...(ownDirector?{}:{teacher:data.teacher}),...scopeRoute};
 portfolioHero(root,'ملف الإنجاز — '+ownerName,adding?'أقسام الإنجاز والبنود والشواهد':'وثّق إنجازاتك وراجع الشواهد في ملف واحد',ownDirector?'director':manager?'teacher-read':'teacher');portfolioIdentity(root,ownDirector?'مدير المدرسة':'معلم',data.schoolName,chosen,year);
 if(second&&!adding&&!ctx.secondTermRecords){const termSelect=select([['1','الفصل الدراسي الأول'],['2','الفصل الدراسي الثاني']],String(chosen.semester));termSelect.setAttribute('aria-label','فصل ملف الإنجاز');const termLabel=el('label','portfolio-selector');termLabel.append(el('span','','فصل ملف الإنجاز'),termSelect);root.append(termLabel,el('p','muted',chosen===second?'أنت في ملف إنجاز الفصل الثاني فقط. بقية سجلات المدرسة في الفصل الأول.':'حدد الفصل الثاني لمراجعة وإضافة الشواهد الخاصة به.'));termSelect.addEventListener('change',()=>ctx.navigate('portfolio',{...(ownDirector?{}:{teacher:data.teacher}),...(termSelect.value==='2'?{portfolioSemester:'2'}:{})}));}
 if(manager){const s=select([[ctx.me.id,'ملف إنجازي — مدير المدرسة'],...(data.teachers||[]).filter(t=>t.id!==ctx.me.id).map(t=>[t.id,t.name])],ownDirector?ctx.me.id:data.teacher);s.setAttribute('aria-label','اختر ملف الإنجاز');const selector=el('label','portfolio-selector');selector.append(el('span','','عرض ملف الإنجاز'),s);root.append(selector);s.addEventListener('change',()=>ctx.navigate('portfolio',{...(s.value===ctx.me.id?{}:{teacher:s.value}),...scopeRoute}))}
 const evidenceRows=d=>[...new Map([...(d.sharedRows||[]).map(r=>({...r,annual:true})),...(d.rows||[])].map(r=>[r.id,r])).values()];
 let all=evidenceRows(data),available=data.availableRows||[],activeEditor=null,refreshing=false,choicePending=false;const selectionEnabled=data.selectionEnabled===true;
 const catalog=data.catalog,summary=el('div','portfolio-summary'),list=el('section','portfolio-ledger');summary.setAttribute('role','status');
 list.setAttribute('aria-label','بنود إضافة الشواهد');root.append(summary);
 const pdfQuery=new URLSearchParams({year,...scopeParams,...(!ownDirector?{teacher:data.teacher}:{})});
 const command=(icon,label,hint,action,fn)=>{const b=button('',fn,'card portfolio-command');b.dataset.portfolioAction=action;b.setAttribute('aria-label',label);const mark=el('span','portfolio-command-icon');mark.append(portfolioVector(action==='pdf'?'pdf':'add','portfolio-command-art'));mark.setAttribute('aria-hidden','true');b.append(mark,el('strong','',label),el('small','',hint));return b;};
 if(!adding){preparePortfolioIdle(ctx,endpoint+'/pdf?'+pdfQuery);const actions=el('section','portfolio-actions');actions.setAttribute('aria-label','ملف الإنجاز');let view;view=command('PDF','عرض ملف الإنجاز الكامل','ملف واحد بجميع البنود والشواهد','pdf',async()=>{const label=view.querySelector('small');label.textContent='جارٍ تجهيز الملف الكامل…';try{await ctx.pdf(endpoint+'/pdf?'+pdfQuery,ownDirector?'ملف إنجاز - مدير المدرسة':'ملف إنجاز - المعلم '+ownerName)}finally{label.textContent='ملف واحد بجميع البنود والشواهد'}});actions.append(view);if(canAdd)actions.append(command('＋','إضافة شاهد','اختر البند ثم أرفق شاهدك','add',()=>ctx.navigate('portfolio',{...baseParams,mode:'add'})));root.append(actions);}
 else{root.append(button('الرجوع لملف الإنجاز',()=>ctx.navigate('portfolio',baseParams),'btn portfolio-back'),list);}
 if(!adding&&canAdd)addAnnualPortfolioAction(root.querySelector('.portfolio-actions'),ctx);
 const getRows=(cat,sub)=>all.filter(r=>r.category===cat&&(sub===undefined||r.subcategory===sub));
 const entryTitle=r=>r.title?.trim()||'شاهد مرفق';
 const cards=[];
 async function reloadSelection(){const fresh=await ctx.api(endpoint+'?'+pdfQuery);if(ctx.signal?.aborted||fresh.teacher!==data.teacher)return;all=evidenceRows(fresh);available=fresh.availableRows||[];paint();}
 async function changeChoice(r,action,pages=null){
  if(choicePending||activeEditor||ctx.signal?.aborted)return;choicePending=true;ctx.setBusy?.(true);
  try{const saved=await ctx.api(endpoint+'/choices?'+new URLSearchParams(scopeParams),{method:'POST',body:{expectedOwner:ctx.me.id,key:r.selectionKey,action,...(pages?{pages}:{})}});if(saved.key!==r.selectionKey)throw Error('تعذر مطابقة اختيار الشاهد');await reloadSelection();ctx.notice(action==='exclude'?'استُبعد الشاهد من ملف الإنجاز؛ الأصل محفوظ.':'تم تحديث اختيار الشاهد.');}
  catch(e){if(!ctx.signal?.aborted)ctx.notice(e.message||'تعذر تعديل الشاهد','error');}finally{choicePending=false;ctx.setBusy?.(false);}
 }
 function pickPages(r){if(choicePending||activeEditor)return;const d=el('dialog','extra-organizer-dialog portfolio-upload'),form=el('div','portfolio-upload-fields'),field=line(form,'أرقام الصفحات (من صفحة إلى ثلاث، مفصولة بفاصلة)',input('text')),status=el('p','muted');field.dir='ltr';field.placeholder='1, 2, 3';if(r.selectedPages)field.value=r.selectedPages.join(', ');d.setAttribute('aria-label','اختيار صفحات الشاهد');const actions=el('div','portfolio-upload-actions');actions.append(button('اعتماد الصفحات',()=>{const raw=field.value.trim().replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)),pages=raw.split(/[,،\s]+/).map(Number);if(!raw||pages.length>3||pages.some((x,i)=>!Number.isInteger(x)||x<1||pages.indexOf(x)!==i||r.pageCount&&x>r.pageCount)){status.textContent='حدد من صفحة واحدة إلى ثلاث صفحات مختلفة وصالحة.';return;}d.close();void changeChoice(r,'include',pages)},'btn primary'),button('إلغاء',()=>d.close()));d.append(el('h2','','اختيار صفحات الشاهد'),el('p','muted',r.pageCount?'عدد صفحات الأصل: '+ar(r.pageCount):'يمكن معاينة الأصل قبل تحديد صفحاته.'),form,status,actions);d.addEventListener('close',()=>d.remove(),{once:true});root.append(d);d.showModal();}
 function renderEvidence(box,rows,alternatives){
  if(!rows.length&&!alternatives.length){box.replaceChildren(el('small','portfolio-empty','لا توجد شواهد بعد'));return;}
  const rowFor=(r,selected)=>{const row=el('div','portfolio-evidence-row'),caption=el('span','portfolio-evidence-title');const mark=el('span','portfolio-file-mark');mark.append(portfolioIcon(r.mime==='application/pdf'?'file':'image','portfolio-file-icon'));mark.setAttribute('aria-hidden','true');caption.append(el('span','',entryTitle(r)));if(r.annual)caption.append(el('small','muted','شاهد سنوي محفوظ'));if(r.automatic||r.derived)caption.append(el('small','muted','شاهد مرتبط بسجل معتمد'));if(selectionEnabled){caption.append(el('small','muted',selected?'الصفحات المختارة: '+ar(r.selectedPages.join('، ')):({'excluded':'مستبعد — الأصل محفوظ','duplicate':'نسخة مطابقة','needs-page-review':'يحتاج تحديد الصفحات','available':'متاح للاستبدال'})[r.selectionStatus]||'متاح'));}const actions=el('div','portfolio-evidence-actions');actions.append(button('عرض الملف',()=>ctx.pdf(endpoint+'/files/'+encodeURIComponent(r.id)+'?'+pdfQuery,entryTitle(r)),'btn portfolio-view'));if(selectionEnabled&&canAdd&&r.sourceRecord)actions.append(button('عرض السجل الأصلي',()=>ctx.task(r.sourceRecord),'btn portfolio-view'));if(selectionEnabled&&canAdd&&r.selectionKey){if(selected){actions.append(button('استبعاد',()=>changeChoice(r,'exclude'),'btn portfolio-view'));}else{actions.append(button('اختيار الشاهد',()=>changeChoice(r,'include'),'btn portfolio-view'));if(r.selectionStatus!=='excluded')actions.append(button('استبعاد',()=>changeChoice(r,'exclude'),'btn portfolio-view'));}if(r.mime==='application/pdf')actions.append(button('اختيار الصفحات',()=>pickPages(r),'btn portfolio-view'));}row.append(mark,caption,actions);row.dataset.evidenceId=r.id;return row;};
  box.replaceChildren(...rows.map(r=>rowFor(r,true)));if(alternatives.length){const d=el('details','portfolio-alternatives');d.append(el('summary','','شواهد أخرى متاحة — '+ar(alternatives.length)),...alternatives.map(r=>rowFor(r,false)));box.append(d);}
 }
 function paint(){
  const total=catalog.reduce((n,g)=>n+g.length-1,0),withEvidence=new Set(all.map(r=>r.category+':'+r.subcategory)).size;
  const progress=el('div','portfolio-summary-progress'),fill=el('span');progress.setAttribute('aria-hidden','true');fill.style.width=(total?Math.round(100*withEvidence/total):0)+'%';progress.append(fill);
  const metric=(num,label)=>{const m=el('span','portfolio-metric');m.append(el('strong','',num),el('small','',label));return m;};
  summary.replaceChildren(metric(ar(withEvidence)+' من '+ar(total),'بندًا لها شواهد'),metric(ar(all.length),'شاهدًا محفوظًا'),metric(ar(catalog.length),'أقسام'),progress);
  for(const c of cards){const groupRows=getRows(c.cat),covered=new Set(groupRows.map(r=>r.subcategory)).size;c.count.textContent=ar(covered)+' من '+ar(c.items.length);c.count.title=ar(groupRows.length)+' شاهدًا محفوظًا';c.progress.style.width=(c.items.length?100*covered/c.items.length:0)+'%';for(const item of c.items){const rows=getRows(c.cat,item.sub);const alternatives=selectionEnabled&&canAdd?available.filter(r=>r.category===c.cat&&r.subcategory===item.sub):[];renderEvidence(item.box,rows,alternatives);if(item.add){const manual=rows.filter(r=>!r.automatic&&!r.derived);item.add.disabled=selectionEnabled?(manual.length>=3||manual.reduce((n,r)=>n+r.selectedPages.length,0)>=3):manual.length>=5;item.add.textContent=item.add.disabled?'اكتمل الحد':'＋ إضافة شاهد';item.add.title=item.add.disabled?(selectionEnabled?'استبعد شاهدًا يدويًا لإضافة بديل':'الحد خمسة شواهد لهذا البند'):'';}}}
 }
 function openEditor(cat,sub,label){
  if(activeEditor)return;
  const d=el('dialog','extra-organizer-dialog portfolio-upload'),status=el('p','muted');status.setAttribute('role','status');
  d.setAttribute('aria-label','إضافة شاهد — '+label);
  const form=el('div','portfolio-upload-fields'),name=line(form,'عنوان الشاهد',input('text')),file=attachmentPicker(form),localPreview=el('div','portfolio-attachment-preview');name.maxLength=160;localPreview.hidden=true;form.append(localPreview);
  let uploadId=null,priorKey=null,pending=false,previewUrl=null,scannedFile=null;activeEditor=d;
  const changed=()=>{ctx.setDirty?.(true);uploadId=null;priorKey=null};name.addEventListener('input',changed);function showAttachment(f){changed();if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null}localPreview.replaceChildren();localPreview.hidden=!f;if(!f)return;const valid=['image/png','image/jpeg','application/pdf'].includes(f.type)&&f.size>0&&f.size<=5*1024*1024;if(!valid){localPreview.append(el('p','portfolio-empty','اختر صورة PNG أو JPEG أو ملف PDF حتى ٥ ميغابايت.'));return}if(f.type.startsWith('image/')){previewUrl=URL.createObjectURL(f);const img=el('img');img.src=previewUrl;img.alt='معاينة الصورة المحددة';localPreview.append(img)}else{const badge=el('span','portfolio-file-mark');badge.append(portfolioIcon('file','portfolio-file-icon'));badge.setAttribute('aria-hidden','true');localPreview.append(badge)}const meta=el('div','portfolio-attachment-meta');meta.append(el('strong','',f.name),el('small','',ar(Math.ceil(f.size/1024))+' كيلوبايت • '+(f.type==='application/pdf'?'ملف PDF':'صورة')));localPreview.append(meta);}
  file.addEventListener('change',()=>{scannedFile=null;showAttachment(file.files[0]);});
  const scanDispose=mountDocumentScan(form,{maxPages:3,signal:ctx.signal,onDirty:()=>{if(scannedFile||file.files.length){scannedFile=null;file.value='';showAttachment(null);}changed();},onReady:f=>{if(!pending&&!ctx.signal?.aborted){scannedFile=f;file.value='';if(!name.value.trim())name.value='مستند ممسوح';showAttachment(f);}}});
  const cancel=button('إلغاء' ,()=>{if(!pending)d.close()});
  const save=button('رفع الشاهد',async()=>{
   if(pending)return;status.textContent='';let f;pending=true;save.disabled=cancel.disabled=name.disabled=file.disabled=true;ctx.setBusy?.(true);
   try{if(!name.value.trim())throw Error('اكتب عنوان الشاهد');f=await encode(scannedFile||file.files[0]);if(!f)throw Error('اختر المرفق');
    if(ctx.signal?.aborted)return;const exact=JSON.stringify([year,cat,sub,name.value.trim(),f.name,f.type,f.data]);if(priorKey!==exact){priorKey=exact;uploadId=crypto.randomUUID()}
    const saved=await ctx.api(endpoint+(second?'?'+new URLSearchParams(scopeParams):''),{method:'POST',body:{id:uploadId,expectedAccount:ctx.me.id,year,category:cat,subcategory:sub,title:name.value.trim(),file:f}});
    if(ctx.signal?.aborted)return;if(saved.id!==uploadId||saved.teacher!==data.teacher||saved.category!==cat||saved.subcategory!==sub||second&&(String(saved.academicScope?.academicYear)!==String(chosen.academicYear)||Number(saved.academicScope?.semester)!==Number(chosen.semester)))throw Error('تعذر التحقق من حفظ الشاهد');
    if(selectionEnabled)await reloadSelection();else{all=[...all.filter(r=>r.id!==saved.id),saved];paint();}ctx.setDirty?.(false);d.close();ctx.notice('تم حفظ الشاهد');
   }catch(e){if(!ctx.signal?.aborted)status.textContent=e.message||'تعذر حفظ الشاهد'}finally{pending=false;save.disabled=cancel.disabled=name.disabled=file.disabled=false;ctx.setBusy?.(false)}
  },'btn primary');
  const editorHead=el('header','portfolio-upload-head'),editorCopy=el('div','portfolio-upload-copy'),actions=el('div','portfolio-upload-actions');editorCopy.append(el('span','portfolio-kicker','البند '+ar(cat)+'.'+ar(sub)),el('h2','','إضافة شاهد'),el('p','portfolio-upload-item',label));editorHead.append(editorCopy,portfolioVector('add','portfolio-upload-art'));actions.append(save,cancel);d.append(editorHead,el('p','muted portfolio-upload-limit',selectionEnabled?'الحد ثلاث صفحات وثلاثة شواهد لكل بند في الفصل، و٥ ميغابايت لكل ملف. يمكن تحديد صفحات من ملف أكبر.':'الحد خمسة شواهد لهذا البند، و٥ ميغابايت لكل ملف.'),form,status,actions);
  d.addEventListener('cancel',e=>{if(pending)e.preventDefault()});d.addEventListener('close',()=>{scanDispose();scannedFile=null;if(previewUrl)URL.revokeObjectURL(previewUrl);d.remove();if(activeEditor===d){activeEditor=null;ctx.setDirty?.(false)}},{once:true});root.append(d);d.showModal();
 }
 if(adding)for(const [i,group] of catalog.entries()){
  const cat=i+1,entry=el('details','portfolio-category'),head=el('summary','portfolio-category-head'),count=el('span','portfolio-count'),items=el('div','portfolio-items');entry.dataset.category=String(cat);entry.open=String(route.params?.category||'')===String(cat);
  entry.dataset.tone=portfolioTones[i%portfolioTones.length];const emblem=el('span','portfolio-category-mark'),info=el('span','portfolio-category-info'),track=el('span','portfolio-category-track'),progress=el('span');emblem.setAttribute('aria-hidden','true');emblem.append(portfolioSvg(portfolioScene(i,ownDirector),'portfolio-category-art'),el('small','portfolio-category-number',ar(cat)));track.setAttribute('aria-hidden','true');track.append(progress);info.append(el('strong','',group[0]),track);head.append(emblem,info,count);entry.append(head,items);
  const card={cat,count,progress,items:[]};cards.push(card);
  for(const [j,label] of group.slice(1).entries()){
   const sub=j+1,item=el('section','portfolio-item'),caption=el('div','portfolio-item-head'),box=el('div','portfolio-evidence');item.dataset.subcategory=String(sub);const itemNumber=el('span','portfolio-item-number');itemNumber.append(portfolioIcon(portfolioCategoryIcon(group[0],i),'portfolio-item-icon'),el('small','',ar(cat)+'.'+ar(sub)));itemNumber.setAttribute('aria-hidden','true');const itemLabel=el('strong','',label);caption.append(itemNumber,itemLabel);let add=null;
   if(canAdd){add=button('＋ إضافة شاهد',()=>openEditor(cat,sub,label),'btn portfolio-add');add.setAttribute('aria-label','إضافة شاهد — '+label);caption.append(add)}
   item.append(caption,box);items.append(item);card.items.push({sub,box,add});
  }
  list.append(entry);
 }
 paint();
 // Refresh this one canonical ledger without removing headings, switching views or interrupting an upload.
 const refresh=async()=>{if(refreshing||choicePending||activeEditor||ctx.signal?.aborted||document.hidden)return;refreshing=true;try{const fresh=await ctx.api(endpoint+'?'+new URLSearchParams({year,...scopeParams,...(!ownDirector?{teacher:data.teacher}:{})}));if(ctx.signal?.aborted||activeEditor||choicePending||fresh.teacher!==data.teacher)return;const rows=evidenceRows(fresh),nextAvailable=fresh.availableRows||[];if(JSON.stringify([rows,nextAvailable])!==JSON.stringify([all,available])){all=rows;available=nextAvailable;paint()}}catch{}finally{refreshing=false}};
 const listener=()=>void refresh();document.addEventListener('hani-clean-sync',listener);ctx.signal?.addEventListener('abort',()=>{document.removeEventListener('hani-clean-sync',listener);if(activeEditor?.open)activeEditor.close()},{once:true});
}
async function administrationRequests(root,ctx){
 if(ctx.me.role!=='manager'||!ctx.administrationRequestsEnabled||!ctx.term)throw Object.assign(Error('ملفات طلبات الإدارة متاحة للمدير في الفصل المعتمد فقط.'),{status:403});
 const header=el('section','admin-requests-hero'),copy=el('div');copy.append(el('small','',`منظومتي المدرسية · الفصل ${Number(ctx.term.semester)===2?'الثاني':'الأول'} · ${ar(ctx.term.academicYear)} هـ`),el('h1','','ملفات طلبات الإدارة'),el('p','','أرفق القوالب المكتملة من جهازك واحتفظ بالأصل للرجوع إليه.'));header.append(copy);root.append(header);const status=el('p','muted'),grid=el('section','admin-request-grid'),input=el('input');input.type='file';input.accept='.pdf,.xlsx,.xls,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';input.hidden=true;let busy=false,thumbUrls=[],thumbQueue=Promise.resolve();const thumbs=new Map();const clear=()=>{for(const u of thumbUrls)URL.revokeObjectURL(u);thumbUrls=[];thumbs.clear();};ctx.signal?.addEventListener('abort',clear,{once:true});const getThumb=r=>{if(thumbs.has(r.sha256))return thumbs.get(r.sha256);const pending=thumbQueue.then(async()=>{if(ctx.signal?.aborted)return null;const blob=await ctx.api('administration-requests/'+encodeURIComponent(r.id)+'/thumbnail',{response:'blob'});if(ctx.signal?.aborted)return null;const u=URL.createObjectURL(blob);thumbUrls.push(u);return u;});thumbQueue=pending.catch(()=>null);thumbs.set(r.sha256,pending);pending.catch(()=>thumbs.delete(r.sha256));return pending;};
 const add=button('＋ إضافة ملف',()=>input.click(),'btn primary admin-request-add');root.append(add,input,status,grid);
 const fetchFile=async r=>ctx.api('administration-requests/'+encodeURIComponent(r.id)+'/file',{response:'blob'});
 const download=async r=>{try{const f=await fetchFile(r);if(ctx.signal?.aborted)return;const u=URL.createObjectURL(f),a=el('a');a.href=u;a.download=r.originalName;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}catch(err){ctx.notice(err.message||'تعذر فتح الملف','error');}};
 async function refresh(){const data=await ctx.api('administration-requests');if(ctx.signal?.aborted)return;grid.replaceChildren();if(!data.files.length){grid.append(el('p','muted','لم تضف ملفات بعد.'));return;}for(const r of data.files){const card=el('article','admin-request-card'),preview=el('button','admin-request-preview');preview.type='button';preview.setAttribute('aria-label','فتح '+r.name);const kind=r.mime==='application/pdf'?'PDF':'Excel',mark=el('span','admin-request-mark',kind);preview.append(mark);preview.onclick=()=>r.mime==='application/pdf'?ctx.pdf('administration-requests/'+encodeURIComponent(r.id)+'/pdf',r.name):download(r);if(r.mime==='application/pdf')getThumb(r).then(u=>{if(!u||ctx.signal?.aborted||!preview.isConnected)return;const img=el('img');img.src=u;img.alt='مصغرة الصفحة الأولى من الملف';preview.replaceChildren(img);}).catch(()=>{});const info=el('div','admin-request-info');info.append(el('strong','',r.name),el('small','muted',kind+' · '+ar(Math.ceil(r.size/1024))+' كيلوبايت'));const rename=button('إعادة تسمية',async()=>{const name=prompt('اسم الملف في المنظومة',r.name);if(name===null||!name.trim()||name.trim()===r.name)return;try{await ctx.api('administration-requests/'+encodeURIComponent(r.id)+'/rename',{method:'POST',body:{expectedAccount:ctx.me.id,revision:r.revision,name:name.trim()}});await refresh();ctx.notice('تم تعديل اسم الملف');}catch(err){ctx.notice(err.message||'تعذرت إعادة التسمية','error');}},'btn');card.append(preview,info,rename);grid.append(card);}}
 input.addEventListener('change',async()=>{if(busy||!input.files[0])return;const file=input.files[0];input.value='';if(!/\.(pdf|xlsx|xls)$/i.test(file.name)||file.size>10*1024*1024||!file.size){status.textContent='اختر ملف PDF أو Excel لا يتجاوز ١٠ ميغابايت.';return;}busy=true;add.disabled=true;ctx.setBusy?.(true);status.textContent='جارٍ حفظ الملف…';try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});if(ctx.signal?.aborted)return;const result=await ctx.api('administration-requests',{method:'POST',body:{id:crypto.randomUUID(),expectedAccount:ctx.me.id,file:{name:file.name,type:file.type,data}}});if(ctx.signal?.aborted)return;await refresh();status.textContent=result.duplicate?'هذا الملف محفوظ سابقًا في هذا الفصل. لم تُنشأ نسخة أخرى.':'تم حفظ الملف الأصلي.';}catch(err){status.textContent=err.message||'تعذر حفظ الملف.';}finally{busy=false;add.disabled=false;ctx.setBusy?.(false);}});
 await refresh();return clear;
}
async function others(root,ctx){title(root,'ملفات أخرى');const g=el('div','grid');root.append(g);const defaults=['guides','hodoor','notices','portfolio','reminders','documents-archive',...(ctx.me.role==='manager'?['student-certificates','teacher-certificates']:[]),...(ctx.schoolCalendar&&ctx.me.role==='manager'?['school-calendar']:[]),...(ctx.examControlEnabled&&ctx.me.role==='manager'?['exam-control']:[]),...(ctx.resultsAnalysisEnabled&&ctx.me.role==='manager'?['results-analysis']:[]),...(ctx.teacherAssessmentEnabled&&ctx.me.role==='manager'?['teacher-assessment']:[]),...(ctx.administrationRequestsEnabled&&ctx.me.role==='manager'?['administration-requests']:[])].map(name=>({name,title:labels[name],subtitle:''}));let items=defaults;try{items=await organizeCards(ctx,'other-files',defaults)}catch(e){ctx.notice('تعذر تحميل ترتيب الأقسام؛ تُعرض أماكنها الأصلية.','warning')}if(ctx.signal?.aborted)return;for(const r of items){const wrap=el('div','extra-tile-shell');wrap.append(tile(r.title,()=>ctx.navigate(r.name,r.params||{}),r.subtitle),folderMenu(ctx,{name:r.name,params:r.params||{}},{parent:'other-files',title:r.originalTitle||r.title,origin:r.origin}));managerAssignmentBadge(wrap,ctx,{name:r.name,params:r.params||{}});g.append(wrap)}}
export async function mount(root,ctx,route){root.replaceChildren();if(root.__cleanExtraError)root.removeEventListener('clean-error',root.__cleanExtraError);root.__cleanExtraError=e=>ctx.notice(e.detail||'تعذر الإجراء','error');root.addEventListener('clean-error',root.__cleanExtraError);if(route.name==='favorites')return favorites(root,ctx);if(route.name==='reminders')return reminders(root,ctx,route);if(route.name==='notices')return notices(root,ctx,route);if(route.name==='portfolio')return portfolio(root,ctx,route);if(route.name==='other-files')return others(root,ctx);if(route.name==='results-analysis')return mountResultsAnalysis(root,ctx,route);if(route.name==='exam-control')return mountExamControl(root,ctx,route);if(route.name==='administration-requests')return administrationRequests(root,ctx);throw Error('القسم غير متاح')}

