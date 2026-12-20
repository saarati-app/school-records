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
function assess(tasks,runs,currentRelease){
 if(!tasks)return null;
 return tasks.map(t=>{
  const r=runs?.[t.test],d=runs?.[t.deployment],x=runs?.[t.external];
  const same=!!t.commit&&r?.commit===t.commit;
  const success=same&&r.status==='completed'&&r.conclusion==='success';
  const tested=same?r.status==='completed'?(success?'verified':r.conclusion==='failure'?'failed':'unknown'):'in-progress':t.test?'recorded':'unknown';
  const published=success&&!!t.release&&currentRelease===t.release&&d?.status==='completed'&&d.conclusion==='success'&&x?.status==='completed'&&x.conclusion==='success';
  return {...t,github:same?'verified':t.commit?'recorded':'unknown',tested,server:published?'verified':t.release?'recorded':'unknown',school:t.kind==='school-record'?'unknown':'not-applicable'};
 });
}
module.exports={normalize,assess};
