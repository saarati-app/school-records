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
  const n=contract.attach(r,{key:'b'.repeat(64),sourceVersion:'c'.repeat(64),type:'late',day:'2027-01-03',from:405,to:420,minutes:15},'معلم وهمي','مدرسة اختبار معزولة');
  const validate=x=>x;
  assert.throws(()=>contract.response(n,'نص خاص',undefined,validate),/تشغيليًا مختصرًا/);
  assert.throws(()=>contract.response(n,JSON.stringify({outcome:'تعطل حضوري',explanation:''}),[{name:'test.png'}],validate),/مرفقات/);
  contract.response(n,JSON.stringify({outcome:'تعطل حضوري',explanation:''}),[],validate);
  assert.deepEqual(JSON.parse(n.hodoorIncident.reply),{outcome:'تعطل حضوري',explanation:''});
  assert.equal(n.hodoorIncident.attachments,undefined);
  const helpers={validInk:()=>true,validateText:validate,genuine:()=>true};
  const actor={id:env.HANI_HODOOR_MANAGER,school:env.HANI_HODOOR_SCHOOL};
  for(const reason of ['نص خاص','عذر غير مقبول بعد المراجعة'])assert.throws(()=>contract.decision(actor,n,structuredClone(n),{accepted:true,reason,ink:{}},helpers),/سبب القرار/);
  const after=structuredClone(n);contract.decision(actor,n,after,{accepted:true,reason:'عذر موثق ومقبول',ink:{}},helpers);assert.equal(after.hodoorIncident.excuseAccepted,true);
 }finally{for(const [k,v] of Object.entries(prior))if(v===undefined)delete process.env[k];else process.env[k]=v}
});
test('historically named pilot namespace requires an explicit separate reviewed marker',()=>{
 const legacy={...env,HANI_HODOOR_SCHOOL:scope.synthetic.school,HANI_HODOOR_DATABASE:scope.synthetic.database};
 assert.throws(()=>scope.configuration(legacy),/legacy namespace/);
 assert.equal(scope.configuration({...legacy,HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'}).legacyNamespace,true);
 assert.throws(()=>scope.configuration({...env,HANI_HODOOR_CODED_LEGACY_NAMESPACE:'REVIEWED_LEGACY_NAMESPACE_V1'}),/Unexpected/);
});
test('startup requests explicit clean TLS scope and preserves unrelated legacy reconciliation routing',()=>{
 const runtime=require('../server/approved-runtime.cjs');
 assert.equal(runtime.request({}),null);
 assert.throws(()=>runtime.request({...env,HANI_CLEAN_APPLICATION:'1'}),/terms and calendar/);
 const cfg=runtime.request({...env,HANI_CLEAN_APPLICATION:'1',HANI_ACADEMIC_TERMS:'ENABLE_ACADEMIC_TERMS_V1',HANI_SCHOOL_CALENDAR:'ENABLE_REVIEWED_SCHOOL_CALENDAR_V1'});
 assert.equal(cfg.mode,'approved-coded');
 const handle=runtime.dispatch(()=> 'coded',()=> 'legacy');
 assert.equal(handle({url:'/api/signing/staff-reconciliation/hodoor/pair'}),'coded');
 assert.equal(handle({url:'/api/signing/staff-reconciliation/evidence'}),'legacy');
});
