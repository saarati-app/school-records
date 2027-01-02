'use strict';
// TEST-only pure verifier for an already authorized, dedicated local folder.
// No filesystem, identity, web session, upload, or implicit file selection.
// File name is not authority: Orion can save a report as Unknown.xlsx.
const HEX=/^[a-f0-9]{64}$/, MAX=5*1024*1024, MAX_COUNT=50, MAX_AGE=15*60*1000;
const fail=()=>{throw Error('Local report pair requires review')};
const time=t=>Number.isSafeInteger(t)&&t>=0;
const validName=n=>typeof n==='string'&&n.length>0&&n.length<=220&&n!=='.'&&n!=='..'&&!/[\\/\0\u0001-\u001f\u007f]/.test(n);
function entry(v){
 if(!v||!validName(v.name)||!time(v.created)||!time(v.modified)||!Number.isSafeInteger(v.size)||v.size<1||v.size>MAX||!HEX.test(v.sha256))fail();
 return {name:v.name,created:v.created,modified:v.modified,size:v.size,sha256:v.sha256};
}
function snapshot(v){
 if(!v||v.mode!=='TEST'||!time(v.observedAt)||!Array.isArray(v.files)||v.files.length>MAX_COUNT)fail();
 const files=new Map();
 for(const raw of v.files){
  const f=entry(raw);
  if(files.has(f.name)||f.created>v.observedAt||f.modified>v.observedAt)fail();
  files.set(f.name,f);
 }
 return {observedAt:v.observedAt,files};
}
const same=(a,b)=>a&&b&&a.name===b.name&&a.created===b.created&&a.modified===b.modified&&a.size===b.size&&a.sha256===b.sha256;
function delta(base,observed){
 for(const [name,f] of base.files)if(!same(f,observed.files.get(name)))fail(); // do not accept overwrites/removals
 return [...observed.files.values()].filter(f=>!base.files.has(f.name));
}
function selectNew(before,afterFirst,afterSecond,{clickedAt,startedAt,now}={}){
 const a=snapshot(before),b=snapshot(afterFirst),c=snapshot(afterSecond);
 if(![clickedAt,startedAt,now].every(time)||clickedAt<startedAt||now<clickedAt||now-startedAt>MAX_AGE||
   a.observedAt<startedAt||a.observedAt>clickedAt||b.observedAt<clickedAt||
   c.observedAt-b.observedAt<500||c.observedAt>now)fail();
 const first=delta(a,b),second=delta(a,c);
 if(first.length!==1||second.length!==1||!same(first[0],second[0]))fail();
 const f=second[0];
 // Timestamp precision can be coarse but the file also must be absent from
 // the pre-click snapshot, unchanged between two post-click observations and
 // validated by the canonical decoder against the requested period/type.
 if(f.created<clickedAt-1000||f.modified<clickedAt-1000||!/[.]xlsx$/i.test(f.name))fail();
 return f;
}
async function verifiedBytes(file,read,digest){
 const f=entry(file),bytes=await read(f.name);
 if(!(bytes instanceof Uint8Array)||bytes.length!==f.size||await digest(bytes)!==f.sha256)fail();
 return bytes;
}
function readStage(stage,expected){
 if(!stage||stage.kind!==expected||typeof stage.key!=='string'||stage.key.length<1||stage.key.length>300||
 !time(stage.startedAt)||!time(stage.clickedAt)||!time(stage.now))fail();
 return selectNew(stage.before,stage.first,stage.second,stage);
}
async function selectSyntheticPair(att,perm,{registry,from,to,read,digest,decode}){
 if(typeof read!=='function'||typeof digest!=='function'||typeof decode!=='function'||!registry||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(from)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(to)||from>to)fail();
 if(att.startedAt!==perm.startedAt||att.key===perm.key||att.now>perm.clickedAt||perm.before.observedAt<att.second.observedAt)fail();
 const attendance=readStage(att,'attendance'),permissions=readStage(perm,'permissions');
 // Snapshot for second click must preserve first accepted file exactly.
 const afterAttendance=snapshot(att.second),beforePermission=snapshot(perm.before);
 if(afterAttendance.files.size!==beforePermission.files.size||[...afterAttendance.files].some(([name,file])=>!same(file,beforePermission.files.get(name))))fail();
 if(!same(attendance,beforePermission.files.get(attendance.name))||
 attendance.name===permissions.name||attendance.sha256===permissions.sha256)fail();
 const a=await verifiedBytes(attendance,read,digest),p=await verifiedBytes(permissions,read,digest);
 // Explicit canonical schema/type/date validation (TEST registry only); even
 // names without a date cannot reach an envelope without this validation.
 return await decode(a,p,registry,from,to);
}
module.exports={selectNew,selectSyntheticPair};
