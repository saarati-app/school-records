'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {assets}=require('../../../../server-development/clean-v5-assets.cjs');
test('normal build hides review assets, synthetic V5 serves scoped report and CSS',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-assets-'));
 try{
 const clean=path.join(root,'clean-v5');
 fs.mkdirSync(path.join(clean,'fonts'),{recursive:true});
 for(const file of ['app.js','worker.js','record-cover.js','dates.js','tasks.js','typography.css','app.css','index.html','fonts/NotoNaskhArabic-Regular.ttf','fonts/NotoNaskhArabic-Bold.ttf','fonts/OFL.txt'])
  fs.writeFileSync(path.join(clean,file),file==='index.html'?'<html lang="ar" dir="rtl">':'');
 fs.cpSync(path.join(__dirname,'../portal'),path.join(root,'drafts/staff-reconciliation/hodoor/portal'),{recursive:true});
 const normal=assets(root,{}),preview=assets(root,{HANI_STAFF_RECONCILIATION_SYNTHETIC:'ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW'});
 const url='/clean-v5/hodoor-report.js';
 assert(!normal[url]);assert.equal(normal['/clean-v5/app.css'].body.length,0);
 assert(preview[url].cleanShell);assert.match(preview['/clean-v5/index.html'].body.toString(),/data-hodoor-preview/);
 assert.match(preview['/clean-v5/app.css'].body.toString(),/hodoor-linked/);
 }finally{fs.rmSync(root,{recursive:true})}
});
