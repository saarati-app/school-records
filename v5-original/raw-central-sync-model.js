'use strict';
(function(factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else window.HaniRawSyncModel=api})(function(){
const absent=Symbol('missing'),has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const canonical=v=>v===absent?'#missing':Array.isArray(v)?'['+v.map(canonical).join(',')+']':plain(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const same=(a,b)=>canonical(a)===canonical(b);
const civilOf=row=>String(row?.civilId??row?.nationalId??row?.nid??row?.civil??row?.idn??'').trim().replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
// Match for conflict detection only. A normalized name is NEVER an account key.
const nameOf=row=>String(row?.name||'').normalize('NFKC').replace(/[\p{Cf}\u0640\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/gu,'').trim().replace(/\s+/g,' ');
function identityIssues(local,remote){
 const lm=idMap(local?.staff),rm=idMap(remote?.staff);
 if(!lm||!rm)return [{type:'invalid',ids:[]}];
 const groups=new Map();
 for(const row of [...local.staff,...remote.staff]){
  for(const key of [nameOf(row)&&'name:'+nameOf(row),civilOf(row)&&'civil:'+civilOf(row)].filter(Boolean)){
   if(!groups.has(key))groups.set(key,new Set());groups.get(key).add(String(row.id));
  }
 }
 const out=[],seen=new Set();
 for(const ids of groups.values()){if(ids.size<2)continue;const sorted=[...ids].sort(),key=JSON.stringify(sorted);if(!seen.has(key)){seen.add(key);out.push({type:'identity',ids:sorted})}}
 return out;
}
const ignored=new Set(['dirty','lastSync','lastAttempt','bridge27']);
const serverOnly=new Set(['v5TimetableReference','v5ApprovedTimetableReference','v5LegacyAssignmentImport','v5TeacherSettings','rawRetiredStaff2026','ownerPendingAbsences2026','rawSyncRecovery2026']);
const emptyRef=v=>v==null||v===''||typeof v==='object'&&Object.values(v).every(emptyRef);
function staffRef(node,id,root=true){
 if(node===null||typeof node!=='object')return ['string','number'].includes(typeof node)&&String(node)===id;
 if(Array.isArray(node))return node.some(v=>staffRef(v,id,false));
 return Object.entries(node).some(([k,v])=>!(root&&['staff','rawRemovalAudit2026','rawRetiredStaff2026','ownerPendingAbsences2026','rawSyncRecovery2026','lastSync','lastAttempt'].includes(k))&&((k===id&&!emptyRef(v))||staffRef(v,id,false)));
}
// Retirement is not record deletion. Only current assignment maps and the
// draft timetable lose the exact retired identity. Archived records, approved
// timetable editions, historical schedules, and every other teacher stay intact.
function retireProjection(snapshot,id,account){
 if(!plain(snapshot))return {payload:snapshot,vacancies:[],formerAssignments:[]};
 id=String(id);const ids=new Set([id,...(account==null?[]:[String(account)])]),matches=v=>v!=null&&ids.has(String(v));
 const payload={...snapshot},vacancies=[],formerAssignments=[];
 const profile=(snapshot.staff||[]).find(p=>String(p.id)===id);
 for(const role of profile?.roles||[])if(typeof role==='string'&&role.trim()&&role.trim()!=='معلم')vacancies.push({kind:'duty',role});
 const days=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'];
 function stripMap(map,scope,kind){
  if(!plain(map))return map;const out={...map};
  for(const k of Object.keys(map))if(matches(k)){
   formerAssignments.push({scope,kind,key:k,value:map[k]});delete out[k];
   if(kind==='plan'&&Array.isArray(map[k]))for(const [di,row] of map[k].entries())if(Array.isArray(row))for(const [pi,slot] of row.entries())if(slot&&typeof slot==='object'&&slot.subject){
    const grades=Array.isArray(slot.grades)?slot.grades:[slot.grade].filter(x=>x!=null);
    for(const grade of grades.length?grades:[null])vacancies.push({kind:'lesson',scope,weekday:di,day:days[di]||String(di),period:pi+1,grade,subject:String(slot.subject)});
   }
   if(kind==='subject'&&plain(map[k]))for(const [subject,grades] of Object.entries(map[k]))if(Array.isArray(grades))for(const grade of grades)vacancies.push({kind:'assignment',scope,grade,subject});
  }
  return out;
 }
 function stripScope(input,scope){
  const out={...input};
  if(Object.hasOwn(out,'plans'))out.plans=stripMap(out.plans,scope,'plan');
  if(plain(out.schedule20)){out.schedule20={...out.schedule20};for(const [key,entry] of Object.entries(out.schedule20))if(plain(entry)&&plain(entry.assign))out.schedule20[key]={...entry,assign:stripMap(entry.assign,scope+':'+key,'subject')};}
  if(plain(out.v5TeacherSettings))out.v5TeacherSettings=stripMap(out.v5TeacherSettings,scope,'profilesettings');
  if(plain(out.deliveryPaused43))out.deliveryPaused43=stripMap(out.deliveryPaused43,scope,'deliveryflag');
  return out;
 }
 Object.assign(payload,stripScope(snapshot,'current'));
 if(plain(snapshot.semStore12)){payload.semStore12={...snapshot.semStore12};for(const [key,entry] of Object.entries(snapshot.semStore12))if(plain(entry))payload.semStore12[key]=stripScope(entry,'semester:'+key);}
 const ref=snapshot.v5TimetableReference;
 if(plain(ref)&&Array.isArray(ref.assignments)){
  const removed=ref.assignments.filter(a=>matches(a?.account));
  if(removed.length){formerAssignments.push({scope:'draft-timetable',kind:'assignments',value:removed});
   payload.v5TimetableReference={...ref,assignments:ref.assignments.filter(a=>!matches(a?.account))};
   for(const assignment of removed){const group=ref.grades?.find(g=>g.grade===assignment.grade),subject=ref.subjects?.[assignment.key]?.name||assignment.key;let found=false;
    if(Array.isArray(group?.lessons))for(const [di,row] of group.lessons.entries())if(Array.isArray(row))for(const [slot,key] of row.entries())if(key===assignment.key){found=true;const p=ref.periods?.[slot];vacancies.push({kind:'lesson',scope:'draft-timetable',weekday:di,day:ref.days?.[di]||days[di]||String(di),period:p?.period??slot+1,grade:assignment.grade,subject,subjectKey:assignment.key});}
    if(!found)vacancies.push({kind:'assignment',scope:'draft-timetable',grade:assignment.grade,subject,subjectKey:assignment.key});
   }
  }
 }
 if(Array.isArray(payload.staff))payload.staff=payload.staff.filter(p=>String(p.id)!==id);
 const unique=new Map(vacancies.map(x=>[canonical(x),x]));return {payload,vacancies:[...unique.values()],formerAssignments};
}
// References in records from before retirement remain readable. Reject only
// new record references to a retired identity, including stale-device creates.
const historicalKinds=['events','late','letters','meetings','duties','entries13','surveys12','tests12','improve12'];
function retiredRecordRefs(snapshot,id,account){
 const target=new Set([String(id),...(account==null?[]:[String(account)])]),refs=new Set();
 const scopes=[snapshot,...Object.values(snapshot?.semStore12||{}),...(Array.isArray(snapshot?.archives)?snapshot.archives:[])];
 for(const scope of scopes)for(const kind of historicalKinds){if(!Array.isArray(scope?.[kind]))continue;for(const [i,row] of scope[kind].entries())if([...target].some(t=>staffRef(row,t,false)))refs.add(kind+':'+String(row?.id??canonical(row))); }
 return refs;
}
function projectRetired(base,local,remote,rosterBase){
 const retired=Array.isArray(remote?.rawRetiredStaff2026)?remote.rawRetiredStaff2026:[];
 if(!retired.length||!Array.isArray(local?.staff))return {local,issues:[]};
 const archive=new Map(retired.map(x=>[x.id,x])),prior=new Map((rosterBase??base?.staff??[]).map(x=>[String(x.id),x])),issues=[];
 const staff=local.staff.filter(row=>{
  const id=String(row.id),a=archive.get(id);if(!a)return true;
  // A server-confirmed retirement removes an acknowledged identity even
  // with historical records. Keep a conflicting edited profile for review.
  // Local history remains untouched; no silent deletion of offline records.
  if(same(row,a.profile)||same(row,a.deviceProfile)||same(row,prior.get(id)))return false;
  issues.push({type:'retired',ids:[id]});return true;
 });
 let projected={...local,staff,rawRetiredStaff2026:retired};for(const a of retired){if(!staff.some(row=>String(row.id)===a.id))projected=retireProjection(projected,a.id,a.account).payload;const central=retiredRecordRefs(remote,a.id,a.account);if([...retiredRecordRefs(local,a.id,a.account)].some(x=>!central.has(x))&&!issues.some(x=>x.ids.includes(a.id)))issues.push({type:'retired',ids:[a.id]});}return {local:projected,issues};
}

const initialDefaults={school:'مدرستي',director:'مدير المدرسة',year:'١٤٤٨',serial:1};
function idMap(a){if(!Array.isArray(a)||a.some(x=>!plain(x)||!['string','number'].includes(typeof x.id)||String(x.id).trim()===''))return null;const m=new Map(a.map(x=>[String(x.id),x]));return m.size===a.length?m:null}
// Raw V5 represents the selected semester in root fields, and the other
// semester under semStore12. A switch does not delete records. Align the three
// snapshots to one selected representation before the normal ID-based merge.
// Never infer a semester from a record date/title/period or silently combine
// an ambiguous duplicate current-semester bucket.
const semesterFields=['events','late','letters','meetings','duties','plans','serial','evidence12','surveys12','tests12','improve12'];
const semesterOf=x=>Number(x?.sem12)===2?2:1;
function alignSemester(x,target){
 if(!plain(x)||semesterOf(x)===target)return x;
 const from=semesterOf(x),store=x.semStore12??{};
 if(!plain(store)||has(store,from)||has(store,target)&&!plain(store[target]))return null;
 const previous=store[target]||{},active={};
 for(const key of semesterFields)if(has(x,key))active[key]=x[key];
 const nextStore={...store,[from]:active};delete nextStore[target];
 const result={...x,sem12:target,semStore12:nextStore};
 for(const key of semesterFields)result[key]=has(previous,key)?previous[key]:key==='serial'?1:['plans','evidence12'].includes(key)?{}:[];
 return result;
}
function merge(base,local,remote,rosterBase=null){
 const beforeLocal=semesterOf(local),beforeRemote=semesterOf(remote),beforeBase=semesterOf(base);
 const aligned=beforeLocal!==beforeRemote||base!==null&&beforeBase!==beforeLocal;
 if(aligned){const target=base!==null&&beforeLocal!==beforeBase&&beforeRemote===beforeBase?beforeLocal:beforeRemote;
  const b=base===null?null:alignSemester(base,target),l=alignSemester(local,target),r=alignSemester(remote,target);
  if(base!==null&&!b||!l||!r)return {conflicts:['semStore12'],payload:null,details:[]};
  base=b;local=l;remote=r;
 }
 const projection=projectRetired(base,local,remote,rosterBase);local=projection.local;if(projection.issues.length)return {conflicts:projection.issues.map(x=>'staff.retired['+x.ids[0]+']'),payload:null};
 const first=base===null,conflicts=[],details=[];const conflict=(path,l=absent,r=absent,tokens=[])=>{if(!conflicts.includes(path)){conflicts.push(path);if(tokens.length)details.push({path,tokens,local:pack(l),remote:pack(r)})}return absent};
 function node(b,l,r,path,tokens=[]){
  const initial=first&&!(rosterBase!==null&&(path==='staff'||path.startsWith('staff[')));
  if(first&&rosterBase!==null&&path==='staff')b=rosterBase;
  const key=path.split('.').at(-1);
  if(path&&!path.includes('.')&&ignored.has(key))return l===absent?r:l;
  if(path==='rawRetiredStaff2026'||path==='ownerPendingAbsences2026'||path==='rawSyncRecovery2026')return r;
  if(path&&!path.includes('.')&&serverOnly.has(key))return r===absent?l:r;
  if(same(l,r))return l;
  // These arrays are sets, not timetable period order. A mere ordering difference is not a conflict.
  const setField=/^(?:staff\[[^\]]+\]|record)\.(?:roles|subjects)$/.test(path)||path.startsWith('schedule20.')&&tokens.includes('assign');
  if(setField&&Array.isArray(l)&&Array.isArray(r)&&[...l,...r].every(x=>typeof x==='string'||typeof x==='number')&&same([...l].sort((a,b)=>canonical(a).localeCompare(canonical(b))),[...r].sort((a,b)=>canonical(a).localeCompare(canonical(b)))))return r;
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
    const v=node(has(bs,k)?bs[k]:absent,has(l,k)?l[k]:absent,has(r,k)?r[k]:absent,path?path+'.'+k:k,[...tokens,k]);if(v!==absent)result[k]=v;
   }return result;
  }
  if(Array.isArray(l)&&Array.isArray(r)&&(initial||b===absent||Array.isArray(b))){
   const lm=idMap(l),rm=idMap(r),bm=Array.isArray(b)?idMap(b):new Map();if(!lm||!rm||!bm)return conflict(path,l,r,tokens);
   const out=[];for(const id of new Set([...rm.keys(),...lm.keys(),...bm.keys()])){
    const v=node(bm.get(id)??absent,lm.get(id)??absent,rm.get(id)??absent,path+'['+id+']',[...tokens,{id}]);if(v!==absent)out.push(v);
   }
   // Two IDs for the same teacher require a person to resolve, never guess a binding.
   if(path==='staff'&&identityIssues({staff:out},{staff:out}).length)return conflict('staff.identity');
   return out;
  }
  return conflict(path||'snapshot',l,r,tokens);
 }
 const payload=node(first?absent:base,local,remote,'');
 if(!conflicts.length&&Array.isArray(payload?.staff)&&identityIssues(payload,payload).length)conflict('staff.identity');
 if(conflicts.length)return {conflicts,payload:null,details:aligned?details.filter(x=>x.tokens?.[0]==='staff'||x.tokens?.[0]==='schedule20'):details};
 let merged={...payload};for(const k of serverOnly)if(has(remote,k))merged[k]=remote[k];for(const a of remote?.rawRetiredStaff2026||[])merged=retireProjection(merged,a.id,a.account).payload;return {conflicts:[],payload:merged};
}
// During a root conflict, reconcile independent staff by stable ID. Never synthesize an
// identity from a name, merge ambiguous rows, delete an acknowledged row, or touch other roots.
function partialRosterMerge(base,local,remote,priorRosterBase=null){
 const originalLocal=local,projection=projectRetired(base,local,remote,priorRosterBase);local=projection.local;
 const baseline=priorRosterBase??base?.staff??[],bm=idMap(baseline),lm=idMap(local?.staff),rm=idMap(remote?.staff);
 const issues=identityIssues(local,remote).concat(projection.issues);
 if(!bm||!lm||!rm)return {local,remote,rosterBase:baseline,changed:false,issues};
 const blocked=new Set([...issues.flatMap(x=>x.ids),...(remote?.rawRetiredStaff2026||[]).map(x=>x.id)]),nextL=new Map(lm),nextR=new Map(rm),nextBase=new Map(bm);
 for(const id of new Set([...lm.keys(),...rm.keys()])){
  const l=lm.get(id),r=rm.get(id),b=bm.get(id);
  if(blocked.has(id)){if(!l&&r&&!b&&issues.some(x=>x.type==='identity'&&x.ids.includes(id))&&!(remote?.rawRetiredStaff2026||[]).some(x=>x.id===id)){nextL.set(id,r);nextBase.set(id,r);}continue;}
  let shared;
  if(l&&r){
   // Same immutable ID: three-way merge only when every changed field is compatible.
   if(same(l,r))shared=l;
   else {
    const m=merge(b?{record:b}:null,{record:l},{record:r});
    if(m.conflicts.length){issues.push({type:'fields',ids:[id],fields:m.conflicts.map(v=>v.replace(/^record\.?/,''))});continue}
    shared=m.payload.record;
   }
  }else if(!b){shared=l||r;if(!nameOf(shared))continue}
  else continue; // deletion/retirement is handled by the explicit, guarded deletion flow.
  if(!shared||String(shared.id)!==id)continue;
  // A name/identity edit could collide with a different record after merging disjoint fields.
  const candidateL=[...nextL.values()].filter(x=>String(x.id)!==id).concat(shared),
   candidateR=[...nextR.values()].filter(x=>String(x.id)!==id).concat(shared);
  const collisions=identityIssues({staff:candidateL},{staff:candidateR}).filter(x=>x.ids.includes(id));
  if(collisions.length){issues.push(...collisions);continue}
  nextL.set(id,shared);nextR.set(id,shared);nextBase.set(id,shared);
 }
 const lStaff=[...nextL.values()],rStaff=[...nextR.values()];
 const lc=!same(originalLocal.staff,lStaff)||!same(originalLocal.rawRetiredStaff2026,local.rawRetiredStaff2026),rc=!same(remote.staff,rStaff);
 return {local:lc?{...local,staff:lStaff}:originalLocal,remote:rc?{...remote,staff:rStaff}:remote,
  rosterBase:[...nextBase.values()],changed:lc||rc,issues};
}
function equivalent(a,b){const tidy=x=>Object.fromEntries(Object.entries(x||{}).filter(([k])=>!ignored.has(k)));return same(tidy(a),tidy(b))}
// Local-only read-only conflict descriptions. Do not expose raw values, credentials,
// or record identifiers in the banner; identity resolution uses immutable IDs elsewhere.
function describeConflicts(paths,local,remote){
 const categories={staff:'المعلمون',students:'الطلاب',events:'غياب المعلمين والانتظار',meetings:'الاجتماعات واللجان',duties:'التكليفات',letters:'الخطابات',records:'السجلات',schedule20:'توزيع المواد',plans:'الجداول المدرسية',adminPlanner2026:'المواعيد والمتابعات',school:'بيانات المدرسة',settings:'الإعدادات',serial:'ترقيم السجلات'};
 const fields={name:'الاسم',date:'التاريخ',title:'العنوان',note:'الملاحظات',notes:'الملاحظات',roles:'المهام',subject:'المادة',subjects:'المواد',body:'محتوى المستند',number:'الرقم',people:'الأعضاء',agenda:'المحاور',decisions:'القرارات',status:'الحالة',identity:'هوية المعلم'};
 const groups=new Map();
 for(const path of paths||[]){if(typeof path!=='string')continue;const parsed=/^([a-zA-Z0-9_-]+)(?:\[([^\]]+)\])?(?:\.(.*))?$/.exec(path);let root=parsed?.[1]||'snapshot',id=parsed?.[2]||'',field=parsed?.[3]?.split('.')[0]||'',key=root+'|'+id;
  if(!groups.has(key)){const l=id&&Array.isArray(local?.[root])?local[root].find(x=>String(x.id)===id):null,r=id&&Array.isArray(remote?.[root])?remote[root].find(x=>String(x.id)===id):null,row=l||r,allowed=v=>typeof v==='string'?v.trim().slice(0,90):'';
   const subject=allowed(row?.title)||allowed(row?.name)||allowed(row?.subject),date=allowed(row?.date)||allowed(row?.from),num=Number.isSafeInteger(row?.number)?'رقم '+String(row.number):'';
   groups.set(key,{category:categories[root]||'سجلات أو بيانات أخرى',record:[subject,date,num].filter(Boolean).join(' — '),fields:[],localPresent:!!l,remotePresent:!!r});
  }
  const item=groups.get(key),label=fields[field]||'بيانات السجل';if(!item.fields.includes(label))item.fields.push(label);
 }
 return [...groups.values()];
}

