'use strict';
// Read-only external checks. No credentials, mutations, or deployment.
const assert=require('node:assert/strict');
function validateTarget(raw){const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('HTTPS origin only');return u.origin}
async function checkOrigin(raw,request=fetch){const origin=validateTarget(raw),results=[];
 for(const [path,status] of [['/healthz',200],['/readyz',200],...['portal','sequential-ui','attendance-ui','teacher-followup','parent-day','messages','student-history','student-statistics','timetable','notification-inbox','account-admin','staff-ledger','archive'].map(x=>['/hani-'+x+'.html',200]),...['me','archive','records','staff-directory','attendance?date=2026-12-16'].map(x=>['/api/signing/'+x,401])]){
 const begin=Date.now();const r=await request(origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});
 assert.equal(r.status,status,path);assert.match(r.headers.get('cache-control')||'',/no-store/,path);
 if(path.endsWith('z'))assert.deepEqual(await r.json(),{ok:true});else await r.arrayBuffer();
 results.push({path,status,ms:Date.now()-begin});
 }return results;
}
if(require.main===module){if(process.env.HANI_EXTERNAL_CONFIRM!=='READ_ONLY_ACCEPTANCE') {console.error('Explicit acceptance confirmation required');process.exitCode=1;}else checkOrigin(process.env.HANI_EXTERNAL_ORIGIN).then(r=>console.log(JSON.stringify(r,null,2)),()=>{console.error('External acceptance failed; verify HTTPS and service readiness');process.exitCode=1})}
module.exports={validateTarget,checkOrigin};
