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
