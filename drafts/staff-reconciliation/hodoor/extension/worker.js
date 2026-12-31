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
 const dates=[...document.querySelectorAll('input[type=date]')].filter(visible);
 if(dates.length!==2)return false;
 if(action==='set'){
  dates.forEach((el,i)=>{el.value=i?to:from;for(const ev of ['input','change'])el.dispatchEvent(new Event(ev,{bubbles:true}))});
  return true;
 }
 if(dates[0].value!==from||dates[1].value!==to)return false;
 const labels=action==='view'?['عرض التقرير']:['تصدير إكسل','تصدير Excel','تصدير إلى Excel','Excel'];
 const buttons=[...document.querySelectorAll('button,[role=button]')].filter(x=>visible(x)&&labels.includes((x.innerText||x.getAttribute('aria-label')||'').trim()));
 if(buttons.length!==1)return false;
 if(action==='export'&&document.querySelector('[aria-busy=true],.loading,.spinner-border'))return false;
 buttons[0].click();return true;
}
async function collect(path,from,to,waitForFile){
 const tab=await chrome.tabs.create({url:originURL+path,active:false});
 try{
  for(const action of ['set','view','export']){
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
let busy=false;
async function update(tab){
 if(busy)return;
 busy=true;
 try{
  if(!allowed(tab.url))throw Error('login');
  await chrome.action.setBadgeText({text:'…'});
  const {period}=chrome.storage?await chrome.storage.local.get('period'):{};
  const {from,to}=choosePeriod(period);
  const host='sa.hani.hodoor';
  const ready=await chrome.runtime.sendNativeMessage(host,{action:'ready'});
  if(!ready?.ready)throw Error('host');
  await readyInbox(false);
  const attendance=await download(paths[0],from,to);
  const permissions=await download(paths[1],from,to);
  if(attendance===permissions)throw Error('ambiguous');
  const result=await chrome.runtime.sendNativeMessage(host,{action:'import',from,to,attendance,permissions});
  if(!result?.ok)throw Error('review');
  const receipt=await deliver(result.ticket);
  await chrome.action.setBadgeText({text:'✓'});
  await chrome.action.setTitle({title:'تحديث حضوري · '+(receipt.duplicate?'سبق الاستلام':'استلمت المنظومة الملفين')+' · '+receipt.id.slice(0,12)});
 }catch{
  await chrome.action.setBadgeText({text:'!'});
  await chrome.action.setTitle({title:'تحقق من الدخول والتقريرين والمضيف المحلي أو استخدم الاستيراد اليدوي'});
 }finally{busy=false}
}
if(typeof chrome!=='undefined')chrome.action.onClicked.addListener(update);
if(typeof module!=='undefined')module.exports={allowed,pair,reportAction,update,deliver,receiveTicket};
