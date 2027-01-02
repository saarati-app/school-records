// Review build. Two exact synthetic workbooks only. No network hooks or page injection.
if(top!==window)return;
const {origin,official,intake,fixtures,fixtureHashes}=config;
const home=origin+intake, onSchool=location.origin===origin&&location.pathname===intake;
if(!onSchool&&location.origin!==official)return;
const store=(globalThis.browser||globalThis.chrome)?.storage?.local;
const key='hodoorOrion03', wait=ms=>new Promise(r=>setTimeout(r,ms));
const assert=v=>{if(!v)throw Error('review')};
const registry=new Map([['TEST-A',1],['TEST-B',2]]);
const decoder=globalThis.HodoorIPadPrototype;
const dateNow=()=>Date.now();
const fixtureRange=config.fixtureRange;
const fresh=s=>s&&s.start<=dateNow()&&dateNow()-s.start<900000;
async function get(){return (await store.get(key))[key]}
async function put(s){await store.set({[key]:s});assert((await get())?.nonce===s.nonce)}
function panel(){
 const host=document.createElement('aside');
 host.id='hani-orion-review';
 host.style.cssText='position:fixed;bottom:12px;right:12px;max-width:min(410px,92vw);z-index:2147483646';
 const root=host.attachShadow({mode:'closed'});
 const box=document.createElement('div');box.dir='rtl';
 box.style.cssText='font:16px/1.6 system-ui;background:white;color:#164a40;border:1px solid #699a89;box-shadow:0 4px 22px #17342a33;border-radius:16px;padding:14px';
 const title=document.createElement('strong');title.textContent='تحديث حضوري · اختبار ٠٫٣';
 const out=document.createElement('div');out.setAttribute('role','status');
 const menu=document.createElement('div');
 function button(label,fn){
  const b=document.createElement('button');b.textContent=label;b.type='button';
  b.style.cssText='background:#116752;color:white;font:inherit;padding:9px;border:0;border-radius:9px;margin:4px;min-height:44px';
  b.onclick=async e=>{if(!e.isTrusted||b.disabled)return;b.disabled=true;try{await fn()}catch{error()}finally{b.disabled=false}};
  menu.append(b)
 }
 box.append(title,out,menu);root.append(box);document.body.append(host);
 return {button,say:t=>{out.textContent=t;host.setAttribute('aria-label',t)},reset:()=>menu.replaceChildren()};
}
let ui;
function error(){ui?.say('توقف الاختبار. تحقق من الملفين الوهميين والفترة وصلاحية الجلسة. لم يتأكد الاستلام.')}
async function fingerprint(bytes){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('')
}
async function pair(files,range){
 assert(files.length===2);
 const sorted=[];
 for(const file of files){
  assert(file.size>0&&file.size<=5242880);
  const bytes=new Uint8Array(await file.arrayBuffer());
  const index=fixtureHashes.indexOf(await fingerprint(bytes));
  assert(index>=0&&!sorted[index]);sorted[index]=bytes
 }
 // XLSX headers, dates, permissions and identity binding are checked by decoder.
 return {attendance:sorted[0],permissions:sorted[1],from:range.from,to:range.to}
}
const examples=()=>fixtures.map((b,i)=>new File([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],i?'Leaves.xlsx':'Unknown.xlsx'));
async function demo(files){
 const ack=await decoder.syntheticDelivery(await pair(files,fixtureRange),registry,async en=>{
  const slot='test_'+en.receipt;
  const duplicate=!!(await store.get(slot))[slot];
  await store.set({[slot]:true});assert((await store.get(slot))[slot]);
  return {id:en.digest,duplicate,pendingReview:false}
 });
 ui.say('إيصال محلي تجريبي فقط · '+(ack.duplicate?'سبق الاستلام':'ملفان، دفعة واحدة')+' · '+ack.receipt.slice(0,12));
}
function selectFiles(use){
 // Detached input so the host DOM never receives the FileList.
 const input=document.createElement('input');input.type='file';input.multiple=true;input.accept='.xlsx';
 input.onchange=()=>use([...input.files]).catch(error);input.click()
}
async function scan(handle,since){
 const files=[];let count=0;
 for await(const item of handle.values()){
  assert(++count<=40);
  if(item.kind!=='file'||!/[.]xlsx$/i.test(item.name))continue;
  const file=await item.getFile();
  if(file.lastModified>=since&&file.lastModified<=dateNow())files.push(file);
  assert(files.length<=2)
 }
 return files
}
function folder(value){
 // Only the dedicated review origin can store this read-only user grant.
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open('hodoor-test-folder',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('grant');
  r.onerror=()=>reject(r.error);
  r.onsuccess=()=>{
   const db=r.result,tx=db.transaction('grant',value?'readwrite':'readonly'),os=tx.objectStore('grant');
   const op=value?os.put(value,'dir'):os.get('dir');
   tx.oncomplete=()=>{db.close();resolve(op.result)};tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function intakePage(){
 const launch=location.hash==='#orion-test';
 if(launch)history.replaceState(null,'',intake);
 if(location.href!==home)return;
 for(let n=0;n<80&&!document.querySelector('#hodoorReceipt[data-ready=yes][data-mode=approved-coded]');n++)await wait(200);
 assert(document.querySelector('#hodoorReceipt[data-ready=yes][data-mode=approved-coded]'));
 ui=panel();
 const sample=await decoder.syntheticEnvelope(await pair(examples(),fixtureRange),registry);
 const check=()=>codedPreflight(origin,sample.registry,[1,2],true);
 const cp=await check();assert(cp?.ready);
 const s=await get();
 if(fresh(s)&&s.phase==='read'){
  let submitting=false;
  const submit=async files=>{
   if(submitting)return;
   submitting=true;
   try{
   assert(fresh(s)&&(await get())?.nonce===s.nonce);
   const input=await pair(files,s.range);
   assert((await check())?.ready);
   const ack=await decoder.syntheticDelivery(input,registry,en=>receiveCoded(origin,en));
   await store.remove(key);ui.reset();
   ui.say((ack.state==='review'?'تحتاج مراجعة':ack.duplicate?'سبق الاستلام':'استلمت واجهة الاختبار التقريرين')+' · '+ack.receipt.slice(0,12))
   }finally{submitting=false}
  };
  ui.say('بانتظار ملفّي التجربة فقط. لا تختَر ملفات المدرسة.');
  try{
   const dir=await folder();
   if(dir&&await dir.queryPermission({mode:'read'})==='granted'){
    for(let i=0;i<20;i++){
     const files=await scan(dir,s.since);
     if(files.length===2){await submit(files);return}
     await wait(800)
    }
   }
  }catch{ui.say('تعذر التحقق من المجلد. اختر الملفين الوهميين معًا.')}
  ui.button('اختيار الملفين',()=>selectFiles(submit));return
 }
 const start=async()=>{
  assert(!fresh(await get()));
  const nonce=crypto.randomUUID(),start=dateNow();
  const range=period(cp,new Date(start));
  await put({nonce,start,phase:'export',cp,range,resume:{}});
  location.assign(official+'/dashboard#hodoor-'+nonce)
 };
 ui.say('اختبار معزول فقط. يلزم حساب وهمي ومجلد فارغ مخصص للتجربة.');
 if(typeof showDirectoryPicker==='function')ui.button('ربط مجلد الاختبار',async()=>{
  const dir=await showDirectoryPicker({mode:'read',id:'hodoor-test'});
  assert(!(await scan(dir,0)).length);await folder(dir);ui.say('تم ربط مجلد الاختبار للقراءة.')
 });
 if(launch)await start();else ui.button('بدء تجربة التصدير',start)
}
async function runOfficial(){
 const marker='hodoor-review-tab';
 const token=location.hash.match(/^#hodoor-([a-f0-9-]{36})$/)?.[1];
 const s=await get();
 if(token&&s?.nonce===token&&fresh(s)){
  sessionStorage.setItem(marker,token);history.replaceState(history.state,'',location.pathname+location.search)
 }
 const active=()=>fresh(s)&&s.phase==='export'&&sessionStorage.getItem(marker)===s.nonce;
 const supported=()=>[...Object.values(ROUTES),'/dashboard'].includes(location.pathname);
 if(!active()){
  if(!supported()){
   for(let i=0;i<900&&!supported();i++)await wait(1000);
   if(!supported())return
  }
  ui=panel();ui.say('ملفان وهميان فقط. لا تُرفع بيانات للمنظومة.');
  ui.button('تجربة الملفين',()=>demo(examples()));
  ui.button('اختيار ملفّي التجربة',()=>selectFiles(demo));
  if(typeof showDirectoryPicker==='function')ui.button('اختبار مجلد مخصص',async()=>{
   const dir=await showDirectoryPicker({mode:'read',id:'hodoor-test'});
   await demo(await scan(dir,0))
  });
  return
 }
 while(active()&&!supported())await wait(500);
 assert(active());ui=panel();
 ui.say('تصدير تجريبي · '+s.range.from+' — '+s.range.to);
 const save=async(type,data)=>{s.resume[type]=data;await put(s)};
 const domStage=async input=>{
  const {action,path,from,to,request}=input;
  assert(active()&&(await get())?.nonce===s.nonce);
  if(action==='navigate'){
   if(location.pathname!==path){
    location.assign(official+path);
    return new Promise(()=>{})
   }
   return {ok:true,state:'already'}
  }
  for(let i=0;i<50;i++){
   assert(active()&&location.pathname===path);
   const result=path===ROUTES.queue?queueAction(action,request):reportAction(path,from,to,action);
   if(result)return {ok:true,result};
   await wait(200)
  }
  throw Error('missing control')
 };
 const data=await collect({clock:dateNow,wait,domStage,save,resume:s.resume,deferPair:true},s.cp);
 assert(data.from===s.range.from&&data.to===s.range.to);
 s.since=data.clicks.attendance.clickedAt;s.phase='read';delete s.resume;
 await put(s);sessionStorage.removeItem(marker);await wait(1600);location.assign(home)
}
(onSchool?intakePage():runOfficial()).catch(()=>{
 if(!ui&&(onSchool||location.pathname==='/dashboard'))ui=panel();
 error()
});
