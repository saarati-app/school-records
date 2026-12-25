'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{Pool}=require('/app/node_modules/pg');
async function main(){
 const root='/app',assets=require(root+'/server-development/start.cjs').cleanPublicAssets(root,process.env);
 assert.ok(assets['/clean-v5/index.html']);assert.ok(!assets['/hani-portal.html']);assert.ok(!Object.keys(assets).some(x=>x.includes('/v5-original/')));
 for(const file of ['hani-portal.html','index.html','v5-original/index.html','v5-original/ready4998.js','server-development/legacy-review.html','drafts/staff-reconciliation/staff-reconciliation.html'])assert.ok(!fs.existsSync(root+'/'+file),'legacy UI present '+file);
 const pure=fs.readFileSync(root+'/v5-original/records494.js','utf8');assert.ok(pure.length<10000&&!pure.includes('document.')&&!pure.includes('window.'));
 assert.equal(typeof require(root+'/v5-original/records494.js').due,'function');assert.equal(typeof require(root+'/v5-original/raw-central-sync-model.js').canonical,'function');
 const staff=require(root+'/server-development/staff-preview-templates.cjs');for(const kind of ['accountability','waiting','student-daily']){const pdf=await staff.renderTemplate(kind);assert.equal(pdf.subarray(0,5).toString(),'%PDF-');}
 const pool=new Pool({connectionString:process.env.HANI_DATABASE_URL});try{for(const name of ['schema.sql','sessions.sql','student-schema.sql','academic-terms.sql'])await pool.query(fs.readFileSync(root+'/server-development/'+name,'utf8'));}finally{await pool.end();}
 const app=await require(root+'/server-development/start.cjs').start(process.env);try{
  const url='http://127.0.0.1:'+app.server.address().port;
  if(fs.existsSync(root+'/server-development/clean-cutover.cjs')){const h=await fetch(url+'/healthz');assert.equal(h.status,200);const clean=await fetch(url+'/clean-v5/index.html?role=manager');assert.equal(clean.status,200);assert.match(await clean.text(),/\/clean-v5\/app\.js/);const old=await fetch(url+'/hani-sequential-ui.html',{redirect:'manual'});assert.equal(old.status,410);}
 }finally{await app.close();}
 console.log('HANI_CLEAN_RUNTIME_IMAGE_NO_LEGACY_UI_FILES_ENGINE_PDF_AND_STARTUP_PASS');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
