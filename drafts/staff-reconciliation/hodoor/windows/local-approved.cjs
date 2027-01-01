'use strict';
// Native-only candidate: read originals locally, use the DPAPI registry and
// return just a canonical coded envelope. No network or browser credentials.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {envelope}=require('../server/coded-pair-transport.cjs');
const {interpreter}=require('../server/python-runtime.cjs');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function folder(){
 if(process.platform!=='win32'||!process.env.LOCALAPPDATA)throw Error('Windows protected folder required');
 const root=path.join(process.env.LOCALAPPDATA,'Hani-Hodoor-Review','Protected');
 const info=fs.lstatSync(root,{throwIfNoEntry:false});
 if(!info?.isDirectory()||info.isSymbolicLink()||fs.realpathSync(root).toLowerCase()!==root.toLowerCase())throw Error('Provision protected local registry first');
 return root;
}
function invoke(action,body){
 // Inputs passed on stdin only; no shell, no arguments with identifiers.
 return JSON.parse(execFileSync(interpreter(),['-I','-B',path.join(__dirname,'../server/pair.py'),folder(),action],{
  input:JSON.stringify(body),encoding:'utf8',timeout:45000,windowsHide:true,maxBuffer:24*1024*1024,stdio:['pipe','pipe','pipe']
 }));
}
function origin(value){
 if(typeof value!=='string')throw Error('Approved destination required');
 const u=new URL(value);
 if(u.protocol!=='https:'||u.origin!==value||u.username||u.password)throw Error('Approved HTTPS destination required');
 return u.origin;
}
function localBindings(destination,run=invoke){
 const verified=origin(destination),{registry,bindings}=run('approved-status',{});
 if(!hex(registry)||!Array.isArray(bindings)||!bindings.length||bindings.length>1000||bindings.some(x=>!x||!['account,code','account,code,kind'].includes(Object.keys(x).sort().join())||Object.hasOwn(x,'kind')&&x.kind!=='manager-self'||!Number.isSafeInteger(x.code)||x.code<1||typeof x.account!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(x.account)||/^\d{10}$/.test(x.account))||bindings.filter(x=>x.kind==='manager-self').length>1||new Set(bindings.map(x=>x.code)).size!==bindings.length||new Set(bindings.map(x=>x.account)).size!==bindings.length)throw Error('Verified registry required');
 return {ready:true,mode:'approved-coded',origin:verified,registry,codes:bindings.map(x=>x.code),bindings};
}
function ready(destination,run=invoke){const {bindings,...status}=localBindings(destination,run);return status}
function stableFile(filename){
 const before=fs.lstatSync(filename);
 if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1||before.size>5242880||before.size<1)throw Error('Unexpected source');
 const fd=fs.openSync(filename,'r');
 try{
  const opened=fs.fstatSync(fd),data=fs.readFileSync(fd),after=fs.fstatSync(fd);
  if(opened.ino!==before.ino||opened.dev!==before.dev||opened.size!==before.size||opened.mtimeMs!==before.mtimeMs||after.mtimeMs!==opened.mtimeMs||after.size!==data.length)throw Error('Source changed');
  return data.toString('base64');
 }finally{fs.closeSync(fd)}
}
function ingest(req,destination,run=invoke,read=stableFile){
 const status=ready(destination,run);
 if(!req||!['action,attendance,from,permissions,to','action,attendance,from,observedAt,permissions,to'].includes(Object.keys(req).sort().join())||req.action!=='import')throw Error('Invalid pair request');
 const receipt=run('approved-receive',{attendance:read(req.attendance),permissions:read(req.permissions),from:req.from,to:req.to});
 if(!hex(receipt?.id))throw Error('Local receipt required');
 const observedAt=req.observedAt;if(observedAt!==undefined&&(!Number.isFinite(Date.parse(observedAt))||Date.parse(observedAt)>Date.now()+5000||Date.now()-Date.parse(observedAt)>20*60000))throw Error('Unverified capture time');
 return readReceipt(receipt.id,destination,run,status,observedAt);
}
// Manual file selection is performed locally. The browser may request only
// an explicit protected receipt, never an arbitrary path or original file.
function readReceipt(receipt,destination,run=invoke,status=ready(destination,run),observedAt){
 if(!hex(receipt))throw Error('Local receipt required');
 const pair=run('approved-read',{receipt});
 if(pair?.id!==receipt)throw Error('Local receipt mismatch');
 const after=ready(destination,run);
 if(after.registry!==status.registry||JSON.stringify(after.codes)!==JSON.stringify(status.codes))throw Error('Registry changed during import');
 const coded=envelope(observedAt?{...pair,observedAt}:pair,status.registry);
 // Native messaging response has a strict practical size bound.
 // A larger report needs a shorter period, not truncation or raw upload.
 const result={ok:true,mode:'approved-coded',origin:status.origin,envelope:coded};
 if(Buffer.byteLength(JSON.stringify(result))>750000)throw Error('Narrow report period');
 return result;
}
module.exports={folder,invoke,origin,ready,localBindings,ingest,readReceipt};
