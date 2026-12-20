'use strict';
// A project task is not a student record, test run or commit. Each evidence
// stage is independent; unknown never becomes zero or success.
const id=/^[a-z][a-z0-9-]{1,55}$/;
const sha=/^[a-f0-9]{40}$/;
const run=v=>Number.isSafeInteger(v)&&v>0?v:null;
const safeSha=v=>typeof v==='string'&&sha.test(v)?v:null;
const text=v=>typeof v==='string'&&v.length<=180&&!/[\x00-\x1f\x7f]|https?:\/\/|(?:password|secret|token|api[_ -]?key)\s*[:=]/i.test(v)?v:null;
function normalize(raw){
 if(!raw||raw.version!==1||!Array.isArray(raw.tasks)||raw.tasks.length>50)return null;
 const seen=new Set(),out=[];
 for(const t of raw.tasks){
  if(!t||typeof t.id!=='string'||!id.test(t.id)||seen.has(t.id)||!text(t.label)||!['ChatGPT','Dot','shared','unassigned'].includes(t.agent)||!['feature','school-record'].includes(t.kind))return null;
  seen.add(t.id);
  const item={id:t.id,label:text(t.label),agent:t.agent,kind:t.kind,commit:safeSha(t.commit),test:run(t.test),release:safeSha(t.release),deployment:run(t.deployment),external:run(t.external)};
  if(item.release&&item.release!==item.commit)return null; // no unproven cross-commit association
  out.push(item);
 }
 return out;
}
function assess(tasks,runs,checkpoint){
 const exactRelease=safeSha(checkpoint?.exact_live_release);
 const deployment=run(checkpoint?.deployment_run),external=run(checkpoint?.external_verification_run);
 const isLive=checkpoint?.intent==='synthetic-staging-release-verified'&&exactRelease&&deployment&&external&&deployment!==external;
 const finished=(actual,key)=>actual?.id===key&&actual.status==='completed'&&actual.conclusion==='success';
 if(!tasks)return null;
 return tasks.map(t=>{
  const r=runs?.[t.test],d=runs?.[t.deployment],x=runs?.[t.external];
  const same=!!t.commit&&!!t.test&&r?.id===t.test&&r.commit===t.commit;
  const success=same&&r.status==='completed'&&r.conclusion==='success';
  const tested=same?r.status==='completed'?(success?'verified':r.conclusion==='failure'?'failed':'unknown'):['queued','in_progress','waiting','requested','pending'].includes(r.status)?'in-progress':'unknown':t.test?'recorded':'unknown';
  // Infra workflow commits differ from the application commit. Require the
  // exact two run IDs on the accepted release checkpoint, not any green pair.
  const published=success&&isLive&&exactRelease===t.release
   &&t.deployment===deployment&&t.external===external&&t.test!==deployment&&t.test!==external
   &&finished(d,deployment)&&finished(x,external);
  return {...t,github:same?'verified':t.commit?'recorded':'unknown',tested,server:published?'verified':t.release?'recorded':'unknown',school:t.kind==='school-record'?'unknown':'not-applicable'};
 });
}
module.exports={normalize,assess};
