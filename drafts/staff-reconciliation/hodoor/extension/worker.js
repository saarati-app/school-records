'use strict';
if(typeof importScripts==='function')importScripts('period.js');
const choosePeriod=typeof module==='undefined'?reportPeriod:require('./period.js');
const originURL='https://hather-ui.moe.gov.sa';
const paths=['/app-users-work-report','/Leaves-report'];
const queuePath='/exported-reports';
const reportNames=Object.freeze({'/app-users-work-report':'الحضور والانصراف لجميع الموظفين','/Leaves-report':'الاستئذانات'});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function allowed(url){
 try{const x=new URL(url);return x.origin===originURL&&[...paths,'/dashboard',queuePath].includes(x.pathname)}
 catch{return false}
}
function filenamePeriod(filename,from,to){
 if(typeof filename!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to))return false;
 const name=filename.split(/[\\/]/).at(-1),ranges=[...name.matchAll(/(?:^|[^\d])(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})(?!\d)/g)];
 return ranges.length===1&&ranges[0][1]===from&&ranges[0][2]===to;
}
function pair(item,path,start,from,to){
 try{
  const ref=new URL(item.referrer),u=new URL(item.url);
  return ref.origin===originURL&&ref.pathname===path&&u.origin===originURL&&
   (!item.finalUrl||new URL(item.finalUrl).origin===originURL)&&Date.parse(item.startTime)>=start&&
   item.state==='complete'&&item.exists===true&&item.danger==='safe'&&
   item.fileSize>0&&item.fileSize<=5242880&&/\.xlsx$/i.test(item.filename)&&(!from&&!to||filenamePeriod(item.filename,from,to));
 }catch{return false}
}
// Operate only on a unique, visible report action with an exact ISO date range.
// Never read report rows, cookies, tokens, private endpoints or login fields.
function reportAction(path,from,to,action){
 if(location.origin!=='https://hather-ui.moe.gov.sa'||location.pathname!==path)return false;
 const visible=x=>x.getClientRects().length&&!x.disabled&&x.getAttribute('aria-disabled')!=='true';
 const all=(q,root=document)=>[...root.querySelectorAll(q)].filter(visible);
 const material=all('mat-date-range-input input');
 const native=all('input[type=date]');
 const dates=material.length===2&&native.length===0?material:material.length===0&&native.length===2?native:[];
 if(dates.length!==2||dates.some(x=>x.readOnly))return false;
 // Material's observed English Gregorian date fields use M/D/YYYY.
 // Refuse unknown formats rather than guessing the day/month order.
 const materialDates=dates===material;
 const mdy=v=>{const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim());return m?m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):null};
 const display=v=>{const [y,m,d]=v.split('-');return Number(m)+'/'+Number(d)+'/'+y};
 if(materialDates&&dates.some(x=>!mdy(x.value)))return false;
 const same=()=>dates.every((el,i)=>(materialDates?mdy(el.value):el.value)===(i?to:from));
 if(action==='set'){
  // Enter only a verified ISO interval, never a guessed localized date.
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)return false;
  dates.forEach((el,i)=>{
   const value=i?to:from;
   el.focus();
   el.value=materialDates?display(value):value;
   for(const ev of ['input','change'])el.dispatchEvent(new Event(ev,{bubbles:true}));
   el.blur();
  });
  return same();
 }
 if(!same()||dates.some(x=>x.getAttribute('aria-invalid')==='true'))return false;
 const label=x=>{
  // Material includes decorative icon text (format_align_left etc.) in innerText.
  // Remove only visible-icon descendants from a detached copy.
  const copy=x.cloneNode(true);
  copy.querySelectorAll('mat-icon,[aria-hidden=true],.material-icons').forEach(n=>n.remove());
  return (copy.textContent||x.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim();
 };
 // Keep the officially selected scope; never select extra organisations or employees.
 for(const [selector,name] of [['mat-checkbox','كل الجهات'],['mat-checkbox','كل الموظفين'],['mat-radio-button','تفصيلي']]){const controls=all(selector).filter(x=>label(x)===name);if(controls.length>1||controls.length===1&&controls[0].querySelector('input')?.checked!==true)return false;}
 const views=all('button,[role=button]').filter(x=>label(x)==='عرض التقرير');
 if(views.length!==1)return false;
 if(action==='view'){views[0].click();return true}
 if(document.querySelector('[aria-busy=true],.loading,.spinner-border,mat-progress-spinner'))return false;
 if(action==='export-menu'){
  // Scope the unlabeled attendance export menu to the observed report action group.
  // Never click a navigation/header dropdown.
  let group=views[0].parentElement;
  for(let depth=0;group&&depth<3;depth++,group=group.parentElement){
   const menus=all('button[aria-haspopup="menu"],[role=button][aria-haspopup="menu"],button[aria-haspopup="true"],[role=button][aria-haspopup="true"]',group)
    .filter(x=>x!==views[0]&&(!label(x)||label(x)==='تصدير'));
   if(menus.length>1)return false;
   if(menus.length===1){
    if(menus[0].getAttribute('aria-expanded')==='true')return true;
    menus[0].click();return true;
   }
  }
  return false;
 }
 if(action==='export'){
  const items=all('[role=menuitem]').filter(x=>label(x)==='تصدير الكل Excel');
  if(items.length!==1)return false;
  items[0].click();return true;
 }
 return false;
}
// This is the public export queue, not the contents of either staff report.
// Only the 5 metadata cells and one user-visible download control are observed.
// Keep this function self-contained: executeScript serializes it into the tab.
function queueAction(action,request=null){
 if(location.origin!=='https://hather-ui.moe.gov.sa'||location.pathname!=='/exported-reports')return null;
 const visible=x=>x.getClientRects().length&&!x.disabled&&x.getAttribute('aria-disabled')!=='true';
 const norm=v=>String(v??'').replace(/\s+/g,' ').trim();
 const label=x=>{const copy=x.cloneNode(true);copy.querySelectorAll('mat-icon,[aria-hidden=true],.material-icons').forEach(n=>n.remove());return norm(copy.textContent||x.getAttribute('aria-label'));};
 if(document.querySelector('[aria-busy=true],.loading,.spinner-border,mat-progress-spinner'))return null;
 const head=['نوع التقرير','حالة التقرير','نوع ملف التصدير','تاريخ الطلب','تاريخ التعديل','تحميل'];
 const tables=[...document.querySelectorAll('table,mat-table,[role=table],[role=grid]')].filter(visible).filter(t=>{
  const hs=[...t.querySelectorAll('th,mat-header-cell,[role=columnheader]')].filter(visible).map(label);return hs.length===head.length&&hs.every((h,i)=>h===head[i]);
 });
 if(tables.length!==1)return null;
 const table=tables[0],rows=[];
 const minute=v=>{const m=/^(\d{1,2})\/(\d{1,2})\/(\d{2}) (\d{1,2}):(\d{2}) (AM|PM)$/.exec(v);if(!m)return null;const y=2000+Number(m[3]),mo=Number(m[1]),day=Number(m[2]),h=Number(m[4]),mm=Number(m[5]);if(mo<1||mo>12||day<1||day>31||h<1||h>12||mm>59)return null;const d=new Date(y,mo-1,day,h%12+(m[6]==='PM'?12:0),mm);return d.getFullYear()===y&&d.getMonth()===mo-1&&d.getDate()===day?d.getTime():null;};
 for(const tr of [...table.querySelectorAll('tr,mat-row,[role=row]')].filter(visible)){
  const cells=[...tr.querySelectorAll('td,mat-cell,[role=cell],[role=gridcell]')].filter(visible);
  if(!cells.length)continue;
  if(cells.length!==6)return null;
  const [kind,status,format,requested,modified]=cells.slice(0,5).map(label),time=minute(requested);
  if(!kind||!status||!format||time===null||!modified)return null;
  // Stable identity excludes mutable status and last-modified metadata.
  const key=JSON.stringify([kind,format,requested]);
  const links=[...cells[5].querySelectorAll('a')].filter(visible);
  rows.push({kind,status,format,requested,modified,time,key,links});
 }
 if(action==='snapshot')return {keys:rows.map(r=>r.key)};
 if(action==='refresh'){
  const refresh=[...document.querySelectorAll('button,[role=button]')].filter(visible).filter(x=>label(x)==='تحديث');
  if(refresh.length!==1)return null;
  refresh[0].click();return true;
 }
 if(!request||!['inspect','download'].includes(action)||!Array.isArray(request.baseline)||!Number.isFinite(request.started)||!Number.isFinite(request.now)||request.now<request.started)return null;
 const firstMinute=Math.floor(request.started/60000)*60000,lastMinute=Math.floor(request.now/60000)*60000;
 // A same-minute pre-existing key cannot distinguish a duplicate request.
 // One newly appearing matching key is required, including uniqueness among all rows.
 const relevant=rows.filter(r=>r.kind===request.kind&&r.format==='اكسل'&&r.time>=firstMinute&&r.time<=lastMinute);
 const fresh=relevant.filter(r=>!request.baseline.includes(r.key));
 const repeated=relevant.some(r=>rows.filter(x=>x.key===r.key).length>1);
 if(repeated||fresh.length>1)return {state:'ambiguous'};
 if(!fresh.length)return {state:'waiting'};
 const row=fresh[0];
 if(row.status==='قيد التصدير')return {state:'waiting',key:row.key};
 const changed=minute(row.modified);
 if(row.status!=='تم التصدير'||row.links.length!==1||changed===null||changed<row.time||changed>lastMinute)return {state:'unverified'};
 if(action==='inspect')return {state:'ready',key:row.key};
 if(row.key!==request.key)return {state:'unverified'};
 // The observed link is a user-visible a with no href. Never issue an API call,
 // inspect tokens, fetch a generated URL, or click it more than once.
 const link=row.links[0];
 if(link.hasAttribute('href'))return {state:'unverified'};
 link.click();return {state:'clicked',key:row.key};
}
async function tabScript(tab,path,func,args){
 const current=await chrome.tabs.get(tab.id);
 if(current.status!=='complete')return null;
 if(!allowed(current.url)||new URL(current.url).pathname!==path)throw Error('login');
 const [out]=await chrome.scripting.executeScript({target:{tabId:tab.id},func,args});return out?.result??null;
}
async function collect(path,from,to,markExport,waitForFile){
 const tab=await chrome.tabs.create({url:originURL+path,active:false});
 try{
  for(const action of ['set','view','export-menu','export']){
   let ok=false;
   for(let i=0;i<24;i++){
    await pause(400);
    // Arm direct download tracking immediately before the first possible click.
    if(action==='export')markExport();
    const result=await tabScript(tab,path,reportAction,[path,from,to,action]);
    if(result===true){ok=true;break}
   }
   if(!ok)throw Error('layout');
   if(action==='view')await pause(1250);
  }
  return await waitForFile();
 }finally{await chrome.tabs.remove(tab.id).catch(()=>{})}
}
async function download(path,from,to){
 if(!reportNames[path])throw Error('report type');
 let started=null,clickedAt=null,baseline=null,queue=null,expectedKey=null;
 const direct=new Set(),queued=new Set();
 const added=item=>{try{const ref=new URL(item.referrer),time=Date.parse(item.startTime);if(ref.origin!==originURL)return;if(started!==null&&ref.pathname===path&&time>=started)direct.add(item.id);else if(clickedAt!==null&&ref.pathname===queuePath&&time>=clickedAt)queued.add(item.id)}catch{}};
 chrome.downloads.onCreated.addListener(added);
 const runQueue=(action,request)=>tabScript(queue,queuePath,queueAction,[action,request]);
 try{
  // Baseline is captured before the export request. If older UI has no queue,
  // direct downloads remain supported; queued downloads cannot be attributed.
  try{
   queue=await chrome.tabs.create({url:originURL+queuePath,active:false});
   for(let i=0;i<20;i++){await pause(300);const snap=await runQueue('snapshot');if(snap&&Array.isArray(snap.keys)){baseline=snap.keys;break}}
   if(baseline){if(await runQueue('refresh')!==true)baseline=null;else{await pause(800);baseline=null;for(let i=0;i<20;i++){const snap=await runQueue('snapshot');if(snap&&Array.isArray(snap.keys)){baseline=snap.keys;break}await pause(300)}}}
  }catch{baseline=null;}
  return await collect(path,from,to,()=>{if(direct.size||queued.size)throw Error('unexpected download');started=Date.now()},async()=>{
   // No additional report exports are requested. Poll metadata in the queue
   // for at most 90 seconds; after a verified click, wait at most 24 seconds.
   const deadline=Date.now()+90000;let nextRefresh=Date.now()+1000;
   while(Date.now()<deadline&&(clickedAt===null||Date.now()<clickedAt+24000)){
    if(direct.size+queued.size>1)throw Error('ambiguous');
    const ids=direct.size?direct:queued;
    if(ids.size===1){
     const [item]=await chrome.downloads.search({id:[...ids][0]});
     const refPath=direct.size?path:queuePath,notBefore=direct.size?started:clickedAt;
     if(item&&pair(item,refPath,notBefore,from,to))return item.filename;
     if(!item||item.state!=='in_progress')throw Error('unverified');
    }else if(baseline&&clickedAt===null&&Date.now()>=nextRefresh){
     const request={kind:reportNames[path],baseline,started,now:Date.now()};
     const match=await runQueue('inspect',request);
     if(match?.state==='ambiguous'||match?.state==='unverified')throw Error(match.state);
     if(match?.key&&expectedKey&&match.key!==expectedKey)throw Error('ambiguous');
     if(match?.key)expectedKey=match.key;
     if(match?.state==='ready'){
      if(direct.size||queued.size)continue;
      // Revalidate against the same baseline in the page immediately before
      // clicking. Never retry a click whose outcome may have been lost.
      clickedAt=Date.now();const result=await runQueue('download',{...request,now:Date.now(),key:match.key});
      if(result?.state!=='clicked')throw Error('unverified');
     }else{await runQueue('refresh');nextRefresh=Date.now()+1500;}
    }
    await pause(350);
   }
   throw Error('timeout');
  });
 }finally{chrome.downloads.onCreated.removeListener(added);if(queue)await chrome.tabs.remove(queue.id).catch(()=>{})}
}
const inbox='http://127.0.0.1:8443/staff-reconciliation.html';
async function receiveTicket(ticket){
 if(location.href!=='http://127.0.0.1:8443/staff-reconciliation.html'||window!==top)return null;
 const slot=document.querySelector('#hodoorReceipt[data-ready="yes"]');
 if(!slot)return null;
 slot.dataset.ticket=ticket;
 slot.dispatchEvent(new Event('hodoor-pair'));
 for(let i=0;i<300;i++){
  if(slot.dataset.done===ticket)return {id:slot.dataset.receipt,duplicate:slot.dataset.duplicate==='true'};
  if(slot.dataset.failed===ticket)break;
  await new Promise(r=>setTimeout(r,100));
 }
 return null;
}
// Establish the authorized local receipt lane before collecting any reports.
// When the importer is not running, no source downloads may be initiated.
async function readyInbox(activate=false){
 const tabs=(await chrome.tabs.query({url:'http://127.0.0.1/*'})).filter(t=>t.url===inbox);
 if(tabs.length>1)throw Error('multiple windows');
 const target=tabs[0]||await chrome.tabs.create({url:inbox,active:activate});
 if(tabs.length&&activate)await chrome.tabs.update(target.id,{active:true});
 for(let i=0;i<50;i++){
  await pause(200);
  const current=await chrome.tabs.get(target.id);
  if(current.status!=='complete')continue;
  if(current.url!==inbox)throw Error('session');
  const [ready]=await chrome.scripting.executeScript({target:{tabId:target.id},func:()=>!!document.querySelector('#hodoorReceipt[data-ready="yes"]')});
  if(ready?.result===true)return target;
 }
 throw Error('No manager session');
}
async function deliver(ticket){
 if(!/^[a-f0-9]{64}$/.test(ticket))throw Error('ticket');
 const target=await readyInbox(true);
 const [ack]=await chrome.scripting.executeScript({target:{tabId:target.id},func:receiveTicket,args:[ticket]});
 if(!/^[a-f0-9]{64}$/.test(ack?.result?.id))throw Error('receipt');
 return ack.result;
}
function approvedOrigin(status,manifest){
 if(status?.mode!=='approved-coded'||typeof status.origin!=='string'||!/^[a-f0-9]{64}$/.test(status.registry||'')||!Array.isArray(status.codes)||!status.codes.length||status.codes.length>1000||status.codes.some(x=>!Number.isSafeInteger(x)||x<1)||new Set(status.codes).size!==status.codes.length)throw Error('coded configuration');
 const u=new URL(status.origin);
 if(u.protocol!=='https:'||u.origin!==status.origin||u.origin===originURL||!manifest?.host_permissions?.includes(u.origin+'/*'))throw Error('unreviewed destination');
 return u.origin;
}
async function codedPreflight(origin,registry,codes,verifyBindings=true){
 if(location.href!==origin+'/clean-v5/hodoor-intake.html'||window!==top||!document.querySelector('#hodoorReceipt[data-ready=yes][data-mode=approved-coded]'))return false;
 const generation=document.documentElement.dataset.generation;if(!/^[a-f0-9]{40}$/.test(generation||''))return false;
 const response=await fetch(origin+'/api/signing/staff-reconciliation/hodoor/coded-status',{method:verifyBindings?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Hani-Role':'manager','X-Hani-Clean-Client':'1','X-Hani-Clean-Generation':generation},...(verifyBindings?{body:JSON.stringify({registry,codes})}:{})});
 if(!response.ok)return false;
 const result=await response.json();return result.ready===true&&result.mode==='approved-coded'?{ready:true,latestDay:result.latestDay??null,termFrom:result.termFrom??null,pendingDay:result.pendingDay??null}:null;
}
async function readyApproved(status,activate=false,verifyBindings=true){
 const origin=approvedOrigin(status,chrome.runtime.getManifest()),url=origin+'/clean-v5/hodoor-intake.html';
 const tabs=(await chrome.tabs.query({url:origin+'/*'})).filter(t=>t.url===url);
 if(tabs.length>1)throw Error('multiple intake tabs');
 const target=tabs[0]||await chrome.tabs.create({url,active:activate});
 if(tabs.length&&activate)await chrome.tabs.update(target.id,{active:true});
 for(let i=0;i<50;i++){
  await pause(200);
  const current=await chrome.tabs.get(target.id);
  if(current.status!=='complete')continue;
  if(current.url!==url)throw Error('manager session');
  const [ready]=await chrome.scripting.executeScript({target:{tabId:target.id},func:codedPreflight,args:[origin,status.registry,status.codes,verifyBindings]});
  if(ready?.result?.ready===true)return {target,origin,checkpoint:ready.result};
 }
 throw Error('Approved coded receiver unavailable');
}
async function receiveCoded(origin,envelope){
 if(location.href!==origin+'/clean-v5/hodoor-intake.html'||window!==top)return null;
 const slot=document.querySelector('#hodoorReceipt[data-ready=yes][data-mode=approved-coded]');
 if(!slot||!envelope||!/^[a-f0-9]{64}$/.test(envelope.digest||''))return null;
 slot.dispatchEvent(new CustomEvent('hodoor-coded',{detail:JSON.stringify(envelope)}));
 for(let i=0;i<300;i++){
  if(slot.dataset.done===envelope.digest)return {id:envelope.digest,duplicate:slot.dataset.duplicate==='true',pendingReview:slot.dataset.pending==='true'};
  if(slot.dataset.failed===envelope.digest)break;
  await new Promise(r=>setTimeout(r,100));
 }
 return null;
}
async function deliverApproved(status,result){
 const {target,origin}=await readyApproved(status,true);
 if(!result||result.mode!=='approved-coded'||result.origin!==origin||!result.envelope||!/^[a-f0-9]{64}$/.test(result.envelope.digest)||result.envelope.registry!==status.registry)throw Error('coded result');
 const [ack]=await chrome.scripting.executeScript({target:{tabId:target.id},func:receiveCoded,args:[origin,result.envelope]});
 if(ack?.result?.id!==result.envelope.digest)throw Error('coded receipt');
 return ack.result;
}
async function receiveBindings(origin,registry,bindings){
 if(location.href!==origin+'/clean-v5/hodoor-intake.html'||window!==top)return false;
 const slot=document.querySelector('#hodoorReceipt[data-ready=yes][data-mode=approved-coded]');
 if(!slot)return false;
 slot.dispatchEvent(new CustomEvent('hodoor-bindings',{detail:JSON.stringify({registry,bindings})}));
 for(let i=0;i<100;i++){
  if(slot.dataset.bindingsReady===registry)return true;
  if(slot.dataset.bindingsFailed===registry)return false;
  await new Promise(r=>setTimeout(r,100));
 }
 return false;
}
async function reviewBindings(){
 const status=await chrome.runtime.sendNativeMessage('sa.hani.hodoor',{action:'bindings'});
 if(!status?.ready||!Array.isArray(status.bindings)||status.bindings.length!==status.codes?.length)throw Error('verified local bindings required');
 const {target,origin}=await readyApproved(status,true,false);
 const [r]=await chrome.scripting.executeScript({target:{tabId:target.id},func:receiveBindings,args:[origin,status.registry,status.bindings]});
 if(r?.result!==true)throw Error('binding review not ready');
 return {ok:true};
}
async function importManualReceipt(receipt){
 if(typeof receipt!=='string'||!/^[a-f0-9]{64}$/.test(receipt))throw Error('Invalid local receipt');
 const host='sa.hani.hodoor';
 const status=await chrome.runtime.sendNativeMessage(host,{action:'ready'});
 if(!status?.ready||status.mode!=='approved-coded')throw Error('Approved host required');
 await readyApproved(status,false);
 const result=await chrome.runtime.sendNativeMessage(host,{action:'manual-receipt',receipt});
 if(!result?.ok)throw Error('Local receipt unavailable');
 const ack=await deliverApproved(status,result);
 return {ok:true,duplicate:ack.duplicate,pendingReview:ack.pendingReview};
}
// Default approved update overlaps the last accepted day to capture a revised
// observation, even across months/years. The first import starts at the reviewed
// active term if known. Explicit user-selected dates always take precedence.
function approvedPeriod(selection,checkpoint,now=new Date()){
 const today=choosePeriod(null,now).to,yesterday=new Date(Date.parse(today)-864e5).toISOString().slice(0,10);
 if(selection!=null){if(selection.to>yesterday)throw Error('اختر أيامًا سابقة فقط');return choosePeriod(selection,now);}
 const dow=new Date(today+'T12:00:00Z').getUTCDay(),lookback=dow===0?7:dow===4?3:2;
 const recent=new Date(Date.parse(today)-lookback*864e5).toISOString().slice(0,10);
 const start=[recent,checkpoint?.latestDay??checkpoint?.termFrom,checkpoint?.pendingDay].filter(x=>x&&x<=yesterday).sort()[0];
 return choosePeriod({from:checkpoint?.termFrom&&start<checkpoint.termFrom&&!checkpoint?.pendingDay?checkpoint.termFrom:start,to:yesterday},now);
}
let busy=false;
async function update(tab){
 if(busy)return;
 busy=true;
 try{
  if(!allowed(tab.url))throw Error('login');
  await chrome.action.setBadgeText({text:'…'});
  const {period}=chrome.storage?await chrome.storage.local.get('period'):{};
  const host='sa.hani.hodoor';
  const ready=await chrome.runtime.sendNativeMessage(host,{action:'ready'});
  if(!ready?.ready)throw Error('host');
  let interval;
  if(ready.mode==='approved-coded'){const {checkpoint}=await readyApproved(ready,false);interval=approvedPeriod(period,checkpoint)}
  else if(ready.mode===undefined||ready.mode==='synthetic'){await readyInbox(false);interval=choosePeriod(period)}
  else throw Error('unknown native mode');
  const {from,to}=interval;
  const observedAt=new Date().toISOString();
  const attendance=await download(paths[0],from,to);
  const permissions=await download(paths[1],from,to);
  if(attendance===permissions)throw Error('ambiguous');
  const result=await chrome.runtime.sendNativeMessage(host,{action:'import',from,to,attendance,permissions,...(ready.mode==='approved-coded'?{observedAt}:{})});
  if(!result?.ok)throw Error('review');
  const receipt=ready.mode==='approved-coded'?await deliverApproved(ready,result):await deliver(result.ticket);
  await chrome.action.setBadgeText({text:receipt.pendingReview?'؟':'✓'});
  await chrome.action.setTitle({title:'تحديث حضوري · '+(receipt.pendingReview?'راجع الفروق داخل المنظومة':receipt.duplicate?'سبق الاستلام':'استلمت المنظومة الملفين')+' · '+receipt.id.slice(0,12)});
 }catch{
  await chrome.action.setBadgeText({text:'!'});
  await chrome.action.setTitle({title:'تحقق من الدخول والتقريرين والمضيف المحلي أو استخدم الاستيراد اليدوي'});
 }finally{busy=false}
}
if(typeof chrome!=='undefined'){
 chrome.action.onClicked.addListener(update);
 chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('options.html')||!['review-bindings','manual-receipt'].includes(message?.action))return false;
  if(message.action==='manual-receipt'&&Object.keys(message).sort().join()!=='action,receipt')return false;
  if(message.action==='review-bindings'&&Object.keys(message).length!==1)return false;
  if(busy){respond({ok:false});return false}
  busy=true;
  (message.action==='review-bindings'?reviewBindings():importManualReceipt(message.receipt)).then(r=>respond(r),()=>respond({ok:false})).finally(()=>busy=false);
  return true;
 });
}
if(typeof module!=='undefined')module.exports={allowed,pair,filenamePeriod,reportAction,queueAction,download,update,deliver,receiveTicket,approvedOrigin,codedPreflight,receiveCoded,deliverApproved,receiveBindings,approvedPeriod,importManualReceipt};
