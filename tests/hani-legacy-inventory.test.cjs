'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {inventory}=require('../server-development/legacy-inventory.cjs');
test('stable fingerprint, counts and conflicts without exposing record contents',()=>{const p={schema:1,staff:[{id:'a',name:'Synthetic'},{id:'a'},{}],events:[{id:1},{id:'1'}],students:[{}]};const r=inventory(p);assert.equal(r.sha256,inventory({events:p.events,students:p.students,staff:p.staff,schema:1}).sha256);assert.notEqual(r.sha256,inventory({...p,events:[]}).sha256);assert.deepEqual(r.groups.staff,{count:3,missing:1,duplicate:1});assert.equal(r.groups.events.duplicate,1);assert.equal(r.canImport,false);assert.ok(!JSON.stringify(r).includes('Synthetic'))});
test('reject invalid or oversized snapshots',()=>{for(const p of [{},{schema:1,staff:[null],events:[]},{schema:1,staff:[],events:[],extra:'x'.repeat(require('../server-development/legacy-inventory.cjs').SNAPSHOT_MAX_BYTES+1)}])assert.throws(()=>inventory(p))});

test('owner snapshot accepts previous aggregate overflow while retaining a hard bounded limit',()=>{const p={schema:1,staff:[],events:[],synthetic:'x'.repeat(2200000)};const result=inventory(p);assert.equal(result.groups.staff.count,0);assert.equal(result.sha256.length,64);});
