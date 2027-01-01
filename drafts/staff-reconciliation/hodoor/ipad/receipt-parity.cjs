'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.DOMParser=require('@xmldom/xmldom').DOMParser;
require('./decoder.js');
const root=process.argv[2],f=n=>fs.readFileSync(path.join(root,n)),expected=JSON.parse(f('expected.json'));
(async()=>{
 const pair={attendance:new Uint8Array(f('a.xlsx')),permissions:new Uint8Array(f('b.xlsx')),from:'2026-12-28',to:'2026-12-31'};
 const data=await HodoorIPadPrototype.syntheticEnvelope(pair,new Map([['TEST-A',1],['TEST-B',2],['TEST-C',3]]));
 assert.equal(data.receipt,expected.id);
 require('../server/coded-pair-transport.cjs').validate(data);
 console.log('PASS synthetic iPad canonical receipt matches Python');
})().catch(e=>{console.error(e.message);process.exitCode=1});
