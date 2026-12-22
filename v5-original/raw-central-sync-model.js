'use strict';
(function(factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else window.HaniRawSyncModel=api})(function(){
const absent=Symbol('missing'),has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const canonical=v=>v===absent?'#missing':Array.isArray(v)?'['+v.map(canonical).join(',')+']':plain(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const same=(a,b)=>canonical(a)===canonical(b);
const ignored=new Set(['dirty','lastSync','lastAttempt','bridge27']);
const serverOnly=new Set(['v5TimetableReference','v5ApprovedTimetableReference','v5TeacherSettings']);
const initialDefaults={school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',serial:1};
function idMap(a){if(!Array.isArray(a)||a.some(x=>!plain(x)||!['string','number'].includes(typeof x.id)||String(x.id).trim()===''))return null;const m=new Map(a.map(x=>[String(x.id),x]));return m.size===a.length?m:null}
function merge(base,local,remote){
 const initial=base===null,conflicts=[];const conflict=path=>{if(!conflicts.includes(path))conflicts.push(path);return absent};
 function node(b,l,r,path){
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
 const payload=node(initial?absent:base,local,remote,'');
 if(conflicts.length)return {conflicts,payload:null};
 const merged={...payload};for(const k of serverOnly)if(has(remote,k))merged[k]=remote[k];return {conflicts:[],payload:merged};
}
function equivalent(a,b){const tidy=x=>Object.fromEntries(Object.entries(x||{}).filter(([k])=>!ignored.has(k)));return same(tidy(a),tidy(b))}
return {merge,equivalent,canonical};
});
