'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {handle,RETIRE}=require('../server-development/clean-cutover.cjs');
function run(path,method='GET',headers={},assets={},generation){
 const res={headers:{},setHeader(k,v){this.headers[k]=v},end(s){this.body=s}};
 return {handled:handle({method,headers},res,new URL(path,'https://example.test'),assets,generation),...res};
}
test('new entrance independent, old role or task links retired',()=>{
 assert.equal(run('/hani-portal.html?role=teacher').statusCode,410);
 assert.equal(run('/api/signing/v5-original/index.html').statusCode,410);
 assert.equal(run('/hani-sequential-ui.html?role=teacher&record=absence-123').statusCode,410);
 assert.equal(run('/clean-v5/').headers.Location,'/clean-v5/landing.html');
 assert.equal(run('/hani-sequential-ui.html?role=manager&record=https://evil.test').statusCode,410);
 assert.equal(run('/hani-portfolio-old.html').statusCode,410);
 assert.equal(run('/api/signing/v5-original/ready4998.js').statusCode,410);
 assert.equal(run('/api/signing/templates/t01/pdf').statusCode,410);
 assert.equal(run('/unknown', 'GET',{}, {'/unknown':{body:'old'}}).statusCode,410);
});
test('only compatible new client can reach write APIs; all usual auth still outside gate',()=>{
 assert.equal(run('/api/signing/login','POST').statusCode,409);
 assert.equal(run('/api/signing/legacy-stage','PUT').statusCode,409);
 assert.equal(run('/api/signing/login','POST',{'x-hani-clean-client':'1'}).handled,false);
 assert.equal(run('/api/signing/login','POST',{'x-hani-clean-client':'1'},{},'a'.repeat(40)).statusCode,409);
 assert.equal(run('/api/signing/login','POST',{'x-hani-clean-client':'1','x-hani-clean-generation':'a'.repeat(40)},{},'a'.repeat(40)).handled,false);
 assert.equal(run('/api/signing/records/absence-abc').handled,false);
 assert.equal(run('/clean-v5/app.js').handled,false);
 assert.equal(run('/hani-guides/conduct.pdf').handled,false);
});
test('old service workers retire only old caches, no old shell fallback',()=>{
 const r=run('/hani-push-worker.js');assert.equal(r.statusCode,200);assert.match(r.body,/registration.unregister/);
 assert.match(RETIRE,/hani-offline-public-shell/);
 assert.doesNotMatch(RETIRE,/indexedDB|localStorage|cache\.put/);
 assert.equal(run('/api/signing/v5/sw.js').headers['Service-Worker-Allowed'],'/api/signing/v5/');
});

test('clean release retires alternate writers while keeping canonical writes and historical reads',()=>{
 const h={'x-hani-clean-client':'1','x-hani-clean-generation':'a'.repeat(40)},g='a'.repeat(40),day='/api/signing/attendance/student-a/2026-12-20';
 for(const p of ['/api/signing/attendance/timetable','/api/signing/attendance/timetable-swap',day+'/period',day+'/followup',day+'/parent-release']) {
   const result=run(p,'POST',h,{},g);assert.equal(result.statusCode,410,p);assert.equal(result.headers['Content-Type'],'application/json; charset=utf-8');
 }
 for(const p of ['/api/signing/v5-timetable-reference/publish','/api/signing/attendance/period-workflow',day+'/day','/api/signing/attendance/day-archive','/api/signing/attendance/prepare'])assert.equal(run(p,'POST',h,{},g).handled,false,p);
 for(const p of ['/api/signing/attendance/timetable',day,day+'/events'])assert.equal(run(p,'GET',h,{},g).handled,false,p);
});
