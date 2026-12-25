'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('/app/node_modules/pg');
async function main(){
 const root='/app',assets=require(root+'/server-development/start.cjs').cleanPublicAssets(root,process.env);
 assert.ok(assets['/clean-v5/index.html']);assert.ok(!assets['/hani-portal.html']);assert.ok(!Object.keys(assets).some(x=>x.includes('/v5-original/')));
 for(const file of ['hani-portal.html','index.html','v5-original/index.html','v5-original/ready4998.js','server-development/legacy-review.html','drafts/staff-reconciliation/staff-reconciliation.html','templates-v6','templates4985/identity-05.pdf','templates4985/identity-13.pdf','server-development/meeting-identity-history'])assert.ok(!fs.existsSync(root+'/'+file),'legacy UI present '+file);
 const pure=fs.readFileSync(root+'/v5-original/records494.js','utf8');assert.ok(pure.length<10000&&!pure.includes('document.')&&!pure.includes('window.'));
 assert.equal(typeof require(root+'/v5-original/records494.js').due,'function');assert.equal(typeof require(root+'/v5-original/raw-central-sync-model.js').canonical,'function');
 const staff=require(root+'/server-development/staff-preview-templates.cjs');for(const kind of ['accountability','waiting','student-daily']){const pdf=await staff.renderTemplate(kind);assert.equal(pdf.subarray(0,5).toString(),'%PDF-');}
 if(fs.existsSync(root+'/server-development/clean-weekly-pdf.cjs')){
  const {render}=require(root+'/server-development/clean-weekly-pdf.cjs'),{PDFDocument}=require(root+'/node_modules/pdf-lib'),{execFileSync}=require('node:child_process');
  const row={student:'طالب تجريبي',grade:1,subject:'علوم',date:'2026-12-24',homeworkCount:3,checks:[true,true,false,true,false],notes:'ملاحظة تجريبية',slot:{ink:{version:1,strokes:[{width:.01,points:[[.1,.1],[.5,.5],[.9,.2]]}]},signedAt:'2026-12-24T09:00:00Z',size:1}};
  const blank=await render({school:'مدرسة تجريبية',teacher:'معلم تجريبي',blank:true});assert.equal((await PDFDocument.load(blank)).getPageCount(),1);
  const actual=await render({school:'مدرسة تجريبية',teacher:'معلم تجريبي',rows:Array.from({length:12},(_,i)=>({...row,student:'طالب تجريبي '+i}))});
  assert.equal((await PDFDocument.load(actual)).getPageCount(),2);
  for(let page=1;page<=2;page++){const t=execFileSync('pdftotext',['-f',String(page),'-l',String(page),'-','-'],{input:actual,encoding:'utf8'});assert.ok(t.includes('وزارة')||t.includes('ةرازو'));assert.ok(t.includes('المشرف')||t.includes('فرشملا'));}
  console.log('HANI_CLEAN_BOOKWORM_WEEKLY_MODERN_IDENTITY_REPEATED_PASS');
 }
 const pool=new Pool({connectionString:process.env.HANI_DATABASE_URL});try{for(const name of ['schema.sql','sessions.sql','student-schema.sql','academic-terms.sql'])await pool.query(fs.readFileSync(root+'/server-development/'+name,'utf8'));}finally{await pool.end();}
 const app=await require(root+'/server-development/start.cjs').start(process.env);try{
  const url='http://127.0.0.1:'+app.server.address().port;
  if(fs.existsSync(root+'/server-development/clean-cutover.cjs')){const h=await fetch(url+'/healthz');assert.equal(h.status,200);const clean=await fetch(url+'/clean-v5/index.html?role=manager');assert.equal(clean.status,200);assert.match(await clean.text(),/\/clean-v5\/app\.js/);const old=await fetch(url+'/hani-sequential-ui.html',{redirect:'manual'});assert.equal(old.status,410);}
 }finally{await app.close();}
 console.log('HANI_CLEAN_RUNTIME_IMAGE_NO_LEGACY_UI_FILES_ENGINE_PDF_AND_STARTUP_PASS');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
