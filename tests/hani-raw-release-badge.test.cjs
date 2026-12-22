'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{apply}=require('../server-development/raw-release-badge.cjs'),letter=require('../server-development/native-letter-surface.cjs');
test('raw V5 hosted header displays exact release and Riyadh publish time without modifying source',()=>{
 const raw=fs.readFileSync('v5-original/index.html','utf8'),sha='1234567'+'a'.repeat(33),at='2026-12-22T21:01:00Z';
 assert.equal(apply(raw),raw);assert.throws(()=>apply(raw,'invalid',at),/Invalid/);assert.throws(()=>apply(raw,sha,'invalid'),/Invalid/);
 const stamped=apply(letter.apply(raw),sha,at);
 assert.ok(stamped.includes('Web 5.0.0.0'));assert.ok(stamped.includes('id="haniPublishedRelease" data-release="'+sha+'" data-deployed-at="'+at+'"'));
 assert.ok(stamped.includes('<bdi>1234567</bdi>'));assert.ok(stamped.includes('datetime="'+at+'"'));
 const expected=new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Riyadh'}).format(new Date(at));
 assert.ok(stamped.includes(expected));assert.equal(fs.readFileSync('v5-original/index.html','utf8'),raw);
});
