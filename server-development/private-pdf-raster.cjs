'use strict';
const {spawn}=require('node:child_process'),{createHash}=require('node:crypto');
const MAX=16*1024*1024,OUT=8*1024*1024,ACTIVE=2;
const TTL=15*60*1000,CACHE_BYTES=64*1024*1024,CACHE_COUNT=150;
const cache=new Map(),pending=new Map();let cachedBytes=0;
function drop(k){const x=cache.get(k);if(x){cachedBytes-=x.bytes.length;cache.delete(k);}}
function get(k){const x=cache.get(k);if(!x)return null;if(x.until<=Date.now()){drop(k);return null;}cache.delete(k);cache.set(k,x);return x.bytes;}
function put(k,bytes){if(bytes.length>CACHE_BYTES)return;drop(k);for(const [key,x] of cache)if(x.until<=Date.now())drop(key);while(cache.size>=CACHE_COUNT||cachedBytes+bytes.length>CACHE_BYTES)drop(cache.keys().next().value);cache.set(k,{bytes:Buffer.from(bytes),until:Date.now()+TTL});cachedBytes+=bytes.length;}
const digest=b=>createHash('sha256').update(b).digest('hex');
let active=0,uploads=0;
const err=(status,message)=>Object.assign(Error(message),{status});
async function render(req,query,actor,auth,store,reverify,sessionBinding=null){
 if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')throw err(403,'Forbidden origin');
 if(!/^application\/pdf(?:;|$)/i.test(req.headers['content-type']||''))throw err(415,'PDF required');
 const account=query.get('account'),role=query.get('role'),id=query.get('record'),v=query.get('version'),page=Number(query.get('page')),scale=Number(query.get('size')),sha=query.get('sha');
 const profile=await auth.profile(actor);
 if(!account||profile.id!==account||profile.role!==role)throw err(409,'Session changed');
 if(!/^[a-f0-9]{64}$/.test(sha||'')||!Number.isInteger(page)||page<1||page>250||![720,1800].includes(scale))throw err(400,'Invalid page request');
 async function scope(){if(id!==null||v!==null){if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id||'')||!/^\d{1,12}$/.test(v||''))throw err(400,'Invalid record context');const r=await store.read(actor,id);if(r.cancelled||r.version!==Number(v)){const archived=await store.pdf(actor,id,Number(v));if(createHash('sha256').update(archived).digest('hex')!==sha)throw err(409,'Document version changed');}}}
 await scope();
 const ticket=query.get('ticket'),reuse=query.get('reuse')==='1';
 if((ticket!==null||reuse)&&(!sessionBinding||!/^[a-f0-9-]{36}$/i.test(ticket||'')))throw err(400,'Invalid preview cache context');
 const scopeKey=digest(JSON.stringify([profile.school,profile.id,profile.role,sessionBinding,id,v,req.headers['x-hani-academic-year']||null,req.headers['x-hani-semester']||null,sha]));
 const sourceKey=scopeKey+':source:'+ticket,pageKey=scopeKey+':page:'+page+':'+scale;
 if(Number(req.headers['content-length']||0)>MAX)throw err(413,'PDF too large');
 let counted=false,uploading=false;
 if(!reuse){if(uploads>=4)throw err(503,'PDF upload busy; retry shortly');uploads++;uploading=true;}
 try{
  req.setTimeout(15000,()=>req.destroy());const chunks=[];let size=0;
  for await(const c of req){size+=c.length;if(reuse&&size)throw err(400,'Unexpected PDF bytes');if(size>MAX)throw err(413,'PDF too large');chunks.push(c);}
  if(uploading){uploads--;uploading=false;}
  const raw=reuse?get(sourceKey):Buffer.concat(chunks);
  if(!raw)throw err(404,'Preview cache expired');
  if(!reuse&&(raw.length<16||raw.subarray(0,5).toString()!=='%PDF-'||!raw.subarray(Math.max(0,raw.length-2048)).includes('%%EOF')||createHash('sha256').update(raw).digest('hex')!==sha))throw err(400,'Invalid PDF bytes or digest');
  if(ticket&&!reuse)put(sourceKey,raw);
  let png=ticket?get(pageKey):null;
  if(!png&&ticket&&pending.has(pageKey))png=await pending.get(pageKey);
  if(!png){
   if(active>=ACTIVE)throw err(503,'PDF page rendering busy; retry shortly');
   active++;counted=true;
   const job=new Promise((resolve,reject)=>{
    const child=spawn('pdftoppm',['-f',String(page),'-l',String(page),'-singlefile','-scale-to',String(scale),'-png','-'],{stdio:['pipe','pipe','ignore']});
    let bytes=0,parts=[],done=false;
    const finish=(e,b)=>{if(done)return;done=true;clearTimeout(timer);if(e){child.kill('SIGKILL');reject(e)}else resolve(b);};
    const timer=setTimeout(()=>finish(err(503,'PDF page timed out')),12000);
    child.on('error',()=>finish(err(503,'PDF page renderer unavailable')));
    child.stdin.on('error',()=>{});child.stdout.on('data',b=>{bytes+=b.length;if(bytes>OUT)finish(err(422,'PDF page exceeds render limits'));else parts.push(b);});
    child.on('close',code=>{const b=Buffer.concat(parts);if(code!==0||b.length<24||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(16)<1||b.readUInt32BE(20)<1||b.readUInt32BE(16)>scale||b.readUInt32BE(20)>scale)finish(err(422,'PDF page unavailable'));else finish(null,b);});
    child.stdin.end(raw);
   });
   if(ticket)pending.set(pageKey,job);
   try{png=await job;if(ticket)put(pageKey,png);}finally{if(ticket)pending.delete(pageKey);}
  }
  await scope();const now=await auth.profile(await reverify());if(now.id!==account||now.role!==role||now.school!==profile.school)throw err(409,'Session changed');
  return png;
 }finally{if(!req.destroyed)req.setTimeout(0);if(counted)active--;if(uploading)uploads--;}
}
module.exports={render};
