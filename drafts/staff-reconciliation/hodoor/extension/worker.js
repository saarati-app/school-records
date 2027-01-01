'use strict';
if(typeof importScripts==='function')importScripts('period.js');
const choosePeriod=typeof module==='undefined'?reportPeriod:require('./period.js');
const originURL='https://hather-ui.moe.gov.sa';
const paths=['/app-users-work-report','/Leaves-report'];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function allowed(url){
 try{const x=new URL(url);return x.origin===originURL&&[...paths,'/dashboard'].includes(x.pathname)}
 catch{return false}
}
function pair(item,path,start){
 try{
  const ref=new URL(item.referrer),u=new URL(item.url);
  return ref.origin===originURL&&ref.pathname===path&&u.origin===originURL&&
   (!item.finalUrl||new URL(item.finalUrl).origin===originURL)&&Date.parse(item.startTime)>=start&&
   item.state==='complete'&&item.exists===true&&item.danger==='safe'&&
   item.fileSize>0&&item.fileSize<=5242880&&/\.xlsx$/i.test(item.filename);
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
async function collect(path,from,to,waitForFile){
 const tab=await chrome.tabs.create({url:originURL+path,active:false});
 try{
  for(const action of ['set','view','export-menu','export']){
   let ok=false;
   for(let i=0;i<24;i++){
    await pause(400);
    const current=await chrome.tabs.get(tab.id);
    if(current.status!=='complete')continue;
    if(!allowed(current.url)||new URL(current.url).pathname!==path)throw Error('login');
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:reportAction,args:[path,from,to,action]});
    if(result){ok=true;break}
   }
   if(!ok)throw Error('layout');
   if(action==='view')await pause(1250);
  }
  return await waitForFile();
 }finally{await chrome.tabs.remove(tab.id).catch(()=>{})}
}
async function download(path,from,to){
 const start=Date.now(),seen=new Set();
 const added=item=>{try{const ref=new URL(item.referrer);if(ref.origin===originURL&&ref.pathname===path)seen.add(item.id)}catch{}};
 chrome.downloads.onCreated.addListener(added);
 try{
  return await collect(path,from,to,async()=>{
  for(let i=0;i<60;i++){
   if(seen.size>1)throw Error('ambiguous');
   if(seen.size===1){
    const [item]=await chrome.downloads.search({id:[...seen][0]});
    if(item&&pair(item,path,start))return item.filename;
    if(!item||item.state!=='in_progress')throw Error('unverified');
   }
   await pause(400);
  }
  throw Error('timeout');
  });
 }finally{chrome.downloads.onCreated.removeListener(added)}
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
 const result=await response.json();return result.ready===true&&result.mode==='approved-coded'?{ready:true,latestDay:result.latestDay??null,termFrom:result.termFrom??null}:null;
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
 if(selection!=null)return choosePeriod(selection,now);
 const fallback=choosePeriod(null,now);
 const start=checkpoint?.latestDay??checkpoint?.termFrom??fallback.from;
 return choosePeriod({from:start,to:fallback.to},now);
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
  const attendance=await download(paths[0],from,to);
  const permissions=await download(paths[1],from,to);
  if(attendance===permissions)throw Error('ambiguous');
  const result=await chrome.runtime.sendNativeMessage(host,{action:'import',from,to,attendance,permissions});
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
if(typeof module!=='undefined')module.exports={allowed,pair,reportAction,update,deliver,receiveTicket,approvedOrigin,codedPreflight,receiveCoded,deliverApproved,receiveBindings,approvedPeriod,importManualReceipt};
