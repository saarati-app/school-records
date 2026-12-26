'use strict';
const {spawn}=require('node:child_process'),{createHash}=require('node:crypto');
const MAX=16*1024*1024,OUT=8*1024*1024,ACTIVE=2;
let active=0;
const err=(status,message)=>Object.assign(Error(message),{status});
async function render(req,query,actor,auth,store,reverify){
 if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')throw err(403,'Forbidden origin');
 if(!/^application\/pdf(?:;|$)/i.test(req.headers['content-type']||''))throw err(415,'PDF required');
 const account=query.get('account'),role=query.get('role'),id=query.get('record'),v=query.get('version'),page=Number(query.get('page')),scale=Number(query.get('size')),sha=query.get('sha');
 const profile=await auth.profile(actor);
 if(!account||profile.id!==account||profile.role!==role)throw err(409,'Session changed');
 if(!/^[a-f0-9]{64}$/.test(sha||'')||!Number.isInteger(page)||page<1||page>250||![720,1800].includes(scale))throw err(400,'Invalid page request');
 async function scope(){if(id!==null||v!==null){if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id||'')||!/^\d{1,12}$/.test(v||''))throw err(400,'Invalid record context');const r=await store.read(actor,id);if(r.cancelled||r.version!==Number(v)){const archived=await store.pdf(actor,id,Number(v));if(createHash('sha256').update(archived).digest('hex')!==sha)throw err(409,'Document version changed');}}}
 await scope();
 if(Number(req.headers['content-length']||0)>MAX)throw err(413,'PDF too large');
 if(active>=ACTIVE)throw err(503,'PDF page rendering busy; retry shortly');
 active++;
 try{
  req.setTimeout(15000,()=>req.destroy());const chunks=[];let size=0;
  for await(const c of req){size+=c.length;if(size>MAX)throw err(413,'PDF too large');chunks.push(c);}
  const raw=Buffer.concat(chunks);
  if(raw.length<16||raw.subarray(0,5).toString()!=='%PDF-'||!raw.subarray(Math.max(0,raw.length-2048)).includes('%%EOF')||createHash('sha256').update(raw).digest('hex')!==sha)throw err(400,'Invalid PDF bytes or digest');
  const png=await new Promise((resolve,reject)=>{
    const child=spawn('pdftoppm',['-f',String(page),'-l',String(page),'-singlefile','-scale-to',String(scale),'-png','-'],{stdio:['pipe','pipe','ignore']});
    let bytes=0,parts=[],done=false;
    const finish=(e,b)=>{if(done)return;done=true;clearTimeout(timer);if(e){child.kill('SIGKILL');reject(e)}else resolve(b);};
    const timer=setTimeout(()=>finish(err(503,'PDF page timed out')),12000);
    child.on('error',()=>finish(err(503,'PDF page renderer unavailable')));
    child.stdin.on('error',()=>{});child.stdout.on('data',b=>{bytes+=b.length;if(bytes>OUT)finish(err(422,'PDF page exceeds render limits'));else parts.push(b);});
    child.on('close',code=>{const b=Buffer.concat(parts);if(code!==0||b.length<24||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(16)<1||b.readUInt32BE(20)<1||b.readUInt32BE(16)>scale||b.readUInt32BE(20)>scale)finish(err(422,'PDF page unavailable'));else finish(null,b);});
    child.stdin.end(raw);
  });
  await scope();const now=await auth.profile(await reverify());if(now.id!==account||now.role!==role)throw err(409,'Session changed');
  return png;
 }finally{if(!req.destroyed)req.setTimeout(0);active--;}
}
module.exports={render};
