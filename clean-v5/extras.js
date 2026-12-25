// Clean, same-document ancillary views. No inherited UI or external frames.
const labels={home:'الرئيسية',records:'سجلاتي المدرسية','records-daily':'السجلات اليومية','records-weekly':'السجلات الأسبوعية','records-monthly':'السجلات الشهرية','records-annual':'السجلات السنوية','records-general':'السجلات العامة','student-review':'متابعات الطلاب وإفاداتهم','absence-folder':'الغياب والانتظار','absence-days':'الغياب حسب اليوم','absence-event':'مساءلة الغياب','waiting-day':'انتظار اليوم',messages:'المراسلات',reminders:'التذكيرات',absence:'مساءلات المعلمين','absence-new':'تسجيل غياب معلم','absence-teacher':'ملف غياب المعلم','absence-day':'غياب حسب اليوم',waiting:'حصص الانتظار',cumulative:'السجل التراكمي',meetings:'الاجتماعات',meeting:'الاجتماع',letters:'خطاباتي','blank-letter':'خطاب فارغ','assignment-letter':'خطاب تكليف',weekly:'متابعة الأعمال التحريرية',guides:'الأدلة',timetable:'الجدول المدرسي','student-attendance':'حضور وغياب الطلاب','class-followup':'متابعة الطلاب',hodoor:'تعطل حضوري',portfolio:'ملف الإنجاز',notices:'إعلانات المدرسة',tasks:'المهام','documents-archive':'السجلات المحفوظة','other-files':'ملفات أخرى'};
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
 guides:'other-files',hodoor:'other-files',notices:'other-files',portfolio:'other-files',reminders:'other-files'
});
const containers=['home','records','records-daily','records-weekly','records-monthly','records-annual','records-general','absence-folder','other-files','favorites'];
const folderNames=new Set(Object.keys(defaultParents));
const routeParams={absence:['teacher','date'],'absence-new':['teacher','from','to'],'absence-teacher':['teacher'],'absence-event':['teacher','key'],'absence-day':['date'],'waiting-day':['date'],meeting:['id','template'],weekly:['id','date'],letters:['id'],portfolio:['teacher','category'],notices:['edit','before'],'class-followup':['teacher','class','date','period'],hodoor:['id'],tasks:['id'],'documents-archive':['id']};
const safeRoute=r=>{
 if(!r||typeof r.name!=='string'||!Object.hasOwn(labels,r.name)||r.name==='home')return null;
 const allowed=routeParams[r.name]||[],params=Object.fromEntries(Object.entries(r.params||{}).filter(([k,v])=>allowed.includes(k)&&typeof v==='string'&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v)));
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
const norm=x=>{
 const favorites=Array.isArray(x?.favorites)?x.favorites.map(safeRoute).filter(Boolean).slice(0,80):[];
 const reminders=Array.isArray(x?.reminders)?x.reminders.flatMap(r=>{const t=safeRoute(r?.target);if(!t||typeof r.id!=='string'||r.id.length>80||!['daily','weekly','monthly','date'].includes(r.frequency)||!legitimateDate(r.start))return[];if(r.frequency==='weekly'&&(!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6))return[];if(r.frequency==='monthly'&&(!Number.isInteger(r.day)||r.day<1||r.day>30))return[];return [{id:r.id,target:t,frequency:r.frequency,start:r.start,weekday:r.weekday,day:r.day}]}).slice(0,100):[];
 return {favorites:[...new Map(favorites.map(f=>[key(f),f])).values()],reminders,organizer:cleanOrganizer(x?.organizer)};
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
const routeTitle=(data,r)=>data.organizer[r.name]?.label||labels[r.name]||r.name;
export async function toggleFavorite(ctx,route){
 const r=safeRoute(route);if(!r){ctx.notice('هذا القسم لا يُضاف للمفضلة.','error');return false}
 if(ctx.me.role!=='manager')r.params={};
 let added=false;await mutate(ctx,p=>{const old=p.favorites.some(x=>key(x)===key(r));added=!old;p.favorites=old?p.favorites.filter(x=>key(x)!==key(r)):[...p.favorites,r];if(old&&p.organizer[r.name]?.parent==='favorites'&&!Object.keys(r.params).length)delete p.organizer[r.name].parent;return p});
 ctx.notice(added?'أضيف إلى المفضلة':'أزيل من المفضلة');return added;
}
export async function loadOrganizer(ctx){return (await prefs(ctx)).data.organizer}
export async function organizeCards(ctx,parent,items){
 if(ctx.me.role!=='manager')return items;
 const {data}=await prefs(ctx),organizer=data.organizer,seen=new Set(),out=[];
 for(const item of items){if(seen.has(item.name))continue;seen.add(item.name);const placement=organizer[item.name]?.parent;if(!placement||placement===parent)out.push({...item,title:organizer[item.name]?.label||item.title});}
 for(const [name,value] of Object.entries(organizer))if(value.parent===parent&&!seen.has(name)){out.push({name,title:value.label||labels[name],subtitle:'قسم من أقسام المنظومة'});seen.add(name)}
 return out.map((x,i)=>({...x,order:i+(organizer[x.name]?.rank||0)})).sort((a,b)=>a.order-b.order).map(({order,...rest})=>rest);
}
const dialog=(heading,ctx)=>{const d=el('dialog','extra-organizer-dialog');d.append(el('h2','',heading));document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});ctx.signal?.addEventListener('abort',()=>{if(d.open)d.close()},{once:true});return d};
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
export function folderMenu(ctx,route,{parent}={}){
 if(!safeRoute(route))return null;
 const details=el('details','extra-folder-menu'),summary=el('summary','','⋮'),menu=el('div','extra-folder-options');summary.setAttribute('aria-label','خيارات '+(labels[route.name]||'القسم'));details.append(summary,menu);
 const add=(label,fn)=>menu.append(button(label,async()=>{details.open=false;try{await fn()}catch(e){ctx.notice(e.message,'error')}}));
 add('المفضلة',()=>toggleFavorite(ctx,route));
 if(ctx.me.role==='manager'){
  add('توقيت / تذكير',()=>ctx.navigate('reminders',{targetView:route.name,...(route.params&&Object.keys(route.params).length?{targetParams:JSON.stringify(safeRoute(route).params)}:{})}));
  if(folderNames.has(route.name)&&Object.keys(route.params||{}).length===0){
   add('إعادة التسمية',()=>preferenceDialog(ctx,route,parent,'rename'));add('نقل القسم',()=>preferenceDialog(ctx,route,parent,'move'));
   for(const [label,delta] of [['تقديم البطاقة',-10],['تأخير البطاقة',10]])add(label,async()=>{await mutate(ctx,p=>{const e={...p.organizer[route.name]};e.rank=Math.min(1000,Math.max(-1000,(e.rank||0)+delta));p.organizer[route.name]=e;return p});ctx.navigate(parent||route.name,{});});
   add('استعادة المكان والاسم الأصليين',async()=>{await mutate(ctx,p=>{delete p.organizer[route.name];return p});ctx.notice('تمت استعادة العرض الأصلي');ctx.navigate(parent||route.name,{});});
  }
 }
 return details;
}
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const hparts=d=>Object.fromEntries(new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura-nu-latn',{timeZone:'Asia/Riyadh',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date(d+'T12:00:00Z')).map(p=>[p.type,p.value]));const ar=s=>String(s).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);const hijri=d=>{if(!legitimateDate(d))return 'غير محدد';const p=hparts(d);return '\u2066'+ar([p.day,p.month,p.year].join('/'))+'\u2069 هـ'};
export async function dueReminders(ctx){if(ctx.me.role!=='manager')return [];const result=await ctx.api('clean-reminders',{term:false});return Array.isArray(result.items)?result.items:[];}
const line=(parent,label,input)=>{const l=el('label','extra-label',label);if(!input.hasAttribute('aria-label'))input.setAttribute('aria-label',label);l.append(input);parent.append(l);return input};
const input=(type,value='')=>{const i=el('input');i.type=type;i.value=value;return i};
function dateField(parent,label,value){
 const wrapper=el('div','extra-label'),caption=el('strong','',label),h=el('input'),g=input('date',value);h.type='text';h.inputMode='numeric';h.placeholder='يوم/شهر/سنة هجري';h.setAttribute('aria-label',label+' هجري');
 const fmt=new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura-nu-latn',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
 const parts=date=>Object.fromEntries(fmt.formatToParts(new Date(date+'T12:00:00Z')).map(p=>[p.type,p.value]));
 const show=()=>{if(!g.value)return;const p=parts(g.value);h.value=p.day+'/'+p.month+'/'+String(p.year).replace(/[^0-9]/g,'');h.setCustomValidity('')};
 const digits=s=>s.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
 h.addEventListener('change',()=>{const m=digits(h.value).match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);if(!m){h.setCustomValidity('أدخل التاريخ الهجري رقمياً');g.value='';return}const [,d,mo,y]=m,start=Date.UTC(Math.floor(Number(y)*0.970224+621.57),0,1);let found='';
  for(let t=start-366*86400000;t<start+5*366*86400000;t+=86400000){const iso=new Date(t).toISOString().slice(0,10),p=parts(iso);if(Number(p.year)===+y&&Number(p.month)===+mo&&Number(p.day)===+d){found=iso;break}}
  if(!found){h.setCustomValidity('تاريخ هجري غير صالح');g.value='';return}g.value=found;show()
 });g.addEventListener('change',show);show();wrapper.append(caption,h,el('small','muted','الميلادي'),g);parent.append(wrapper);return g
}
const select=(opts,value)=>{const s=el('select');for(const [k,l] of opts){const o=el('option','',l);o.value=k;s.append(o)}if(value!==undefined)s.value=value;return s};
async function encode(file){if(!file)return null;if(!['image/png','image/jpeg','application/pdf'].includes(file.type)||file.size>5*1024*1024)throw Error('اختر صورة أو ملف PDF بحجم لا يتجاوز ٥ ميغابايت');const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(file)});return {name:file.name,type:file.type,data}}
function attachmentPicker(parent){const box=el('input');box.type='file';box.accept='image/png,image/jpeg,application/pdf';box.setAttribute('aria-label','إضافة مرفق أو صورة');return line(parent,'إضافة مرفق أو صورة',box)}
async function favorites(root,ctx){title(root,'المفضلة');const {data}=await prefs(ctx);const grid=el('div','grid');root.append(grid);if(!data.favorites.length)grid.append(el('p','muted','لا توجد سجلات مفضلة. أضف سجلًا من خياراته.'));for(const r of data.favorites){const item=el('article','card extra-fav');item.append(tile(routeTitle(data,r),()=>ctx.navigate(r.name,r.params)),button('إزالة',async()=>{await toggleFavorite(ctx,r);ctx.navigate('favorites')},'btn'));grid.append(item)}}
async function reminders(root,ctx,route){
 title(root,'تذكيرات السجلات','تظهر التذكيرات في أعمال اليوم تلقائيًا عند موعدها.');
 if(ctx.me.role!=='manager'){root.append(el('p','muted','تذكيرات الإدارة متاحة للمدير.'));return}
 const {data}=await prefs(ctx),dueItems=await dueReminders(ctx).catch(()=>[]);if(ctx.signal?.aborted)return;if(dueItems.length){const todayBox=el('section','panel home-reminders');todayBox.setAttribute('aria-label','تذكيرات اليوم');todayBox.append(el('h2','','أعمالي اليوم'));const actions=el('div','row');for(const item of dueItems)actions.append(button(item.name+' — '+hijri(item.day),()=>ctx.navigate(item.route.name,item.route.params),'btn due-reminder'));todayBox.append(actions);root.append(todayBox);}const panel=el('section','panel extra-form'),selectedRoute=safeRoute({name:route.params?.targetView||'absence-new',params:(()=>{try{return JSON.parse(route.params?.targetParams||'{}')}catch{return {}}})()}),s=line(panel,'السجل',select(Object.keys(labels).filter(k=>k!=='home').map(k=>[k,routeTitle(data,{name:k})]),selectedRoute?.name||'absence-new')),f=line(panel,'التكرار',select([['daily','يومي'],['weekly','أسبوعي'],['monthly','شهري هجري'],['date','تاريخ محدد']],selectedRoute?.name==='weekly'?'weekly':'daily')),start=dateField(panel,'التاريخ',today()),w=line(panel,'اليوم الأسبوعي',select([[0,'الأحد'],[1,'الاثنين'],[2,'الثلاثاء'],[3,'الأربعاء'],[4,'الخميس'],[5,'الجمعة'],[6,'السبت']].map(([v,l])=>[String(v),l]),'0')),day=line(panel,'اليوم من الشهر الهجري',input('number','1'));
 day.min='1';day.max='30';const visibility=()=>{w.parentElement.hidden=f.value!=='weekly';day.parentElement.hidden=f.value!=='monthly'};f.addEventListener('change',visibility);visibility();
 panel.append(button('حفظ التذكير',async()=>{if(!legitimateDate(start.value)||f.value==='monthly'&&(!Number.isInteger(+day.value)||+day.value<1||+day.value>30))throw Error('حدد التاريخ واليوم الصحيح');
  const target=safeRoute({name:s.value,params:s.value===selectedRoute?.name?selectedRoute.params:{}}),item={id:crypto.randomUUID(),target,frequency:f.value,start:start.value,weekday:+w.value,day:+day.value};
  if(!target)throw Error('اختر سجلًا صالحًا');await mutate(ctx,d=>({...d,reminders:[...d.reminders.filter(x=>x.id!==item.id),item]}));ctx.notice('تم حفظ التذكير');ctx.navigate('reminders')
 },'btn primary'));root.append(panel);
 const list=el('section','grid');root.append(list);if(!data.reminders.length)list.append(el('p','muted','لا توجد تذكيرات.'));
 for(const r of data.reminders){const c=el('article','card');c.append(el('strong','',routeTitle(data,r.target)),el('p','muted',hijri(r.start)+' · '+({daily:'يومي',weekly:'أسبوعي',monthly:'شهري هجري',date:'تاريخ محدد'}[r.frequency])),button('حذف التذكير',async()=>{if(!confirm('حذف هذا التذكير؟'))return;await mutate(ctx,d=>({...d,reminders:d.reminders.filter(x=>x.id!==r.id)}));ctx.navigate('reminders')}));list.append(c)}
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
  const from=dateField(form,'من',edit?.from||today()),through=dateField(form,'إلى',edit?.through||today()),teacher=line(form,'المعلمون',input('checkbox')),parent=line(form,'أولياء الأمور',input('checkbox'));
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
async function portfolio(root,ctx,route){
 title(root,'ملف الإنجاز');const from=ctx.term?.from||today(),year=String(from.slice(0,4))+'-'+(Number(from.slice(0,4))+1),q=new URLSearchParams({year,...(route.params?.teacher?{teacher:route.params.teacher}:{})}),data=await ctx.api('teacher-portfolio?'+q);
 if(!data.teacher){root.append(el('p','muted','لا يوجد معلم مسجل.'));return}
 if(ctx.me.role==='manager'){const s=select(data.teachers.map(t=>[t.id,t.name]),data.teacher);s.setAttribute('aria-label','اختر المعلم');root.append(s);s.addEventListener('change',()=>ctx.navigate('portfolio',{teacher:s.value}))}
 const all=[...(data.rows||[]),...(data.sharedRows||[]).map(r=>({...r,annual:true}))],cat=Number(route.params?.category)||0;
 if(!cat){const grid=el('div','grid');for(const [i,group] of data.catalog.entries())grid.append(tile(group[0],()=>ctx.navigate('portfolio',{teacher:data.teacher,category:String(i+1)}),ar(all.filter(r=>r.category===i+1).length)+' شواهد'));root.append(grid);return}
 const group=data.catalog[cat-1];if(!group)throw Error('القسم غير موجود');
 root.append(el('h2','',group[0]));const evidence=el('div','grid');root.append(evidence);
 for(const r of all.filter(x=>x.category===cat)){const c=el('article','card');c.append(el('strong','',r.title||r.name),el('p','muted',(r.annual?'شاهد سنوي محفوظ · ':'')+r.name),button('عرض الملف',()=>ctx.pdf('teacher-portfolio/files/'+encodeURIComponent(r.id),r.name)));evidence.append(c)}
 if(!evidence.childElementCount)evidence.append(el('p','muted','لا توجد شواهد في هذا البند.'));
 if(ctx.me.role==='teacher'){
  const p=el('section','panel extra-form'),sub=line(p,'البند',select(group.slice(1).map((v,i)=>[String(i+1),v]))),name=line(p,'عنوان الشاهد',input('text')),file=attachmentPicker(p);name.maxLength=160;let uploadId=null,priorKey=null;
  for(const field of [sub,name,file])field.addEventListener('change',()=>{ctx.setDirty?.(true);uploadId=null;priorKey=null});
  p.append(button('رفع الشاهد',async()=>{const f=await encode(file.files[0]);if(!f)throw Error('اختر المرفق');const exact=JSON.stringify([year,cat,sub.value,name.value,f.name,f.type,f.data]);if(priorKey!==exact){priorKey=exact;uploadId=crypto.randomUUID()}await ctx.api('teacher-portfolio',{method:'POST',body:{id:uploadId,expectedAccount:ctx.me.id,year,category:cat,subcategory:+sub.value,title:name.value,file:f}});ctx.setDirty?.(false);ctx.notice('تم حفظ الشاهد');ctx.navigate('portfolio',{teacher:data.teacher,category:String(cat)})},'btn primary'));root.append(p)
 }
}
async function others(root,ctx){title(root,'ملفات أخرى');const g=el('div','grid');root.append(g);const defaults=['guides','hodoor','notices','portfolio','reminders','documents-archive'].map(name=>({name,title:labels[name],subtitle:''}));let items=defaults;try{items=await organizeCards(ctx,'other-files',defaults)}catch(e){ctx.notice('تعذر تحميل ترتيب الأقسام؛ تُعرض أماكنها الأصلية.','warning')}if(ctx.signal?.aborted)return;for(const r of items){const wrap=el('div','extra-tile-shell');wrap.append(tile(r.title,()=>ctx.navigate(r.name),r.subtitle),folderMenu(ctx,{name:r.name,params:{}},{parent:'other-files'}));g.append(wrap)}}
export async function mount(root,ctx,route){root.replaceChildren();if(root.__cleanExtraError)root.removeEventListener('clean-error',root.__cleanExtraError);root.__cleanExtraError=e=>ctx.notice(e.detail||'تعذر الإجراء','error');root.addEventListener('clean-error',root.__cleanExtraError);if(route.name==='favorites')return favorites(root,ctx);if(route.name==='reminders')return reminders(root,ctx,route);if(route.name==='notices')return notices(root,ctx,route);if(route.name==='portfolio')return portfolio(root,ctx,route);if(route.name==='other-files')return others(root,ctx);throw Error('القسم غير متاح')}
