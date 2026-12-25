'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('/app/node_modules/pg'),{PDFDocument}=require('/app/node_modules/pdf-lib');
const root='/app',base=root+'/server-development/',{sessions}=require(base+'sequential-http.cjs'),docs=require(base+'clean-documents.cjs');
const ids=[12,14,15,16,17,18,19,20,21,22,23,24,25,26,27,39,40,41,42];
async function main(){
 const db=new URL(process.env.HANI_DATABASE_URL);assert.equal(db.pathname,'/hani_clean_empty');assert.equal(db.hostname,'clean-empty-pg');
 const pool=new Pool({connectionString:db.href}), school='fixture-empty-catalog', manager='fixture-clean-manager', teacher='fixture-clean-teacher';
 try{
 for(const name of ['schema','sessions','student-schema','legacy-stage','staff-account-binding','daily-device','academic-terms','notification-receipts'])await pool.query(fs.readFileSync(base+name+'.sql','utf8'));
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$3,'manager'),($2,$3,'teacher')",[manager,teacher,school]);
 const auth=sessions(pool);const token=await auth.issue(manager),teacherToken=await auth.issue(teacher);
 const app=await require(base+'start.cjs').start(process.env);
 try{
 const origin='http://127.0.0.1:'+app.server.address().port+'/api/signing/';
 const scope={'x-hani-academic-year':'1448','x-hani-semester':'1'};
 const call=(p,{who=token,headers={},body}={})=>fetch(origin+p,{headers:{...(who?{Authorization:'Bearer '+who}:{}),'x-hani-clean-client':'1','Content-Type':'application/json',...headers},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 async function catalog(headers={}){const res=await call('clean-documents/catalog',{headers});assert.equal(res.status,200,await res.clone().text());const c=await res.json();assert.equal(c.profileReady,false);assert.equal(c.school,'');assert.equal(c.director,'');assert.deepEqual(c.meetingTemplates.map(x=>x.id).sort((a,b)=>a-b),ids);return c;}
 await catalog();await catalog(scope);
 assert.deepEqual(docs.templateIds().sort((a,b)=>a-b),ids);
 assert.equal((await call('clean-documents/catalog',{who:teacherToken})).status,403);
 assert.equal((await call('clean-documents/catalog',{who:null})).status,401);
 assert.deepEqual(await (await call('clean-documents')).json(),[]);
 const prefix='clean-documents/templates/';
 for(const n of ids){
   const r=await call(prefix+n);assert.equal(r.status,200,String(n));const pdf=Buffer.from(await r.arrayBuffer());assert.deepEqual(pdf,fs.readFileSync(root+'/templates4985/identity-'+n+'.pdf'));assert.ok((await PDFDocument.load(pdf)).getPageCount()>0);
   const tn=await call(prefix+n+'/thumbnail.png');assert.equal(tn.status,200,String(n));const png=Buffer.from(await tn.arrayBuffer());assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(Math.max(png.readUInt32BE(16),png.readUInt32BE(20)),540);
 }
 for(const k of ['weekly','letter','assignment']){const r=await call(prefix+k,{headers:scope});assert.equal(r.status,200,k);assert.equal((await PDFDocument.load(await r.arrayBuffer())).getPageCount(),1);}
 for(const k of ['accountability','waiting','student-daily']){const r=await call('staff-ledger/preview-template.pdf?kind='+k,{headers:scope});assert.equal(r.status,200,k);assert.ok((await PDFDocument.load(await r.arrayBuffer())).getPageCount()>=1);}
 for(const p of [prefix+'12',prefix+'12/thumbnail.png',prefix+'letter']){assert.equal((await call(p,{who:null})).status,401);assert.equal((await call(p,{who:teacherToken})).status,403);}
 for(const p of [prefix+'13',prefix+'13/thumbnail.png'])assert.equal((await call(p)).status,404);
 const req={kind:'meeting',requestId:crypto.randomUUID(),expectedAccount:manager,fields:{templateId:12,date:'2026-12-24'}};
 assert.equal((await call('clean-documents',{body:req})).status,409);
 const academic=require(base+'academic-terms.cjs').open(pool);await academic.save({id:manager},{academicYear:'1448',semester:1,from:'2026-08-01',to:'2027-01-31',expectedAccount:manager,expectedRevision:0,reviewed:true});
 await catalog(scope);const denied=await call('clean-documents',{headers:scope,body:req});assert.equal(denied.status,409);assert.match(await denied.text(),/اسم المدرسة/);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM hani_sign_records')).rows[0].n,0);
 // With valid school profile, same browsing and preview remain available.
 const stage=require(base+'legacy-stage.cjs').open(pool,{numbering:true});await stage.write({id:manager},{revision:0,expectedAccount:manager,payload:{schema:1,school:'مدرسة اختبار',director:'مدير اختبار',year:'١٤٤٨',sem12:1,staff:[],events:[],late:[],letters:[],meetings:[],duties:[],plans:{},serial:1,archives:[],lastSync:null,dirty:true}});
 const ready=await (await call('clean-documents/catalog',{headers:scope})).json();assert.equal(ready.profileReady,true);
 console.log('EMPTY_CATALOG_ALL_19_OFFICIAL_PDF_AND_PNG_NO_PROFILE_NO_TERM_PASS');
 }finally{await app.close();}
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
