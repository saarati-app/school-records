'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {Pool}=require('pg');
const {databaseOptions}=require('../server-development/database-options.cjs');
const port=process.env.HANI_TLS_TEST_PORT,ca=process.env.HANI_TLS_TEST_CA;
assert.match(port||'',/^\d+$/);assert.ok(ca);
const env={HANI_MANAGED_DATABASE:'1',HANI_DATABASE_CA:ca,HANI_DATABASE_URL:'postgresql://hani_tls:synthetic_tls_only@localhost:'+port+'/hani_tls'};
async function using(e,fn){const p=new Pool(databaseOptions(e));try{return await fn(p)}finally{await p.end()}}
test('actual PostgreSQL connection is encrypted and verified; committed data survives reconnect',async()=>{
 await using(env,async p=>{const r=await p.query('SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()');assert.equal(r.rows[0].ssl,true);await p.query('CREATE TABLE IF NOT EXISTS hani_tls_probe(id int PRIMARY KEY)');await p.query('INSERT INTO hani_tls_probe VALUES(1) ON CONFLICT DO NOTHING')});
 await using(env,async p=>{assert.equal((await p.query('SELECT count(*)::int AS n FROM hani_tls_probe')).rows[0].n,1)});
});
test('untrusted certificate and hostname mismatch fail closed',async()=>{
 await assert.rejects(using({...env,HANI_DATABASE_CA:''},p=>p.query('SELECT 1')),e=>/certificate|self.signed|verify/i.test(e.message));
 await assert.rejects(using({...env,HANI_DATABASE_URL:env.HANI_DATABASE_URL.replace('@localhost:','@127.0.0.1:')},p=>p.query('SELECT 1')),e=>/hostname|altname|IP address|certificate/i.test(e.message));
});
