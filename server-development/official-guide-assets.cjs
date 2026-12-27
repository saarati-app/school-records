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
  result[prefix+x.id+'.pdf']={type:'application/pdf',body,publicGuide:Object.freeze({id:x.id,pages:x.pages,sha256:x.sha256})};seen.add(x.id);
 }
 result[prefix+'manifest.json']={type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify(m))};
 return result;
}

// Public guide page previews use Poppler rather than relying on mobile PDF
// canvas transforms. Only the already-pinned original PDF buffer is passed on
// stdin. No untrusted path, filename or external network request is executed.
const {spawn}=require('node:child_process');
const cache=new Map(),pending=new Map(),queue=[];
const parallel=2,maxQueue=8,maxCache=12,maxBytes=4*1024*1024;let running=0;
function problem(status,message){return Object.assign(Error(message),{status})}
function poppler(body,page){return new Promise((resolve,reject)=>{
 const args=['-f',String(page),'-l',String(page),'-scale-to','1400','-png','-singlefile','-'];
 const proc=spawn('pdftoppm',args,{stdio:['pipe','pipe','ignore']});let chunks=[],len=0,settled=false;
 const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value)};
 const timer=setTimeout(()=>{proc.kill('SIGKILL');finish(problem(503,'Guide page renderer busy'))},15000);
 proc.on('error',()=>finish(problem(503,'Guide page renderer unavailable')));
 proc.stdin.on('error',()=>{});
 proc.stdout.on('data',chunk=>{if(settled)return;len+=chunk.length;if(len>maxBytes){proc.kill('SIGKILL');finish(problem(503,'Guide page exceeds size limit'));return;}chunks.push(chunk)});
 proc.on('close',code=>{if(settled)return;const out=Buffer.concat(chunks);if(code!==0||out.length<32||out.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||out.readUInt32BE(16)<1||out.readUInt32BE(20)<1||out.readUInt32BE(16)>1400||out.readUInt32BE(20)>1400)return finish(problem(503,'Guide page rendering failed'));finish(null,out)});
 proc.stdin.end(body);
});}
function drain(){while(running<parallel&&queue.length){const job=queue.shift();if(Date.now()-job.at>15000){job.reject(problem(503,'Guide page renderer busy'));continue;}running++;void poppler(job.body,job.page).then(job.resolve,job.reject).finally(()=>{running--;drain()})}}
function guidePage(asset,page){const key=asset.publicGuide.sha256+':'+page;const prior=cache.get(key);if(prior){cache.delete(key);cache.set(key,prior);return Promise.resolve(prior);}if(pending.has(key))return pending.get(key);if(queue.length>=maxQueue)return Promise.reject(problem(503,'Guide page renderer busy'));const promise=new Promise((resolve,reject)=>{queue.push({body:asset.body,page,at:Date.now(),resolve,reject});drain()}).then(bytes=>{cache.set(key,bytes);while(cache.size>maxCache)cache.delete(cache.keys().next().value);return bytes}).finally(()=>pending.delete(key));pending.set(key,promise);return promise;}
async function handleOfficialGuidePage(req,res,assets,pathname){
 if(!pathname.startsWith(prefix)||!pathname.includes('/page/'))return false;
 const match=/^\/hani-guides\/([a-z][a-z0-9-]{1,80})\/page\/([1-9]\d{0,2})\.png$/.exec(pathname),item=match&&assets?.[prefix+match[1]+'.pdf'],page=match&&Number(match[2]);
 if(req.method!=='GET'||!item?.publicGuide||item.publicGuide.id!==match[1]||page>item.publicGuide.pages){res.statusCode=404;res.end(JSON.stringify({error:'Guide page not found'}));return true;}
 const selected=new URL(req.url,'http://localhost').searchParams.get('sha');if(selected!==null&&selected!==item.publicGuide.sha256){res.statusCode=409;res.end(JSON.stringify({error:'Guide source changed'}));return true;}
 try{const bytes=await guidePage(item,page);if(res.destroyed)return true;res.setHeader('Content-Type','image/png');res.setHeader('X-Hani-Guide-Sha',item.publicGuide.sha256);res.setHeader('X-Hani-Guide-Page',String(page));res.setHeader('Cache-Control','public, max-age=3600');res.setHeader('X-Content-Type-Options','nosniff');res.end(bytes)}catch(error){if(!res.destroyed){res.statusCode=503;res.setHeader('Retry-After','2');res.end(JSON.stringify({error:'Guide page temporarily unavailable'}));}}
 return true;
}
module.exports={officialGuideAssets,prefix,handleOfficialGuidePage};
