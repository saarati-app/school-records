'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {nativeRef}=require('../server-development/document-numbers.cjs'),{rawScopeMatches}=require('../server-development/raw-semantic-scope.cjs');
test('native references keep exact original semester row; never infer from date or title',()=>{
 const creator='manager-a',m={id:'historical',period:2,transactionNumber:'7'},active={id:'other',title:'same',transactionNumber:'8'},payload={sem12:2,year:'١٤٤٨',meetings:[active],semStore12:{1:{meetings:[m],duties:[{id:'linked',meetingId:m.id}]}}};
 const match=rawScopeMatches(payload,creator,nativeRef({id:creator},'meetings',m.id),['meetings'],'7');
 assert.equal(match.semester,1);assert.strictEqual(match.root,payload.semStore12[1]);assert.strictEqual(match.row,m);
 assert.equal(rawScopeMatches(payload,creator,nativeRef({id:creator},'meetings',active.id),['meetings'],'8').semester,2);
 assert.equal(rawScopeMatches(payload,'manager-b',nativeRef({id:creator},'meetings',m.id)),null);
 assert.throws(()=>rawScopeMatches(payload,creator,nativeRef({id:creator},'meetings',m.id),['meetings'],'6'),{status:409});
 // A modern record with confirmed canonical central number can fill a missing legacy raw number.
 delete m.transactionNumber;assert.strictEqual(rawScopeMatches(payload,creator,nativeRef({id:creator},'meetings',m.id),['meetings'],'7').row,m);
 assert.equal(rawScopeMatches(payload,creator,nativeRef({id:creator},'letters',m.id),['letters']),null);
 payload.semStore12[2]={meetings:[{...m}]};assert.throws(()=>rawScopeMatches(payload,creator,nativeRef({id:creator},'meetings',m.id),['meetings'],'7'),{status:409});
 delete payload.semStore12[2];payload.meetings.push({...m});assert.throws(()=>rawScopeMatches(payload,creator,nativeRef({id:creator},'meetings',m.id),['meetings'],'7'),{status:409});
});
