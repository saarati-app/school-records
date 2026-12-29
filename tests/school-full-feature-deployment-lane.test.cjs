'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const lane=require('../deploy/school-full-feature-lane.cjs'),root=path.resolve(__dirname,'..');
test('offline deployment preflight allows only three exact SQL additions, exact authority marker and ordered 51 to 58 table phases',()=>{
 const base=lane.baseline(),curr=lane.sqlMap(root),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feature-lane-static-test-'));
 try{
  for(const f of Object.keys(base)){const dest=path.join(tmp,'server-development',f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,'server-development',f),dest);}
  assert.deepEqual(lane.checkSqlDelta(base,curr,base),curr);const proof=lane.plan(tmp,root);
  assert.equal(proof.mode,'OFFLINE_REHEARSAL_ONLY');assert.deepEqual(proof.tablePhases,[51,55,56,58]);assert.deepEqual(proof.initialFlags,[]);assert.equal(proof.reviewedEnableFlags.length,3);
  assert.equal(proof.authorityMarker,'ef3630f8b42a8e58dbab730cd8f8bf54a39077e9b903bae865a8dac59db463e2');
  const cli=spawnSync(process.execPath,[path.join(root,'deploy/school-full-feature-lane.cjs'),'--dry-run',tmp],{encoding:'utf8'});assert.equal(cli.status,0);assert.deepEqual(JSON.parse(cli.stdout),proof);
  assert.throws(()=>lane.checkSqlDelta(base,{...curr,'unknown.sql':'f'.repeat(64)},base),/Candidate SQL digest set mismatch/);
  for(const migration of lane.MIGRATIONS){assert.throws(()=>lane.checkSqlDelta(base,{...curr,[migration.file]:'f'.repeat(64)},base),/Candidate SQL digest set mismatch/);const missing={...curr};delete missing[migration.file];assert.throws(()=>lane.checkSqlDelta(base,missing,base),/Candidate SQL digest set mismatch/);}
  assert.throws(()=>lane.checkSqlDelta({...base,'school-calendar.sql':curr['school-calendar.sql']},curr,base),/Predecessor SQL digest set mismatch/);
  assert.throws(()=>lane.checkSqlDelta({...base,'schema.sql':'f'.repeat(64)},curr,base),/Predecessor SQL digest set mismatch/);
  fs.appendFileSync(path.join(tmp,'server-development/schema.sql'),'\n-- unreviewed mutation');assert.throws(()=>lane.plan(tmp,root),/Predecessor SQL digest set mismatch/);
  const markerRoot=path.join(tmp,'marker-checkout'),updater=fs.readFileSync(path.join(root,'deploy/mrfqy-staging-update.sh'),'utf8'),markerFiles=updater.match(/authority_operational_files=\(\n([\s\S]*?)\n  \)/)[1].trim().split(/\s+/);
  for(const f of ['deploy/mrfqy-staging-update.sh','deploy/school-authority-operational.txt',...markerFiles]){const dest=path.join(markerRoot,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,f),dest);}
  assert.equal(lane.authorityMarker(markerRoot),proof.authorityMarker);fs.appendFileSync(path.join(markerRoot,markerFiles[0]),'\n// unreviewed authority edit');assert.throws(()=>lane.authorityMarker(markerRoot),/Authority marker digest mismatch/);fs.copyFileSync(path.join(root,markerFiles[0]),path.join(markerRoot,markerFiles[0]));fs.appendFileSync(path.join(markerRoot,'deploy/school-authority-operational.txt'),'bad');assert.throws(()=>lane.authorityMarker(markerRoot),/Authority marker digest mismatch/);
  const denied=spawnSync(process.execPath,[path.join(root,'deploy/school-full-feature-lane.cjs'),'--deploy',tmp],{encoding:'utf8'});assert.equal(denied.status,1);assert.match(denied.stderr,/preflight refused/);
  console.log('OFFLINE_LANE_EXACT_SQL_ALLOWLIST_AUTHORITY_MARKER_PHASES_AND_NO_DEPLOY_COMMAND_PASS');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
