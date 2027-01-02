'use strict';
// Stage generator reuses the existing reviewed DOM actions instead of adding
// a second set of selectors. No access to records, cookies, network APIs,
// downloads filesystem, browser credentials, or production registry.
const {reportAction,queueAction}=require('../extension/worker.js');
const ROOT='https://hather-ui.moe.gov.sa';
const ROUTES=Object.freeze({attendance:'/app-users-work-report',permissions:'/Leaves-report',queue:'/exported-reports'});
const known=new Set(Object.values(ROUTES));
const actions=new Set(['navigate','snapshot','refresh','inspect','download','set','view','export-menu','export']);
function realDay(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return false;const ms=Date.parse(v);return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===v}
function build(input){
 if(!input||!actions.has(input.action)||!known.has(input.path))throw Error('Invalid stage');
 // Reject malformed dates before code generation. Additional reportAction
 // checks confirm the real rendered input values and scope.
 if(['set','view','export-menu','export'].includes(input.action)&&(input.path===ROUTES.queue||!realDay(input.from)||!realDay(input.to)||input.from>input.to||Date.parse(input.to)-Date.parse(input.from)>366*864e5))throw Error('Invalid interval');
 if(['snapshot','refresh','inspect','download'].includes(input.action)&&input.path!==ROUTES.queue)throw Error('Wrong queue path');
 if(['inspect','download'].includes(input.action)&&(!input.request||!Array.isArray(input.request.baseline)||input.request.baseline.length>50))throw Error('Missing queue baseline');
 const serialized=JSON.stringify(input);
 return `(function(){'use strict';
 const input=${serialized};
 const origin=${JSON.stringify(ROOT)};
 const routes=${JSON.stringify([...known])};
 const reportAction=${reportAction.toString()};
 const queueAction=${queueAction.toString()};
 try{
  if(location.origin!==origin||!routes.includes(location.pathname)&&location.pathname!=='/dashboard'){completion({ok:false,reason:'wrong-page'});return}
  if(input.action==='navigate'){
   if(location.pathname===input.path){completion({ok:true,state:'already'});return}
   const matches=[...document.querySelectorAll('a[href]')].filter(a=>{try{const u=new URL(a.href,location.href);return a.getClientRects().length&&u.origin===origin&&u.pathname===input.path&&!u.search&&!u.hash}catch{return false}});
   // Fail closed: no guessing link, no navigating hidden menus. A full page
   // reload can break Safari Shortcuts' retained webpage reference.
   if(matches.length!==1){completion({ok:false,reason:'visible-link-unavailable'});return}
   matches[0].click();completion({ok:true,state:'navigation-requested'});return
  }
  if(location.pathname!==input.path){completion({ok:false,reason:'not-ready'});return}
  const out=input.path==='/exported-reports'?queueAction(input.action,input.request??null):reportAction(input.path,input.from,input.to,input.action);
  completion({ok:out!==false&&out!=null,result:out});
 }catch{completion({ok:false,reason:'review-needed'})}
 })();`;
}
module.exports={build,ROUTES};


// Driver for short, separate Safari actions. Only route/date/queue metadata
// crosses into the official page. File access must stay with a local adapter.
const {approvedPeriod,filenamePeriod}=require('../extension/worker.js');
function period(checkpoint,now){
 if(!checkpoint||checkpoint.ready!==true||!realDay(checkpoint.termFrom))throw Error('Verified checkpoint required');
 for(const v of [checkpoint.latestDay,checkpoint.pendingDay])
  if(v!=null&&!realDay(v))throw Error('Bad checkpoint');
 const range=approvedPeriod(null,checkpoint,now);
 if(checkpoint.termFrom>range.to||checkpoint.latestDay>range.to||checkpoint.pendingDay>range.to)
  throw Error('Checkpoint outside closed days');
 return range;
}
const reports=[
 ['attendance','الحضور والانصراف لجميع الموظفين'],
 ['permissions','الاستئذانات']
];
async function collect(adapter,checkpoint){
 const {clock,stage,wait,downloaded}=adapter;
 const interval=period(checkpoint,new Date(clock()));
 const files={},began=clock();
 const step=async input=>{
  if(clock()<began||clock()-began>15*60*1000)throw Error('Session expired');
  const output=adapter.domStage ? await adapter.domStage(input) : await stage(build(input),input);
  if(output?.ok!==true)throw Error('Safari stage unavailable: '+input.action);
  if(input.action==='navigate'){
   if(!['already','navigation-requested'].includes(output.state))throw Error('Navigation unavailable');
   if(output.state==='navigation-requested')await wait(700);
  }else if(!output.result)throw Error('Missing stage result');
  return output.result;
 };
 const queue=(action,request)=>step({action,path:ROUTES.queue,request});
 const go=path=>step({action:'navigate',path});
 for(const [type,kind] of reports){
  const saved=adapter.deferPair&&adapter.resume?.[type];
  if(saved?.clickedAt){files[type]={clickedAt:saved.clickedAt};continue}
  let baseline=saved?.baseline,started=saved?.started;
  if(!baseline){
  await go(ROUTES.queue);
  await queue('refresh');await wait(900);
  baseline=(await queue('snapshot')).keys;
  if(!Array.isArray(baseline)||baseline.length>50||baseline.some(x=>typeof x!=='string'||x.length>300))throw Error('Invalid queue');
  await adapter.save?.(type,{baseline});
  }
  if(!started){
  const path=ROUTES[type];
  await go(path);
  for(const action of ['set','view','export-menu']){
   await step({path,action,...interval});
   await wait(action==='view'?1300:400);
  }
  started=clock();
  await adapter.save?.(type,{baseline,started});
  // Never blindly retry export/download if a response is lost.
  await step({path,action:'export',...interval});
  await wait(700);
  }
  await go(ROUTES.queue);
  let key;
  for(let i=0;i<20;i++){
   await queue('refresh');await wait(1500);
   const request={baseline,kind,started,now:clock()};
   const out=await queue('inspect',request);
   if(key&&out.key!==key)throw Error('Queue row changed');
   if(out.key)key=out.key;
   if(out.state==='waiting')continue;
   if(out.state!=='ready'||!key)throw Error('Ambiguous report');
   const clickedAt=clock();
   const result=await queue('download',{...request,now:clickedAt,key});
   if(result.state!=='clicked'||result.key!==key)throw Error('Unconfirmed download');
   // Orion receives both files together, after returning to the intake origin.
   if(adapter.deferPair===true){
    files[type]={clickedAt};
    await adapter.save?.(type,files[type]);
    break;
   }
   const candidates=await downloaded({type,clickedAt,key,...interval});
   if(!Array.isArray(candidates)||candidates.length!==1)throw Error('Expected one new file');
   const file=candidates[0];
   if(!file||file.key!==key||!Number.isFinite(file.created)||file.created<clickedAt||file.created>clock()||
     !filenamePeriod(file.name,interval.from,interval.to)||!/[.]xlsx$/i.test(file.name)||
     !(file.bytes instanceof Uint8Array)||!file.bytes.length||file.bytes.length>5242880||
     files.attendance?.name===file.name)throw Error('Unverified file');
   files[type]=file;
   break;
  }
  if(!files[type])throw Error('Queue timeout');
 }
 if(adapter.deferPair===true)return {...interval,clicks:files};
 return {...interval,attendance:files.attendance.bytes,permissions:files.permissions.bytes};
}
module.exports.period=period;
module.exports.collect=collect;
