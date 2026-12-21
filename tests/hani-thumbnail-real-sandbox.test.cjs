'use strict';
// Synthetic-only production-path sandbox validation. No fallback or relaxed isolation.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {mkdtempSync,writeFileSync,readFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {createRenderer}=require('../server-development/pdf-thumbnail.cjs');
const {fixture}=require('./fixtures/pdf-thumbnail-synthetic.cjs');
const {rasterSize}=require('./fixtures/pdf-thumbnail-http-contract.cjs');

test('default sandbox renders different exact first pages and rejects malformed and encrypted PDFs',async()=>{
 assert.equal(process.env.GITHUB_ACTIONS,'true','CI-only guard');
 const render=createRenderer();
 const [a,b]=await Promise.all([render(async()=>fixture('version1').bytes),render(async()=>fixture('version2').bytes)]);
 const rotated=await render(async()=>fixture('rotated').bytes);
 assert.notDeepEqual(a,b);
 for(const bytes of [a,b,rotated]){
  const [w,h]=rasterSize(bytes,'image/png');
  assert.ok(w>0&&h>0&&w<=384&&h<=384&&bytes.length<=524288);
 }
 const [w,h]=rasterSize(rotated,'image/png');assert.ok(h>w,'rotation must be respected');
 await assert.rejects(render(async()=>fixture('malformed').bytes),e=>e.status===422);
 const dir=mkdtempSync(path.join(tmpdir(),'hani-synthetic-thumbnail-'));
 try{
  const src=path.join(dir,'input.pdf'),enc=path.join(dir,'encrypted.pdf');writeFileSync(src,fixture('version1').bytes,{mode:0o600});
  execFileSync('/usr/bin/qpdf',['--encrypt','synthetic-test-user','synthetic-test-owner','256','--',src,enc],{timeout:5000});
  await assert.rejects(render(async()=>readFileSync(enc)),e=>e.status===422);
 }finally{rmSync(dir,{recursive:true,force:true});}
 console.log('DEFAULT_SANDBOX_SYNTHETIC_RENDER_PASS');
});
