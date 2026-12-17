'use strict';
// Read-only explicit mapping; never creates or overwrites accounts or records.
const {inventory}=require('./legacy-inventory.cjs');
function plan(payload,accounts,records,mappings=[]){
 const inv=inventory(payload);if(!Array.isArray(mappings)||mappings.length>10000)throw Object.assign(Error('Invalid mappings'),{status:400});
 const ids=new Map();for(const s of payload.staff){if(s.id!==undefined&&s.id!==null){const id=String(s.id);ids.set(id,(ids.get(id)||0)+1)}}
 const accountMap=new Map(accounts.map(a=>[a.id,a])),usedSource=new Set(),usedTarget=new Set(),results=[];
 for(const m of mappings){if(!m||typeof m.source!=='string'||typeof m.target!=='string'||!m.source||!m.target)throw Object.assign(Error('Invalid mapping entry'),{status:400});
  let reason=null;const a=accountMap.get(m.target);
  if(ids.get(m.source)!==1)reason='source-missing-or-duplicate';
  else if(usedSource.has(m.source)||usedTarget.has(m.target))reason='mapping-duplicate';
  else if(!a||!a.active||!['manager','teacher'].includes(a.role))reason='target-unavailable';
  usedSource.add(m.source);usedTarget.add(m.target);results.push({source:m.source,target:m.target,status:reason||'matched'});
 }
 const recordIds=new Set(records.map(r=>r.id));const collisions=payload.events.filter(e=>e.id!==undefined&&e.id!==null&&recordIds.has(String(e.id))).length;
 return {sha256:inv.sha256,staffCount:inv.groups.staff.count,eventCount:inv.groups.events.count,mappings:results,matched:results.filter(r=>r.status==='matched').length,unmapped:Math.max(0,inv.groups.staff.count-results.filter(r=>r.status==='matched').length),recordIdCollisions:collisions,sourceIssues:inv.groups,canImport:false};
}
module.exports={plan};
