'use strict';const test=require('node:test'),assert=require('node:assert/strict'),scope=require('../server/deployment-scope.cjs');
const env={HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_SCHOOL:'hani-scope-fixture',HANI_HODOOR_DATABASE:'hani_scope_rehearsal',HANI_HODOOR_MANAGER:'fixture-manager',HANI_HODOOR_HTTPS_ORIGIN:'https://example.invalid'};
test('deployment defaults closed to synthetic; approved configuration requires exact HTTPS origin and distinct scope',()=>{
 assert.equal(scope.configuration({}).mode,'synthetic');
 for(const patch of [{HANI_HODOOR_CODED_MODE:'yes'},{HANI_HODOOR_SCHOOL:''},{HANI_HODOOR_DATABASE:'hani_acceptance'},{HANI_HODOOR_SCHOOL:'hani-acceptance-synthetic'},{HANI_HODOOR_HTTPS_ORIGIN:'http://example.invalid'},{HANI_HODOOR_HTTPS_ORIGIN:'https://example.invalid/path'}])assert.throws(()=>scope.configuration({...env,...patch}));
 const cfg=scope.configuration(env);assert.equal(cfg.school,'hani-scope-fixture');assert.equal(cfg.origin,'https://example.invalid');
});
test('approved deployment requires current database and exact enabled school/manager/origin record',async()=>{
 const cfg=scope.configuration(env),row={school:cfg.school,manager:cfg.manager,origin:cfg.origin,enabled:true};
 const c=(db,entry)=>({query:async sql=>({rows:sql.startsWith('SELECT current_database')?[{name:db}]:entry?[entry]:[]})});
 await scope.verify(c(cfg.database,row),cfg.school,cfg);
 for(const [db,entry,school] of [[cfg.database,row,'different-school'],['other-db',row,cfg.school],[cfg.database,{...row,enabled:false},cfg.school],[cfg.database,{...row,origin:'https://wrong.invalid'},cfg.school],[cfg.database,null,cfg.school]])await assert.rejects(scope.verify(c(db,entry),school,cfg));
});
test('coded-only incident refuses free-form personal information and attachments before storing',()=>{
 const prior=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 try{
  const contract=require('../server/incident-contract.cjs');
  const r={id:'hodoor-'+'a'.repeat(64),school:env.HANI_HODOOR_SCHOOL,slots:[{id:'manager',role:'manager',account:env.HANI_HODOOR_MANAGER},{id:'teacher',role:'teacher',account:'fixture-teacher'}]};
  const n=contract.attach(r,{key:'b'.repeat(64),sourceVersion:'c'.repeat(64),type:'late',day:'2027-01-03',from:405,to:420,minutes:15},'معلم وهمي');
  const validate=x=>x;
  assert.throws(()=>contract.response(n,'نص خاص',undefined,validate),/المختصرة/);
  assert.throws(()=>contract.response(n,'لدي مرجع موثق',[{name:'test.png'}],validate),/المختصرة/);
  contract.response(n,'لدي مرجع موثق',[],validate);
  assert.equal(n.hodoorIncident.reply,'لدي مرجع موثق');
  assert.equal(n.hodoorIncident.attachments,undefined);
  const helpers={validInk:()=>true,validateText:validate,genuine:()=>true};
  const actor={id:env.HANI_HODOOR_MANAGER,school:env.HANI_HODOOR_SCHOOL};
  for(const reason of ['نص خاص','عذر غير مقبول بعد المراجعة'])assert.throws(()=>contract.decision(actor,n,structuredClone(n),{accepted:true,reason,ink:{}},helpers),/سبب القرار/);
  const after=structuredClone(n);contract.decision(actor,n,after,{accepted:true,reason:'عذر موثق ومقبول',ink:{}},helpers);assert.equal(after.hodoorIncident.excuseAccepted,true);
 }finally{for(const [k,v] of Object.entries(prior))if(v===undefined)delete process.env[k];else process.env[k]=v}
});