// A conflict choice is limited to the exact same teacher's non-identity role/subject
// fields or a precise schedule20 subpath. Never resolve identity/deletion by name.
const pack=v=>v===absent?{present:false}:{present:true,value:v};
const safeKey=k=>typeof k==='string'&&k.length>0&&k.length<=128&&!['__proto__','prototype','constructor'].includes(k)&&!/[\p{Cc}]/u.test(k);
function allowedChoice(tokens){
 if(!Array.isArray(tokens)||tokens.length<1||tokens.length>12)return false;if(tokens.length===1)return tokens[0]==='schedule20';
 if(tokens[0]==='staff')return tokens.length===3&&plain(tokens[1])&&Object.keys(tokens[1]).length===1&&safeKey(tokens[1].id)&&['roles','subject','subjects'].includes(tokens[2]);
 return tokens[0]==='schedule20'&&tokens.slice(1).every(safeKey);
}
function choiceValue(tokens,value){
 if(!plain(value)||typeof value.present!=='boolean'||Object.keys(value).some(k=>!['present','value'].includes(k)))return false;
 if(!value.present)return !Object.hasOwn(value,'value');
 if(!Object.hasOwn(value,'value'))return false;
 if(tokens[0]==='staff'){const str=v=>typeof v==='string'&&v.length<=200;return tokens[2]==='subject'?str(value.value):Array.isArray(value.value)&&value.value.length<=50&&value.value.every(str);}
 const json=JSON.stringify(value.value);return typeof json==='string'&&json.length<=100000;
}
function pathValue(snapshot,tokens){
 if(!allowedChoice(tokens))throw Error('Unsupported conflict field');
 let value=snapshot;
 for(const t of tokens){if(typeof t==='string'){if(!plain(value)||!has(value,t))return {present:false};value=value[t];}else {const rows=Array.isArray(value)?value.filter(x=>String(x?.id)===t.id):[];if(rows.length!==1)return {present:false};value=rows[0]}}
 return pack(value)
}
function applyChoice(snapshot,items,side){
 if(!['local','remote'].includes(side)||!Array.isArray(items)||!items.length||items.length>100)throw Error('Invalid conflict choice');
 const copy=JSON.parse(JSON.stringify(snapshot));const seen=new Set();
 for(const item of items){const tokens=item.tokens;if(!allowedChoice(tokens)||tokens.length===1&&side!=='remote'||!choiceValue(tokens,item.local)||!choiceValue(tokens,item.remote)||same(item.local,item.remote)||seen.has(canonical(tokens)))throw Error('Invalid conflict field');seen.add(canonical(tokens));let parent=copy;
  for(const t of tokens.slice(0,-1)){if(typeof t==='string'){if(!plain(parent)||!has(parent,t))throw Error('Conflict path changed');parent=parent[t];}else{const rows=Array.isArray(parent)?parent.filter(x=>String(x?.id)===t.id):[];if(rows.length!==1)throw Error('Conflict identity changed');parent=rows[0];}}
  const key=tokens.at(-1),next=item[side];if(!plain(parent)||!safeKey(key))throw Error('Invalid conflict parent');if(next.present)parent[key]=JSON.parse(JSON.stringify(next.value));else delete parent[key];
 }
 return copy;
}
function holdDiff(local,remote){
 const fields=[];function compare(l,r,tokens){if(same(l,r))return;if(tokens.length>=12){fields.push({tokens,local:pack(l)});return}
 if(plain(l)&&plain(r)){for(const key of new Set([...Object.keys(l),...Object.keys(r)])){if(!safeKey(key))throw Error('Unsupported local field');compare(has(l,key)?l[key]:absent,has(r,key)?r[key]:absent,[...tokens,key])}return}
 if(Array.isArray(l)&&Array.isArray(r)){const lm=idMap(l),rm=idMap(r);if(lm&&rm){for(const id of new Set([...lm.keys(),...rm.keys()])){if(!safeKey(id))throw Error('Unsupported local record identifier');compare(lm.has(id)?lm.get(id):absent,rm.has(id)?rm.get(id):absent,[...tokens,{id}])}return}}
 fields.push({tokens,local:pack(l)});
 }
 for(const key of new Set([...Object.keys(local||{}),...Object.keys(remote||{})])){if(ignored.has(key)||serverOnly.has(key))continue;if(!safeKey(key))throw Error('Unsupported local field');compare(has(local||{},key)?local[key]:absent,has(remote||{},key)?remote[key]:absent,[key]);}
 return fields.sort((a,b)=>canonical(a.tokens).localeCompare(canonical(b.tokens)));
}
function validHoldFields(fields){const validTokens=t=>Array.isArray(t)&&t.length>=1&&t.length<=12&&safeKey(t[0])&&!ignored.has(t[0])&&!serverOnly.has(t[0])&&t.slice(1).every(x=>safeKey(x)||plain(x)&&Object.keys(x).length===1&&safeKey(x.id));return Array.isArray(fields)&&fields.length>0&&fields.length<=500&&new Set(fields.map(x=>canonical(x?.tokens))).size===fields.length&&fields.every(x=>plain(x)&&validTokens(x.tokens)&&plain(x.local)&&typeof x.local.present==='boolean'&&(x.local.present?has(x.local,'value'):!has(x.local,'value')));}
function partialStudents(base,local,remote){if(!base||!Array.isArray(base.students)||!Array.isArray(local.students)||!Array.isArray(remote.students))return null;const b=idMap(base.students),l=idMap(local.students),r=idMap(remote.students);if(!b||!l||!r||[...b.keys()].some(id=>!l.has(id)||!r.has(id)))return null;const merged=merge({students:base.students},{students:local.students},{students:remote.students});return merged.payload?.students||null;}
return {holdDiff,validHoldFields,partialStudents,allowedChoice,choiceValue,pathValue,applyChoice,merge,partialRosterMerge,identityIssues,equivalent,canonical,retireProjection,retiredRecordRefs,describeConflicts};
});
