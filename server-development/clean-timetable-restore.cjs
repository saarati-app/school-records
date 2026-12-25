'use strict';
// Controlled one-time restoration of ONLY a digest-approved layout from an
// authenticated pre-reset pg_dump table export. No SQL from the dump executes.
const {createHash}=require('node:crypto');
const {normalize}=require('./v5-timetable-reference.cjs');
const {canonical}=require('../v5-original/raw-central-sync-model.js');
const fail=code=>{throw Object.assign(Error(code),{restoreCode:code});};
const validDigest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const MAX_DUMP=24*1024*1024;
function unescapeCopy(v){
 if(v==='\\N')return null;
 return v.replace(/\\(?:([0-7]{1,3})|x([0-9a-fA-F]{1,2})|([\s\S]))/g,(_,oct,hex,ch)=>oct?String.fromCharCode(parseInt(oct,8)):hex?String.fromCharCode(parseInt(hex,16)):({b:'\b',f:'\f',n:'\n',r:'\r',t:'\t',v:'\v'}[ch]??ch));
}
function extractPayload(text,school){
 if(typeof text!=='string'||Buffer.byteLength(text)>MAX_DUMP||!school)fail('DUMP_INVALID');
 let columns=null,inside=false,seen=0,ended=false,payload;
 for(const line of text.split('\n')){
  if(!inside){
   if(line.startsWith('COPY ')){
    const m=line.match(/^COPY public\.hani_legacy_stage \(([a-z_, ]+)\) FROM stdin;$/);
    if(!m||seen++)fail('DUMP_INVALID');
    columns=m[1].split(',').map(k=>k.trim());if(new Set(columns).size!==columns.length||!columns.includes('school')||!columns.includes('payload'))fail('DUMP_INVALID');
    inside=true;
   }
   continue;
  }
  if(line==='\\.'){ended=true;inside=false;continue;}
  const cells=line.split('\t');
  if(cells.length!==columns.length)fail('DUMP_INVALID');
  if(unescapeCopy(cells[columns.indexOf('school')])!==school)continue;
  if(payload!==undefined)fail('DUMP_INVALID');
  try{payload=JSON.parse(unescapeCopy(cells[columns.indexOf('payload')]));}catch{fail('DUMP_INVALID');}
 }
 if(inside||seen!==1||!ended||!payload||typeof payload!=='object')fail('SOURCE_MISSING');
 return payload;
}
function layoutDigest(layout){return createHash('sha256').update(canonical(layout)).digest('hex');}
function selectLayout(payload,expected){
 if(!validDigest(expected))fail('DIGEST_INVALID');
 for(const source of [payload?.v5ApprovedTimetableReference?.reference,payload?.v5TimetableReference]){
  if(!source)continue;
  try{
   const {assignments,originalPdf,...candidate}=source;
   const {assignments:empty,originalPdf:removed,...normalized}=normalize({...candidate,assignments:[]},[]);
   if(layoutDigest(normalized)===expected)return {...normalized,assignments:[]};
  }catch{}
 }
 fail('SOURCE_MISMATCH');
}
async function apply(pool,{text,expected,owner,school}){
 const payload=extractPayload(text,school),reference=selectLayout(payload,expected);
 const actor={id:owner},stage=require('./legacy-stage.cjs').open(pool,{numbering:true});
 const check=(await pool.query("SELECT 1 FROM hani_sign_accounts WHERE id=$1 AND school=$2 AND role='manager' AND active=true",[owner,school])).rowCount;
 if(check!==1)fail('OWNER_INVALID');
 const current=await stage.timetableReference(actor,true);
 if(current.reference||current.approvedEffective)return 'SKIPPED_EXISTING';
 // No existing reference is a necessary but insufficient check: the service
 // transaction also rejects canonical rows and rechecks the stage revision.
 try{
  const saved=await stage.saveTimetableReference(actor,{expectedAccount:owner,revision:current.revision,initializeOnly:true,reference});
  const {assignments,originalPdf,...layout}=saved.reference;
  if(assignments.length||layoutDigest(layout)!==expected)fail('VERIFY_FAILED');
  return 'RESTORED_LAYOUT_ONLY';
 }catch(e){if(e.restoreCode)throw e;if(e.status===409)return 'SKIPPED_CHANGED_OR_EXISTING';fail('SAVE_FAILED');}
}
async function cli(){
 const [expected,oid,expectedGeneration]=process.argv.slice(2);const owner=process.env.HANI_PROJECT_OWNER_ACCOUNT,school=process.env.HANI_PROJECT_OWNER_SCHOOL,generation=process.env.HANI_CLEAN_GENERATION;
 if(!validDigest(expected)||!/^[1-9][0-9]*$/.test(oid||'')||process.env.HANI_CLEAN_APPLICATION!=='1'||!/^[a-f0-9]{40}$/.test(generation||'')||generation!==expectedGeneration||!owner||owner.startsWith('acceptance-')||school!=='hani-acceptance-synthetic')fail('RUNTIME_INVALID');
 const db=new URL(process.env.HANI_DATABASE_URL);if(db.pathname!=='/hani_acceptance')fail('RUNTIME_INVALID');
 const parts=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;if(size>MAX_DUMP)fail('DUMP_INVALID');parts.push(chunk);}
 const {Pool}=require('pg'),pool=new Pool({connectionString:db.href,max:2});
 try{
  const actual=(await pool.query("SELECT oid::text AS oid FROM pg_database WHERE datname=current_database()")).rows[0]?.oid;
  if(actual!==oid)fail('RUNTIME_INVALID');
  const result=await apply(pool,{text:Buffer.concat(parts).toString('utf8'),expected,owner,school});
  process.stdout.write('HANI_TIMETABLE_'+result+'\n');
 }finally{await pool.end();}
}
if(require.main===module)cli().catch(e=>{console.error('HANI_TIMETABLE_RESTORE_REFUSED_'+(e.restoreCode||'PRIVATE_ERROR'));process.exitCode=1;});
module.exports={extractPayload,layoutDigest,selectLayout,apply};
