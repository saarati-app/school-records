'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {plan}=require('../server-development/legacy-mapping.cjs');
const p={schema:1,staff:[{id:'a'},{id:'b'},{id:'c'}],events:[{id:'r'}]},accounts=[{id:'t',role:'teacher',active:true},{id:'p',role:'parent',active:true},{id:'m',role:'manager',active:false}];
test('mapping is explicit and blocks duplicate or unsuitable accounts',()=>{const r=plan(p,accounts,[{id:'r'}],[{source:'a',target:'t'},{source:'b',target:'t'},{source:'c',target:'p'}]);assert.deepEqual(r.mappings.map(x=>x.status),['matched','mapping-duplicate','target-unavailable']);assert.equal(r.matched,1);assert.equal(r.unmapped,2);assert.equal(r.recordIdCollisions,1);assert.equal(r.canImport,false)});
test('unknown, inactive and duplicate source identities are rejected',()=>{const r=plan({...p,staff:[{id:'a'},{id:'a'},{id:'b'}]},accounts,[],[{source:'a',target:'t'},{source:'b',target:'m'},{source:'x',target:'p'}]);assert.deepEqual(r.mappings.map(x=>x.status),['source-missing-or-duplicate','target-unavailable','source-missing-or-duplicate']);assert.throws(()=>plan(p,accounts,[],[null]));});
