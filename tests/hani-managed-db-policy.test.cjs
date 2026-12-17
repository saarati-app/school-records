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
