'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const {seal, verify} = require('../server-development/release-integrity.cjs');
const manifest = '.hani-code-seal.json';
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hani-code-seal-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  for(const name of ['server-development','node_modules','clean-v5','.hani-tls'])fs.mkdirSync(path.join(root,name));
  fs.writeFileSync(path.join(root,'server-development','start.cjs'),'original code');
  fs.writeFileSync(path.join(root,'node_modules','dependency.js'),'dependency');
  fs.symlinkSync('../server-development/start.cjs',path.join(root,'node_modules','link'));
  fs.writeFileSync(path.join(root,'clean-v5','landing.html'),'original assets');
  return root;
}
test('exact seal verifies and excludes runtime-only TLS mount without reading it', t=>{
  const root=fixture(t), expected=seal(root);
  assert.match(expected,/^[0-9a-f]{64}$/);
  fs.writeFileSync(path.join(root,'.hani-tls','key.pem'),'synthetic excluded fixture');
  assert.equal(verify(root, expected),expected);
  assert.doesNotMatch(fs.readFileSync(path.join(root,manifest),'utf8'),/key\.pem|\.hani-tls/);
  assert.throws(()=>seal(root), /EEXIST/);
});
for(const [name,change] of Object.entries({
  code:r=>fs.writeFileSync(path.join(r,'server-development','start.cjs'),'changed'),
  dependency:r=>fs.writeFileSync(path.join(r,'node_modules','dependency.js'),'changed'),
  asset:r=>fs.writeFileSync(path.join(r,'clean-v5','landing.html'),'changed'),
  added:r=>fs.writeFileSync(path.join(r,'unexpected.js'),'added'),
  deleted:r=>fs.unlinkSync(path.join(r,'clean-v5','landing.html')),
  mode:r=>fs.chmodSync(path.join(r,'clean-v5','landing.html'),0o600),
  link:r=>{fs.unlinkSync(path.join(r,'node_modules','link'));fs.symlinkSync('../clean-v5/landing.html',path.join(r,'node_modules','link'));},
  manifest:r=>fs.unlinkSync(path.join(r,manifest))
}))test('fails on '+name,t=>{const root=fixture(t), expected=seal(root);change(root);assert.throws(()=>verify(root,expected));});
test('independent digest rejects a re-sealed modified tree',t=>{
  const root=fixture(t), expected=seal(root);
  fs.unlinkSync(path.join(root,manifest));fs.writeFileSync(path.join(root,'clean-v5','landing.html'),'changed');
  assert.notEqual(seal(root),expected);
  assert.throws(()=>verify(root,expected),/fingerprint mismatch/);
});
test('escaping symlink denied without reading target',t=>{
  const root=fixture(t);fs.symlinkSync('/tmp',path.join(root,'node_modules','escape'));
  assert.throws(()=>seal(root),/escapes code tree/);
});
test('normal startup preloader exits 78 on changed code before app executes',t=>{
  const root=fixture(t), server=path.join(root,'server-development');
  for(const file of ['release-integrity.cjs','release-integrity-preload.cjs'])fs.copyFileSync(path.join(__dirname,'..','server-development',file),path.join(server,file));
  const startFile=path.join(server,'start.cjs');fs.writeFileSync(startFile,"console.log('STARTED')");
  const expected=seal(root), preload=path.join(server,'release-integrity-preload.cjs'), args=['--require',preload,startFile];
  const env={...process.env,HANI_EXPECTED_CODE_SEAL_SHA256:expected};
  const ok=cp.spawnSync(process.execPath,args,{env,encoding:'utf8'});
  assert.equal(ok.status,0);assert.match(ok.stdout,/HANI_CODE_SEAL_OK=[a-f0-9]{64}/);assert.match(ok.stdout,/STARTED/);
  fs.writeFileSync(startFile,"console.log('TAMPERED_CODE_RAN')");
  const bad=cp.spawnSync(process.execPath,args,{env,encoding:'utf8'});
  assert.equal(bad.status,78);assert.match(bad.stderr,/HANI_CODE_INTEGRITY_FAILED/);assert.doesNotMatch(bad.stdout,/TAMPERED_CODE_RAN/);
});
