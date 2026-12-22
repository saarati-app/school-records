'use strict';
(function(factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else window.HaniRawSyncModel=api})(function(){
const absent=Symbol('missing'),has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const canonical=v=>v===absent?'#missing':Array.isArray(v)?'['+v.map(canonical).join(',')+']':plain(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const same=(a,b)=>canonical(a)===canonical(b);
const civilOf=row=>String(row?.civilId??row?.nationalId??row?.nid??row?.civil??row?.idn??'').trim().replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
const ignored=new Set(['dirty','lastSync','lastAttempt','bridge27']);
const serverOnly=new Set(['v5TimetableReference','v5ApprovedTimetableReference','v5TeacherSettings']);
const initialDefaults={school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',serial:1};
function idMap(a){if(!Array.isArray(a)||a.some(x=>!plain(x)||!['string','number'].includes(typeof x.id)||String(x.id).trim()===''))return null;const m=new Map(a.map(x=>[String(x.id),x]));return m.size===a.length?m:null}
function merge(base,local,remote,rosterBase=null){
 const first=base===null,conflicts=[];const conflict=path=>{if(!conflicts.includes(path))conflicts.push(path);return absent};
 function node(b,l,r,path){
  const initial=first&&!(rosterBase!==null&&(path==='staff'||path.startsWith('staff[')));
  if(first&&rosterBase!==null&&path==='staff')b=rosterBase;
  const key=path.split('.').at(-1);
  if(path&&!path.includes('.')&&ignored.has(key))return l===absent?r:l;
  if(path&&!path.includes('.')&&serverOnly.has(key))return r===absent?l:r;
  if(same(l,r))return l;
  if(!initial){if(same(l,b))return r;if(same(r,b))return l;}
  if(initial){
   if(l===absent)return r;if(r===absent)return l;
   if(!path.includes('.')&&has(initialDefaults,key)){if(same(l,initialDefaults[key]))return r;if(same(r,initialDefaults[key]))return l;}
   if(!path.includes('.')&&key==='serial'&&Number.isSafeInteger(l)&&Number.isSafeInteger(r))return Math.max(l,r);
   if(Array.isArray(l)&&l.length===0&&Array.isArray(r))return r;
   if(Array.isArray(r)&&r.length===0&&Array.isArray(l))return l;
  }
  if(plain(l)&&plain(r)&&(initial||b===absent||plain(b))){
   const result=Object.create(null),bs=plain(b)?b:{};
   for(const k of new Set([...Object.keys(bs),...Object.keys(l),...Object.keys(r)])){
    if(['__proto__','constructor','prototype'].includes(k)){conflict(path+'.'+k);continue}
    const v=node(has(bs,k)?bs[k]:absent,has(l,k)?l[k]:absent,has(r,k)?r[k]:absent,path?path+'.'+k:k);if(v!==absent)result[k]=v;
   }return result;
  }
  if(Array.isArray(l)&&Array.isArray(r)&&(initial||b===absent||Array.isArray(b))){
   const lm=idMap(l),rm=idMap(r),bm=Array.isArray(b)?idMap(b):new Map();if(!lm||!rm||!bm)return conflict(path);
   const out=[];for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){
    const v=node(bm.get(id)??absent,lm.get(id)??absent,rm.get(id)??absent,path+'['+id+']');if(v!==absent)out.push(v);
   }
   // Two IDs for the same teacher require a person to resolve, never guess a binding.
   if(path==='staff'){const seen=new Set();for(const row of out){const name=String(row.name||'').trim().replace(/\s+/g,' ');if(name&&seen.has(name))return conflict('staff.identity');if(name)seen.add(name)}}
   return out;
  }
  return conflict(path||'snapshot');
 }
 const payload=node(first?absent:base,local,remote,'');
 if(!conflicts.length&&Array.isArray(payload?.staff)){const names=new Set(),civilIds=new Map();for(const row of payload.staff){const c=civilOf(row);if(c&&civilIds.has(c)&&civilIds.get(c)!==String(row.id)){conflict('staff.identity');break}if(c)civilIds.set(c,String(row.id));const n=String(row?.name||'').trim().replace(/\s+/g,' ').normalize('NFC');if(n&&names.has(n)){conflict('staff.identity');break}if(n)names.add(n)}}
 if(conflicts.length)return {conflicts,payload:null};
 const merged={...payload};for(const k of serverOnly)if(has(remote,k))merged[k]=remote[k];return {conflicts:[],payload:merged};
}
// During a root conflict, share only new, independently identified staff rows.
 // Existing rows, deletions, ambiguous identities, and every unrelated field remain untouched.
function partialRosterMerge(base,local,remote,priorRosterBase=null){
 const baseline=priorRosterBase??base?.staff??[],bm=idMap(baseline),lm=idMap(local?.staff),rm=idMap(remote?.staff);
 if(!bm||!lm||!rm)return {local,remote,rosterBase:baseline,changed:false};
 const name=row=>String(row?.name||'').trim().replace(/\s+/g,' ').normalize('NFC');
 const all=[...baseline,...local.staff,...remote.staff];
 const civil=civilOf;
 const identities=new Map(),civilIds=new Map();
 for(const row of all){const n=name(row),c=civil(row),id=String(row.id);if(n){if(!identities.has(n))identities.set(n,new Set());identities.get(n).add(id)}if(c){if(!civilIds.has(c))civilIds.set(c,new Set());civilIds.get(c).add(id)}}
 const toLocal=[],toRemote=[],ack=[];
 for(const id of new Set([...lm.keys(),...rm.keys()])){
  if(bm.has(id))continue;
  const l=lm.get(id),r=rm.get(id),row=l||r,n=name(row);
  if(!n||identities.get(n)?.size!==1||[l,r].some(x=>x&&civil(x)&&civilIds.get(civil(x))?.size>1))continue;
  if(l&&r){if(same(l,r))ack.push(l);continue}
  if(l)toRemote.push(l);else toLocal.push(r);
  ack.push(row);
 }
 return {local:toLocal.length?{...local,staff:[...local.staff,...toLocal]}:local,
  remote:toRemote.length?{...remote,staff:[...remote.staff,...toRemote]}:remote,
  rosterBase:[...baseline,...ack],changed:!!(toLocal.length||toRemote.length)};
}
function equivalent(a,b){const tidy=x=>Object.fromEntries(Object.entries(x||{}).filter(([k])=>!ignored.has(k)));return same(tidy(a),tidy(b))}
return {merge,partialRosterMerge,equivalent,canonical};
});
