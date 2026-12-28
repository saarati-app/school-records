'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Readable}=require('node:stream'),{createHash,randomUUID}=require('node:crypto'),{PDFDocument}=require('pdf-lib');
const raster=require('../server-development/private-pdf-raster.cjs'),derived=require('../server-development/private-pdf-cache.cjs');
const actor={id:'pdf-cache-manager',school:'test-school',role:'manager'},foreign={id:'pdf-cache-foreign',school:'other-school',role:'manager'};
const headers={'content-type':'application/pdf','sec-fetch-site':'same-origin','x-hani-academic-year':'1448','x-hani-semester':'1'};
const req=bytes=>Object.assign(Readable.from(bytes.length?[bytes]:[]),{headers,setTimeout(){return this;}});
const auth={profile:async a=>a},store={read:async(a,id)=>{if(a.school!==actor.school)throw Object.assign(Error('not found'),{status:404});return {version:1}},pdf:async()=>{throw Error('unexpected archived read')}};
test('real Poppler raster uploads once, warms exact page and rejects other session or tenant',async()=>{
 const doc=await PDFDocument.create();for(let i=0;i<8;i++)doc.addPage().drawText('SYNTHETIC '+i);const bytes=Buffer.from(await doc.save()),sha=createHash('sha256').update(bytes).digest('hex'),ticket=randomUUID();
 const issue=(a,page,reuse,token='session-A',source=bytes,t=ticket)=>raster.render(req(reuse?Buffer.alloc(0):source),new URLSearchParams({account:a.id,role:a.role,sha,page:String(page),size:'1800',ticket:t,reuse:reuse?'1':'0',record:'test-record',version:'1'}),a,auth,store,async()=>a,token);
 const t0=performance.now(),first=await issue(actor,1,false),cold=Math.round(performance.now()-t0);
 const t1=performance.now(),same=await issue(actor,1,true),warm=Math.round(performance.now()-t1);assert.deepEqual(first,same);
 const second=await issue(actor,2,true);assert.notDeepEqual(first,second);
 await assert.rejects(()=>issue(actor,1,true,'session-B'),e=>e.status===404);
 await assert.rejects(()=>issue(foreign,1,true),e=>e.status===404);
 await assert.rejects(()=>issue(actor,1,true,'session-A',bytes,randomUUID()),e=>e.status===404);
 await assert.rejects(()=>issue(actor,1,false,'session-A',Buffer.from('invalid')),e=>e.status===400);
 console.log('HANI_PDF_RASTER_COLD_WARM_MS',JSON.stringify({cold,warm,sourceBytes:bytes.length,firstPageBytes:first.length}));
});
test('derived cache scopes authenticated reads and exact inputs without touching official exports',async()=>{
 let generated=0;const render=()=>{generated++;return Buffer.from('%PDF-test-'+generated)};
 const path='/api/signing/records/test-record/preview-pdf',read={method:'GET',headers:{}};
 derived.reset();derived.enter(actor,read,path);const first=await derived.render(['safe html','stamp'],render);assert.deepEqual(await derived.render(['safe html','stamp'],render),first);assert.equal(generated,1);
 assert.notDeepEqual(await derived.render(['changed html','stamp'],render),first);
 derived.reset();derived.enter(foreign,read,path);assert.notDeepEqual(await derived.render(['safe html','stamp'],render),first);
 derived.reset();derived.enter(actor,{method:'POST',headers:{'x-hani-official-export':'1'}},'/api/signing/records/test-record/official-identity-export');const one=await derived.render(['full identity'],render);assert.notDeepEqual(await derived.render(['full identity'],render),one);
 derived.reset();derived.enter(actor,{method:'GET',headers:{'x-hani-authority-grant':'fake'}},path);const two=await derived.render(['grant'],render);assert.notDeepEqual(await derived.render(['grant'],render),two);derived.reset();
 assert.ok(derived.stats().hits>=1);console.log('HANI_PDF_DERIVED_CACHE_SCOPE_PASS',derived.stats());
});
test('server issued manifest cannot cross actor/session or skip live supervisor authorization; batch contains exact pages',async()=>{
 const doc=await PDFDocument.create();for(let i=0;i<6;i++)doc.addPage().drawText('SYNTHETIC '+i);const bytes=Buffer.from(await doc.save()),sha=createHash('sha256').update(bytes).digest('hex'),source=new URL('http://localhost/api/signing/records/test-record/preview-pdf?version=1');const ticket=raster.seed(req(Buffer.alloc(0)),actor,'session-M',source,bytes,sha);assert.match(ticket,/^[a-f0-9-]{36}$/);assert.equal(raster.seed(req(Buffer.alloc(0)),actor,'session-M',source,bytes,sha),ticket);
 const args=(a,page,last,tk=ticket,session='session-M',check=null)=>raster.render(req(Buffer.alloc(0)),new URLSearchParams({account:a.id,role:a.role,sha,page:String(page),size:'1200',ticket:tk,reuse:'1',record:'test-record',version:'1',...(last?{last:String(last)}:{count:'1'})}),a,auth,store,async()=>a,session,check);
 const first=await args(actor,1,null);assert.equal(first.haniPageCount,6);const batch=await args(actor,2,4);assert.equal(batch.haniBatch,true);let at=0;for(let i=2;i<=4;i++){const size=batch.readUInt32BE(at);at+=4;const frame=batch.subarray(at,at+size);assert.equal(frame.subarray(0,8).toString('hex'),'89504e470d0a1a0a');const single=await args(actor,i,null);assert.deepEqual(frame,Buffer.from(single));at+=size;}assert.equal(at,batch.length);
 const coworker={id:'fixture-teacher',school:actor.school,role:'teacher'},ct=raster.seed(req(Buffer.alloc(0)),coworker,'session-T',source,bytes,sha);const peer=await args(coworker,1,null,ct,'session-T',async(path,a)=>{assert.equal(a.id,coworker.id);assert.equal(path,source.pathname+source.search)});assert.deepEqual(Buffer.from(peer),Buffer.from(first));await assert.rejects(()=>args(coworker,1,null,ticket,'session-M'),e=>e.status===404);await assert.rejects(()=>args(actor,1,null,ticket,'session-N'),e=>e.status===404);await assert.rejects(()=>args(foreign,1,null),e=>e.status===404);
 const parent={id:'fixture-parent',school:actor.school,role:'parent'};assert.equal(raster.seed(req(Buffer.alloc(0)),parent,'session-parent',new URL('http://localhost/api/signing/attendance/parent-daily.pdf?student=fixture'),bytes,sha),null);
 const supervisor={id:'fixture-supervisor',school:actor.school,role:'supervisor'},sp=new URL('http://localhost/api/signing/supervisor-portfolio/pdf?owner=fixture&kind=teacher&year=1448'),st=raster.seed(req(Buffer.alloc(0)),supervisor,'session-S',sp,bytes,sha);assert.ok(st);let checks=0,allowed=true;const verify=async(path,a)=>{assert.equal(path,sp.pathname+sp.search);assert.equal(a.id,supervisor.id);checks++;if(!allowed)throw Object.assign(Error('Forbidden'),{status:403});};const view=()=>raster.render(req(Buffer.alloc(0)),new URLSearchParams({account:supervisor.id,role:supervisor.role,sha,page:'1',size:'1200',ticket:st,reuse:'1'}),supervisor,auth,store,async()=>supervisor,'session-S',verify);assert.ok((await view()).length>0);assert.equal(checks,2);allowed=false;await assert.rejects(view,e=>e.status===403);console.log('HANI_MANIFEST_SOURCE_AUTH_RECHECK_PASS');
});
test('supervisor meeting raster seed requires an internally verified projection and rechecks it before and after exact pixels',async()=>{
 const doc=await PDFDocument.create();doc.addPage().drawText('SYNTHETIC MEETING');const bytes=Buffer.from(await doc.save()),sha=createHash('sha256').update(bytes).digest('hex'),s={id:'meeting-supervisor',school:actor.school,role:'supervisor'},p=new URL('http://localhost/api/signing/clean-documents/meeting-collections/pdf?category=general&period=1'),proof='a'.repeat(64),otherProof='b'.repeat(64);
 assert.equal(raster.seed(req(Buffer.alloc(0)),s,'meeting-session',p,bytes,sha),null);assert.equal(raster.seed(req(Buffer.alloc(0)),s,'meeting-session',new URL(p.href+'&category=teams'),bytes,sha,proof),null);
 const teacher={...s,id:'meeting-teacher',role:'teacher'};assert.equal(raster.seed(req(Buffer.alloc(0)),teacher,'teacher-session',p,bytes,sha,proof),null);
 const ticket=raster.seed(req(Buffer.alloc(0)),s,'meeting-session',p,bytes,sha,proof);assert.match(ticket,/^[a-f0-9-]{36}$/);const next=raster.seed(req(Buffer.alloc(0)),s,'meeting-session',p,bytes,sha,otherProof);assert.notEqual(next,ticket);
 let checks=0,allowed=true;const render=()=>raster.render(req(Buffer.alloc(0)),new URLSearchParams({account:s.id,role:s.role,sha,page:'1',size:'720',ticket,reuse:'1'}),s,auth,store,async()=>s,'meeting-session',async(path,a,internalProof)=>{assert.equal(path,p.pathname+p.search);assert.equal(a.id,s.id);assert.equal(internalProof,proof);if(!allowed||++checks===4)throw Object.assign(Error('changed'),{status:409});});
 assert.ok((await render()).length>0);assert.equal(checks,2);await assert.rejects(render,e=>e.status===409);assert.equal(checks,4,'even already cached pixels recheck before and after delivery');allowed=false;await assert.rejects(render,e=>e.status===409);
 console.log('SUPERVISOR_MEETING_RASTER_INTERNAL_PROOF_SAME_CACHE_REVOKE_PASS');
});
