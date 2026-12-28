'use strict';
const {spawn}=require('node:child_process'),{createHash,randomUUID}=require('node:crypto');
const MAX=16*1024*1024,OUT=8*1024*1024,BATCH_OUT=24*1024*1024,ACTIVE=3,BACKGROUND_ACTIVE=1;
const TTL=30*60*1000,CACHE_BYTES=64*1024*1024,CACHE_COUNT=150;
const cache=new Map(),pending=new Map(),seedTickets=new Map();let cachedBytes=0;
function drop(k){const x=cache.get(k);if(x){cachedBytes-=x.bytes.length;cache.delete(k);}}
function get(k){const x=cache.get(k);if(!x)return null;if(x.until<=Date.now()){drop(k);return null;}cache.delete(k);cache.set(k,x);return x.bytes;}
function put(k,bytes,source=null,sourceProof=null){if(bytes.length>CACHE_BYTES)return;drop(k);for(const [key,x] of cache)if(x.until<=Date.now())drop(key);while(cache.size>=CACHE_COUNT||cachedBytes+bytes.length>CACHE_BYTES)drop(cache.keys().next().value);cache.set(k,{bytes:Buffer.from(bytes),source,sourceProof,until:Date.now()+TTL});cachedBytes+=bytes.length;}
const digest=b=>createHash('sha256').update(b).digest('hex');
const scopeDigest=(profile,binding,id,v,req,sha)=>{const q=req.url?new URL(req.url,'http://localhost').searchParams:null;return digest(JSON.stringify([profile.school,profile.id,profile.role,binding,id,v,req.headers['x-hani-academic-year']||q?.get('academicYear')||null,req.headers['x-hani-semester']||q?.get('semester')||null,sha]));};
// Only an already-authorized, non-export PDF response supplies this ticket. It is
// useless in any other role, session, term, record, version or document digest.
function seed(req,profile,binding,path,raw,sha,proof=null){if(!profile||!binding||raw.length>MAX||raw.length<16||raw.subarray(0,5).toString()!=='%PDF-'||!raw.subarray(Math.max(0,raw.length-2048)).includes('%%EOF')||req.headers['x-hani-authority-grant']!==undefined||req.headers['x-hani-official-export']!==undefined)return null;const m=path.pathname.match(/^\/api\/signing\/records\/([a-zA-Z0-9_-]{1,128})\/(?:pdf|preview-pdf)$/),version=path.searchParams.get('version'),id=m&&/^\d{1,12}$/.test(version||'')&&Number(version)>0?m[1]:null,v=id?version:null;const ownPortfolio=profile.role==='teacher'&&path.pathname==='/api/signing/teacher-portfolio/pdf'&&(!path.searchParams.get('teacher')||path.searchParams.get('teacher')===profile.id),supervisorPortfolio=profile.role==='supervisor'&&path.pathname==='/api/signing/supervisor-portfolio/pdf';const supervisorMeeting=profile.role==='supervisor'&&path.pathname==='/api/signing/clean-documents/meeting-collections/pdf'&&typeof proof==='string'&&/^[a-f0-9]{64}$/.test(proof)&&['general','teams','committees'].includes(path.searchParams.get('category'))&&['1','2'].includes(path.searchParams.get('period'))&&[...path.searchParams.keys()].every(k=>['category','period'].includes(k)&&path.searchParams.getAll(k).length===1);if(profile.role!=='manager'&&!id&&!ownPortfolio&&!supervisorPortfolio&&!supervisorMeeting)return null;const scoped=scopeDigest(profile,binding,id,v,req,sha),ticketKey=supervisorMeeting?scoped+':'+proof:scoped;let ticket=seedTickets.get(ticketKey);if(!ticket)ticket=randomUUID();seedTickets.delete(ticketKey);while(seedTickets.size>=CACHE_COUNT)seedTickets.delete(seedTickets.keys().next().value);seedTickets.set(ticketKey,ticket);const key=scoped+':source:'+ticket;if(!get(key))put(key,raw,path.pathname+path.search,supervisorMeeting?proof:null);return ticket;}
const pngMagic=Buffer.from([137,80,78,71,13,10,26,10]);
function splitPngs(buffer,scale,count){const pages=[];let at=0;while(at<buffer.length){const start=at;if(at+24>buffer.length||!buffer.subarray(at,at+8).equals(pngMagic))throw err(422,'Invalid PDF page bitmap');const w=buffer.readUInt32BE(at+16),h=buffer.readUInt32BE(at+20);if(!w||!h||w>scale||h>scale)throw err(422,'Invalid PDF page dimensions');at+=8;let end=false;while(at+12<=buffer.length){const n=buffer.readUInt32BE(at),type=buffer.toString('ascii',at+4,at+8);if(n>OUT||at+12+n>buffer.length)break;at+=12+n;if(type==='IEND'){end=true;break;}}if(!end||at-start>OUT)throw err(422,'Invalid PDF page bitmap');pages.push(buffer.subarray(start,at));if(pages.length>count)throw err(422,'Unexpected pages');}if(pages.length!==count)throw err(422,'PDF page unavailable');return pages;}
function poppler(command,args,raw,limit){return new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:['pipe','pipe','ignore']});let bytes=0,parts=[],done=false;const finish=(e,b)=>{if(done)return;done=true;clearTimeout(timer);if(e){child.kill('SIGKILL');reject(e)}else resolve(b);};const timer=setTimeout(()=>finish(err(503,'PDF page timed out')),12000);child.on('error',()=>finish(err(503,'PDF page renderer unavailable')));child.stdin.on('error',()=>{});child.stdout.on('data',b=>{bytes+=b.length;if(bytes>limit)finish(err(422,'PDF page exceeds render limits'));else parts.push(b)});child.on('close',code=>code!==0?finish(err(422,'PDF page unavailable')):finish(null,Buffer.concat(parts)));child.stdin.end(raw);});}
async function countPages(raw){const x=(await poppler('pdfinfo',['-'],raw,128*1024)).toString('utf8'),n=Number(x.match(/^Pages:\s+(\d+)\s*$/m)?.[1]);if(!Number.isSafeInteger(n)||n<1||n>1000)throw err(422,'PDF page count unavailable');return n;}
function packPages(pages){const chunks=[];for(const png of pages){const length=Buffer.alloc(4);length.writeUInt32BE(png.length);chunks.push(length,png)}return Buffer.concat(chunks);}
let active=0,activeBatches=0,uploads=0;
const err=(status,message)=>Object.assign(Error(message),{status});
async function render(req,query,actor,auth,store,reverify,sessionBinding=null,authorizeSource=null){
 if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')throw err(403,'Forbidden origin');
 if(!/^application\/pdf(?:;|$)/i.test(req.headers['content-type']||''))throw err(415,'PDF required');
 const account=query.get('account'),role=query.get('role'),id=query.get('record'),v=query.get('version'),page=Number(query.get('page')),scale=Number(query.get('size')),sha=query.get('sha'),last=query.has('last')?Number(query.get('last')):page,wantsCount=query.get('count')==='1',batch=query.has('last');
 const profile=await auth.profile(actor);
 if(!account||profile.id!==account||profile.role!==role)throw err(409,'Session changed');
 if(!/^[a-f0-9]{64}$/.test(sha||'')||!Number.isInteger(page)||page<1||page>250||!Number.isInteger(last)||last<page||last>250||last-page>7||![720,1200,1440,1800].includes(scale))throw err(400,'Invalid page request');
 async function scope(){if(id!==null||v!==null){if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id||'')||!/^\d{1,12}$/.test(v||''))throw err(400,'Invalid record context');const r=await store.read(actor,id);if(r.cancelled||r.version!==Number(v)){const archived=await store.pdf(actor,id,Number(v));if(createHash('sha256').update(archived).digest('hex')!==sha)throw err(409,'Document version changed');}}}
 await scope();
 const ticket=query.get('ticket'),reuse=query.get('reuse')==='1';
 if((ticket!==null||reuse)&&(!sessionBinding||!/^[a-f0-9-]{36}$/i.test(ticket||'')))throw err(400,'Invalid preview cache context');
 const scopeKey=scopeDigest(profile,sessionBinding,id,v,req,sha);
 const sourceKey=scopeKey+':source:'+ticket,bitmapKey=digest(JSON.stringify([profile.school,sha]))+':page:',pageKey=bitmapKey+page+':'+scale; // exact pixels only; source authorization always occurs first
 if(Number(req.headers['content-length']||0)>MAX)throw err(413,'PDF too large');
 let counted=false,batchCounted=false,uploading=false;
 if(!reuse){if(uploads>=4)throw err(503,'PDF upload busy; retry shortly');uploads++;uploading=true;}
 try{
  req.setTimeout(15000,()=>req.destroy());const chunks=[];let size=0;
  for await(const c of req){size+=c.length;if(reuse&&size)throw err(400,'Unexpected PDF bytes');if(size>MAX)throw err(413,'PDF too large');chunks.push(c);}
  if(uploading){uploads--;uploading=false;}
  const raw=reuse?get(sourceKey):Buffer.concat(chunks);
  if(!raw)throw err(404,'Preview cache expired');
  if(!reuse&&(raw.length<16||raw.subarray(0,5).toString()!=='%PDF-'||!raw.subarray(Math.max(0,raw.length-2048)).includes('%%EOF')||createHash('sha256').update(raw).digest('hex')!==sha))throw err(400,'Invalid PDF bytes or digest');
  const entry=cache.get(sourceKey),originalSource=entry?.source||null,sourceProof=entry?.sourceProof||null;if(ticket&&!reuse)put(sourceKey,raw,originalSource,sourceProof);const checkSource=async live=>{if(!originalSource)return;if(authorizeSource)await authorizeSource(originalSource,live,sourceProof);else if(live.role!=='manager')throw err(403,'Preview authorization unavailable');};await checkSource(profile);
  if(batch){
   if(!ticket||!reuse)throw err(400,'Batch requires an authorized preview source');
   const keys=Array.from({length:last-page+1},(_,i)=>bitmapKey+(page+i)+':'+scale);
   let images=keys.map(k=>get(k));
   if(images.some(x=>!x)){
    if(active>=ACTIVE||activeBatches>=BACKGROUND_ACTIVE)throw err(503,'PDF rendering busy; retry shortly');
    active++;activeBatches++;counted=true;batchCounted=true;
    images=splitPngs(await poppler('pdftoppm',['-f',String(page),'-l',String(last),'-scale-to',String(scale),'-png','-'],raw,BATCH_OUT),scale,keys.length);
    images.forEach((x,i)=>put(keys[i],x));
   }
   const packed=packPages(images);if(packed.length>BATCH_OUT)throw err(422,'PDF page batch exceeds limits');
   await scope();const now=await auth.profile(await reverify());if(now.id!==account||now.role!==role||now.school!==profile.school)throw err(409,'Session changed');await checkSource(now);
   packed.haniBatch=true;return packed;
  }
  let png=ticket?get(pageKey):null;
  if(!png&&ticket&&pending.has(pageKey))png=await pending.get(pageKey);
  if(!png){
   if(active>=ACTIVE)throw err(503,'PDF page rendering busy; retry shortly');
   active++;counted=true;
   const job=poppler('pdftoppm',['-f',String(page),'-l',String(page),'-singlefile','-scale-to',String(scale),'-png','-'],raw,OUT).then(b=>splitPngs(b,scale,1)[0]);
   if(ticket)pending.set(pageKey,job);
   try{png=await job;if(ticket)put(pageKey,png);}finally{if(ticket)pending.delete(pageKey);}
  }
  const pages=wantsCount?await countPages(raw):null;await scope();const now=await auth.profile(await reverify());if(now.id!==account||now.role!==role||now.school!==profile.school)throw err(409,'Session changed');await checkSource(now);
  if(pages){png=Buffer.from(png);png.haniPageCount=pages;}return png;
 }finally{if(!req.destroyed)req.setTimeout(0);if(counted)active--;if(batchCounted)activeBatches--;if(uploading)uploads--;}
}
// Manager-only grouped day GET. Receives the exact bytes already authorized and
// generated by that route; callers revalidate the manager session before send.
// Internal bitmap priming has no ticket or session token. Only this
// exact redacted artifact from an authorized preparation may be used. Later
// delivery still uses the ordinary authenticated seed and session binding.
async function firstBitmap(school,raw,scale,{background=false}={}){
 if(!school||!Buffer.isBuffer(raw)||raw.length>MAX||raw.length<16||raw.subarray(0,5).toString()!=='%PDF-'||![1200,1440,1800].includes(scale))return null;
 const sha=digest(raw);
 const family=digest(JSON.stringify([school,sha]))+':page:',key=family+'1:'+scale,countKey=family+'count';let png=get(key),pageCount=get(countKey);
 if(!png||!pageCount){
  if(background?active!==0:active>=ACTIVE)return null; // no queue: retain existing manifest when all lanes are occupied
  active++;
  try{
   const bitmap=async()=>{if(png)return png;if(pending.has(key))return pending.get(key);
    const job=poppler('pdftoppm',['-f','1','-l','1','-singlefile','-scale-to',String(scale),'-png','-'],raw,OUT).then(b=>splitPngs(b,scale,1)[0]);pending.set(key,job);
    try{const b=await job;put(key,b);return b;}finally{pending.delete(key);}};
   const count=async()=>{if(pageCount)return pageCount;const n=await countPages(raw);const b=Buffer.from(String(n));put(countKey,b);return b;};
   const result=await Promise.allSettled([bitmap(),count()]);for(const v of result)if(v.status==='rejected')throw v.reason;[png,pageCount]=result.map(v=>v.value);
  } finally{active--;}
 }
 return {sha,png,pages:Number(pageCount.toString()),size:raw.length};
}
async function primePreparedFirstPage(profile,raw,scale=1440){if(profile?.role!=='manager')return false;return !!(await firstBitmap(profile.school,raw,scale,{background:true}));}
async function groupedFirstFrame(req,profile,binding,path,raw,scale,beforeSeed=null){
 if(profile?.role!=='manager'||req.method!=='GET'||path.pathname!=='/api/signing/staff-ledger/archive.pdf'||!(beforeSeed&&['day','waiting','accountability','cumulative'].includes(path.searchParams.get('kind'))||path.searchParams.get('kind')==='day'||path.searchParams.get('kind')==='waiting'&&!path.searchParams.has('date'))||![1200,1440,1800].includes(scale))return null;
 const frame=await firstBitmap(profile.school,raw,scale);if(!frame)return null;
 // A new current waiting preview receives its session-bound ticket only
 // after the actual frame is ready and the caller revalidates this source.
 if(beforeSeed)await beforeSeed();
 const ticket=seed(req,profile,binding,path,raw,frame.sha);return ticket?{...frame,ticket}:null;
}
// An explicitly versioned approved record has already passed the ordinary
// route's complete authorization and archive checks. Render only page one;
// the caller must revalidate that exact source and session after rendering.
// Never issue a ticket for a role/record that has since lost access.
async function authorizedRecordFirstFrame(req,profile,binding,path,raw,scale,beforeSeed){
 if(!['manager','teacher','parent','supervisor'].includes(profile?.role)||req.method!=='GET'||!/^\/api\/signing\/records\/[a-zA-Z0-9_-]{1,128}\/pdf$/.test(path.pathname)||path.searchParams.getAll('version').length!==1||!/^\d{1,12}$/.test(path.searchParams.get('version')||'')||Number(path.searchParams.get('version'))<1||typeof beforeSeed!=='function'||req.headers['x-hani-authority-grant']!==undefined||req.headers['x-hani-official-export']!==undefined||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return null;
 const frame=await firstBitmap(profile.school,raw,scale);if(!frame||frame.pages>250)return null;
 await beforeSeed(frame.sha);
 const ticket=seed(req,profile,binding,path,raw,frame.sha);return ticket?{...frame,ticket}:null;
}
module.exports={render,seed,groupedFirstFrame,primePreparedFirstPage,authorizedRecordFirstFrame};
