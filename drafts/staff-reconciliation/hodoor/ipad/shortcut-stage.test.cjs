'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),{build,ROUTES}=require('./shortcut-controller.cjs');
const run=(input,location,document={})=>{let result;vm.runInNewContext(build(input),{location,document,URL,completion:x=>result=JSON.parse(JSON.stringify(x))});return result};
const origin='https://hather-ui.moe.gov.sa';
assert.deepEqual(run({action:'navigate',path:ROUTES.attendance},{origin:'https://other.invalid',pathname:'/dashboard'}),{ok:false,reason:'wrong-page'});
assert.deepEqual(run({action:'navigate',path:ROUTES.attendance},{origin,pathname:ROUTES.attendance}),{ok:true,state:'already'});
let clicked=0;const link={href:origin+ROUTES.permissions,getClientRects:()=>[1],click:()=>clicked++};
assert.deepEqual(run({action:'navigate',path:ROUTES.permissions},{origin,pathname:ROUTES.attendance,href:origin+ROUTES.attendance},{querySelectorAll:()=>[link]}),{ok:true,state:'navigation-requested'});
assert.equal(clicked,1);
assert.deepEqual(run({action:'navigate',path:ROUTES.permissions},{origin,pathname:ROUTES.attendance,href:origin+ROUTES.attendance},{querySelectorAll:()=>[link,link]}),{ok:false,reason:'visible-link-unavailable'});
assert.equal(clicked,1);
assert.throws(()=>build({action:'export',path:ROUTES.attendance,from:'2026-02-30',to:'2026-12-31'}));
assert.throws(()=>build({action:'download',path:ROUTES.queue}));
assert.throws(()=>build({action:'snapshot',path:ROUTES.permissions}));
assert.deepEqual(run({action:'view',path:ROUTES.attendance,from:'2026-12-28',to:'2026-12-31'},{origin,pathname:ROUTES.permissions}),{ok:false,reason:'not-ready'});
console.log('PASS Shortcuts stage predicates and single visible navigation; synthetic DOM only.');

const {period,collect}=require('./shortcut-controller.cjs');
const checkpoint={ready:true,termFrom:'2026-09-01',latestDay:'2026-12-30',pendingDay:'2026-12-03'};
const start=Date.parse('2026-12-31T21:00:00Z');
assert.deepEqual(period(checkpoint,new Date(start)),{from:'2026-12-03',to:'2026-12-31'});
assert.equal(period(checkpoint,new Date(start-1)).to,'2026-12-30');
assert.throws(()=>period({...checkpoint,ready:false},new Date(start)));
assert.throws(()=>period({...checkpoint,pendingDay:'2026-02-31'},new Date(start)));
function simulation(mode='ok'){
 let time=start,index=0,inspections=0;
 const actions=[];
 const adapter={clock:()=>time,wait:async ms=>{time+=ms},
  stage:async(script,input)=>{
   assert.doesNotMatch(script,/TEST-A|اسم وهمي|document\.cookie/);
   actions.push(input.action);
   const result=x=>({ok:true,result:x});
   if(input.action==='navigate')return {ok:true,state:'navigation-requested'};
   if(input.action==='snapshot')return result({keys:['old']});
   if(input.action==='export'){index++;inspections=0}
   if(input.action==='inspect'){
    assert.deepEqual(input.request.baseline,['old']);
    if(mode==='ambiguous')return result({state:'ambiguous'});
    if(mode==='timeout'||!inspections++)return result({state:'waiting',key:'new'+index});
    return result({state:'ready',key:mode==='changed'?'other':'new'+index});
   }
   if(input.action==='download')return result({state:'clicked',key:input.request.key});
   return result(true);
  },
  downloaded:async({type,clickedAt,key,from,to})=>{
   const file={created:clickedAt-(mode==='stale'?1:0),key,name:type+'_'+from+'_'+to+'.xlsx',bytes:Uint8Array.of(index)};
   return mode==='two'?[file,file]:[file];
  }
 };
 return {adapter,actions};
}
(async()=>{
 const {adapter,actions}=simulation();
 const files=await collect(adapter,checkpoint);
 assert.equal(files.attendance[0],1);assert.equal(files.permissions[0],2);
 for(const action of ['export','download'])assert.equal(actions.filter(a=>a===action).length,2);
 for(const mode of ['ambiguous','changed','timeout','two','stale']){
  const bad=simulation(mode);
  await assert.rejects(collect(bad.adapter,checkpoint));
  assert.equal(bad.actions.filter(a=>a==='export').length,1);
 }
 console.log('PASS Riyadh cutoff, pending day, two distinct staged exports and bounded rejection cases');
})().catch(e=>{console.error(e);process.exitCode=1});
