'use strict';
const fs=require('node:fs'),tls=require('node:tls');
// Explicit opt-in for managed PostgreSQL: verify hostname and certificate, never downgrade.
function databaseOptions(env){
 const connectionString=env.HANI_DATABASE_URL;
 if(!connectionString)throw Error('HANI_DATABASE_URL required');
 const options={connectionString,connectionTimeoutMillis:5000,query_timeout:5000,max:5,idleTimeoutMillis:10000};
 if(env.HANI_MANAGED_DATABASE==='1'){
  const u=new URL(connectionString);
  if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname)throw Error('Invalid managed database URL');
  for(const key of u.searchParams.keys())throw Error('Managed database TLS parameters must be configured separately; URL query parameters are not allowed');
  if(env.NODE_TLS_REJECT_UNAUTHORIZED==='0'||process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw Error('Unsafe TLS environment');
  const expectedHost=u.hostname.replace(/^\[|\]$/g,'');
  options.ssl={rejectUnauthorized:true,checkServerIdentity:(_host,cert)=>tls.checkServerIdentity(expectedHost,cert),...(env.HANI_DATABASE_CA?{ca:fs.readFileSync(env.HANI_DATABASE_CA,'utf8')}:{})};
 }
 return options;
}

module.exports={databaseOptions};
