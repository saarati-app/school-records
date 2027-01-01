'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {build,files}=require('../windows/prepare-approved-package.cjs');
test('approved Windows package pins source and destination; only code, no local data or installation',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-package-'));
 try{
  const out=path.join(tmp,'Package'),result=build('https://fixture.invalid',out);
  assert.equal(result.version,'0.5.0');
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'extension/manifest.json')));
  assert.deepEqual(manifest.host_permissions,['https://hather-ui.moe.gov.sa/*','https://fixture.invalid/*']);
  assert.equal(result.files,files.length+3);
  assert(!fs.existsSync(path.join(out,'windows/native-settings.json')));
  assert(!fs.existsSync(path.join(out,'Protected')));
  const hashes=JSON.parse(fs.readFileSync(path.join(out,'PACKAGE-SHA256.json')));
  assert.equal(Object.keys(hashes).length,files.length+2);
  for(const [file,hash] of Object.entries(hashes)){
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(out,file))).digest('hex'),hash);
   assert.doesNotMatch(file,/\.xlsx$|\.sqlite3$|\.pem$|\/tests\//);
  }
  assert.equal(typeof require(path.join(out,'windows/host.cjs')).validate,'function');
  assert.equal(typeof require(path.join(out,'windows/local-approved.cjs')).ingest,'function');
  assert.throws(()=>build('https://fixture.invalid',out),/new explicit/);
  for(const bad of ['http://fixture.invalid','https://fixture.invalid/path','https://hather-ui.moe.gov.sa'])assert.throws(()=>build(bad,path.join(tmp,'Other')));
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
