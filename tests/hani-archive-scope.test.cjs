'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{open}=require('../server-development/sequential-store.cjs');
function fixture(role){const records=[{record:'granted',version:2,state:{slots:[],readGrants:[{account:'u'}]}},{record:'private',version:3,state:{slots:[],readGrants:[],appreciation:{schema:1,name:'اسم اصطناعي لا يظهر'}}}];const c={release(){},async query(sql,args){if(sql.includes('FROM hani_sign_accounts'))return {rowCount:1,rows:[{id:'u',role,school:'school'}]};if(sql.includes('FROM hani_sign_pdf_archive')){assert.deepEqual(args,['school']);return {rows:records}}return {rows:[]}}};return open({connect:async()=>c})}
test('manager archive includes all own school records without state',async()=>{const r=await fixture('manager').archiveIndex({id:'u'});assert.equal(r.length,2);assert.equal(r[0].filename,'granted-v2.pdf');assert.ok(!('state' in r[0]));assert.equal(r[1].category,'appreciation');assert.ok(!JSON.stringify(r).includes('اسم اصطناعي'))});
test('supervisor archive lists only currently granted records',async()=>{const r=await fixture('supervisor').archiveIndex({id:'u'});assert.deepEqual(r.map(x=>x.record),['granted']);assert.ok(!('state' in r[0]))});
test('teacher and parent cannot list school archive',async()=>{for(const role of ['teacher','parent','student'])await assert.rejects(fixture(role).archiveIndex({id:'u'}),{status:403})});

test('official school oversight defaults visible, exclusions survive, and private family documents stay private',()=>{
 const scope=require('../server-development/supervisor-record-access.cjs'),a={id:'s1',role:'supervisor'},b={id:'s2',role:'supervisor'};
 const record={id:'v5-meeting-'+'a'.repeat(64),slots:[{role:'teacher',account:'t'},{role:'manager',account:'m'}]};
 assert.equal(scope.canRead(a,record),true);assert.equal(scope.canRead(b,record),true);
 const excluded=scope.setGrant(record,a.id,false,'m','2026-12-22T00:00:00Z');assert.equal(scope.canRead(a,excluded),false);assert.equal(scope.canRead(b,excluded),true);
 const hidden=scope.setMode(excluded,'hidden');assert.equal(scope.canRead(a,hidden),false);assert.equal(scope.canRead(b,hidden),false);
 const only=scope.setGrant(hidden,a.id,true,'m','2026-12-22T00:01:00Z');assert.equal(scope.canRead(a,only),true);assert.equal(scope.canRead(b,only),false);
 assert.equal(scope.canRead(a,{...record,student:'p'}),false);assert.equal(scope.canRead(a,{...record,paperAttendance:{schema:1}}),false);assert.equal(scope.canRead(a,{...record,readGrants:[]}),false);
 assert.throws(()=>scope.setMode({...record,student:'p'},'school'),{status:403});
});
