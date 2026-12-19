'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {databaseOptions}=require('../server-development/database-options.cjs');
const env={HANI_MANAGED_DATABASE:'1',HANI_DATABASE_URL:'postgresql://synthetic:only@db.example.test/postgres'};
test('managed TLS policy is shared by runtime and initializer without downgrade',()=>{
 const options=databaseOptions(env);
 assert.equal(options.ssl.rejectUnauthorized,true);assert.equal(options.max,5);
 for(const key of ['sslmode=disable','SSL=false','host=elsewhere','port=9999','application_name=x','sslrootcert=x'])assert.throws(()=>databaseOptions({...env,HANI_DATABASE_URL:env.HANI_DATABASE_URL+'?'+key}),/TLS parameters/);
 assert.throws(()=>databaseOptions({...env,HANI_DATABASE_CA:'/nonexistent-ca.pem'}));
 assert.throws(()=>databaseOptions({}),/HANI_DATABASE_URL/);
 assert.throws(()=>databaseOptions({...env,HANI_DATABASE_URL:'https://example.test'}),/Invalid/);
});

test('certificate identity uses configured database hostname, not socket fallback',()=>{
 const options=databaseOptions({...env,HANI_DATABASE_URL:'postgresql://synthetic:only@127.0.0.1/postgres'});
 const cert={subject:{CN:'localhost'},subjectaltname:'DNS:localhost'};
 assert.equal(options.ssl.checkServerIdentity('localhost',cert).code,'ERR_TLS_CERT_ALTNAME_INVALID');
});
