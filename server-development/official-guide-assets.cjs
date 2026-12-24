'use strict';
// Serve only the pinned public Ministry originals from the release artifact.
// All paths are exact manifest keys; no path is resolved from client input.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const prefix='/hani-guides/';
function officialGuideAssets(root=path.join(__dirname,'..')){
 const result=Object.create(null),folder=path.join(root,'official-guides');
 const m=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
 if(m.schema!==1||!Array.isArray(m.documents)||!Array.isArray(m.unavailable)||m.documents.length>60)throw Error('Invalid official guide manifest');
 const realFolder=fs.realpathSync(folder),seen=new Set();
 for(const x of m.documents){
  if(!/^[a-z][a-z0-9-]{1,80}$/.test(x.id)||seen.has(x.id)||typeof x.title!=='string'||typeof x.edition!=='string'||typeof x.category!=='string'||!Number.isSafeInteger(x.pages)||x.pages<1||!Number.isSafeInteger(x.bytes)||x.bytes<5||x.bytes>50*1024*1024||!/^([a-f0-9]{64})$/.test(x.sha256))throw Error('Invalid official guide entry');
  const source=new URL(x.source),direct=source.origin==='https://www.moe.gov.sa'&&/^\/media\/uploads\/[a-f0-9]{2}\/[a-f0-9]{64}\.pdf$/.test(source.pathname)&&!source.search&&!source.hash,faq=source.href==='https://drive.usercontent.google.com/download?id=0B4OFca4LvOUGX20wSkxvVHI2SWM&export=download&confirm=t'&&x.sourceReference==='https://tawasul.moe.gov.sa/FAQ?search=%D8%B3%D8%B9';
  if(!direct&&!faq)throw Error('Unverified official guide source');
  const file=path.join(realFolder,x.id+'.pdf');if(fs.realpathSync(file)!==file)throw Error('Unexpected official guide path');
  const body=fs.readFileSync(file);if(body.subarray(0,5).toString()!=='%PDF-'||body.length!==x.bytes||createHash('sha256').update(body).digest('hex')!==x.sha256)throw Error('Official PDF integrity check failed: '+x.id);
  result[prefix+x.id+'.pdf']={type:'application/pdf',body};seen.add(x.id);
 }
 result[prefix+'manifest.json']={type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify(m))};
 return result;
}
module.exports={officialGuideAssets,prefix};
