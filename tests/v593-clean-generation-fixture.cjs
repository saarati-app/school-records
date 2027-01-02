'use strict';
// Actual loopback HTTP only. No DB, production sessions, accounts or data.
const path=require('node:path'),http=require('node:http');
const {assets}=require('../server-development/clean-v5-assets.cjs');
const {serve}=require('../server-development/sequential-http.cjs'),{attach}=require('../server-development/portal-lab.cjs');
const ROOT=path.resolve(__dirname,'..'),OLD='1'.repeat(40),NEW='2'.repeat(40),COOKIE='hani_session_manager='+'a'.repeat(64),SLOTS=['t1','t2','t3','t4','parent','supervisor'];
const materialize=(sha)=>assets(ROOT,{HANI_PILOT_RELEASE_SHA:sha,HANI_PILOT_RELEASE_NUMBER:sha===OLD?'593':'594',HANI_PILOT_DEPLOYED_AT:'2027-01-02T02:00:00Z'});
function fixture(sha){
 const a=materialize(sha),auth={verify:async token=>{if(token!=='a'.repeat(64))throw Object.assign(Error('synthetic'),{status:401});return token;},profile:async()=>({id:'lab-only-manager',role:'manager',school:'fixture-no-db'})};
 const s=serve({},auth,a,{cleanCutover:true,cleanGeneration:sha,allowInsecureDevelopment:true});
 attach(s,{auth,pool:{query:async()=>{throw Error('no database calls permitted');}},assets:a,allowInsecure:true});
 return s.listeners('request')[0];
}
async function withReleaseSwitch(fn){
 let current=fixture(OLD);const server=http.createServer((req,res)=>current(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 try{await fn({url,switchRelease:()=>{current=fixture(NEW);}})}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
module.exports={withReleaseSwitch,materialize,OLD,NEW,COOKIE,SLOTS,ROOT};
