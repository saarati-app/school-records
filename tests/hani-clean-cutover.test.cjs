'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {handle,RETIRE}=require('../server-development/clean-cutover.cjs');
function run(path,method='GET',headers={},assets={}){
 const res={headers:{},setHeader(k,v){this.headers[k]=v},end(s){this.body=s}};
 return {handled:handle({method,headers},res,new URL(path,'https://example.test'),assets),...res};
}
test('old entrance goes directly to new role, exact task no old UI',()=>{
 assert.equal(run('/hani-portal.html?role=teacher').headers.Location,'/clean-v5/index.html?role=teacher');
 assert.equal(run('/api/signing/v5-original/index.html').headers.Location,'/clean-v5/index.html?role=manager');
 assert.equal(run('/hani-sequential-ui.html?role=teacher&record=absence-123').headers.Location,'/clean-v5/index.html?role=teacher&view=task&id=absence-123');
 assert.equal(run('/hani-sequential-ui.html?role=manager&record=https://evil.test').statusCode,410);
 assert.equal(run('/hani-portfolio-old.html').statusCode,410);
 assert.equal(run('/api/signing/v5-original/ready4998.js').statusCode,410);
 assert.equal(run('/unknown', 'GET',{}, {'/unknown':{body:'old'}}).statusCode,410);
});
test('only compatible new client can reach write APIs; all usual auth still outside gate',()=>{
 assert.equal(run('/api/signing/login','POST').statusCode,409);
 assert.equal(run('/api/signing/legacy-stage','PUT').statusCode,409);
 assert.equal(run('/api/signing/login','POST',{'x-hani-clean-client':'1'}).handled,false);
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
