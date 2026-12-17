'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('database health wait precedes acceptance initialization',()=>{
 const s=fs.readFileSync(path.join(root,'deploy/setup.sh'),'utf8');
 const wait=s.indexOf('docker compose up -d --wait --wait-timeout 120 db');
 assert.ok(wait>=0 && wait<s.indexOf('central node server-development/acceptance-init.cjs'));
});
test('scheduled backup rejects absent configuration',()=>{
 const r=spawnSync('bash',[path.join(root,'deploy/backup-offsite.sh')],{env:{PATH:process.env.PATH},encoding:'utf8'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/HANI_BACKUP_KEY_FILE/);
});
