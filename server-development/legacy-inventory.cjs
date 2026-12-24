'use strict';
const {createHash}=require('node:crypto');
// Bound full owner snapshots separately from document uploads. Preserve the
// reference PDF and recovery copies without the obsolete 2 MB aggregate cap.
const SNAPSHOT_MAX_BYTES=8*1024*1024,SNAPSHOT_REQUEST_MAX_BYTES=SNAPSHOT_MAX_BYTES+64*1024;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'}
function inventory(payload){if(!payload||payload.schema!==1||!Array.isArray(payload.staff)||!Array.isArray(payload.events))fail(400,'Invalid legacy snapshot schema');const raw=JSON.stringify(payload);if(Buffer.byteLength(raw)>SNAPSHOT_MAX_BYTES)fail(413,'Snapshot too large');const groups={};for(const key of ['staff','events']){const rows=payload[key],seen=new Set();let missing=0,duplicate=0;for(const row of rows){if(!row||typeof row!=='object'||Array.isArray(row))fail(400,'Invalid legacy row');const id=row.id;if(typeof id!=='string'&&typeof id!=='number'||String(id).trim()===''){missing++;continue}const k=String(id);if(seen.has(k))duplicate++;seen.add(k)}groups[key]={count:rows.length,missing,duplicate}}return {sha256:createHash('sha256').update(canonical(payload)).digest('hex'),groups,otherArrays:Object.keys(payload).filter(k=>!['staff','events'].includes(k)&&Array.isArray(payload[k])).sort().map(k=>({key:k,count:payload[k].length})),requiresReview:true,canImport:false}}
module.exports={inventory,SNAPSHOT_MAX_BYTES,SNAPSHOT_REQUEST_MAX_BYTES};
