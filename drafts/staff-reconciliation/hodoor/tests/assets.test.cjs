'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {assets}=require('../../../../server-development/clean-v5-assets.cjs');
test('normal build hides review assets, synthetic V5 serves scoped report and CSS',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hodoor-assets-'));
 try{
 const clean=path.join(root,'clean-v5');
 fs.mkdirSync(path.join(clean,'fonts'),{recursive:true});
 for(const file of ['app.js','worker.js','record-cover.js','dates.js','tasks.js','typography.css','typography-ready.js','app.css','index.html','fonts/NotoNaskhArabic-Regular.ttf','fonts/NotoNaskhArabic-Bold.ttf','fonts/OFL.txt'])
  fs.writeFileSync(path.join(clean,file),file==='index.html'?'<html lang="ar" dir="rtl">':'');
 fs.cpSync(path.join(__dirname,'../portal'),path.join(root,'drafts/staff-reconciliation/hodoor/portal'),{recursive:true});
 const normal=assets(root,{}),preview=assets(root,{HANI_STAFF_RECONCILIATION_SYNTHETIC:'ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW'});
 const url='/clean-v5/hodoor-report.js';
 assert(!normal[url]);assert.equal(normal['/clean-v5/app.css'].body.length,0);
 assert(preview[url].cleanShell);assert.match(preview['/clean-v5/index.html'].body.toString(),/data-hodoor-preview/);
 assert.match(preview['/clean-v5/app.css'].body.toString(),/hodoor-linked/);
 }finally{fs.rmSync(root,{recursive:true})}
});
test('approved coded intake only exists in clean release scope, retaining generation and local font',()=>{
 const root=path.join(__dirname,'../../../..'), release='a'.repeat(40),generation='b'.repeat(40);
 const cfg={HANI_HODOOR_CODED_MODE:'APPROVED_CODED_V1',HANI_HODOOR_CODED_UI:'ENABLE_VERIFIED_CODED_UI_V1',HANI_PILOT_RELEASE_SHA:release,HANI_PILOT_RELEASE_NUMBER:'999',HANI_PILOT_DEPLOYED_AT:'2027-01-01T00:00:00Z',HANI_CLEAN_GENERATION:generation};
 const coded=assets(root,cfg),html=coded['/clean-v5/hodoor-intake.html'].body.toString();
 assert.match(html,new RegExp('data-generation="'+generation+'"'));
 assert.match(html,new RegExp('/clean-v5/hodoor-intake.js\\?release='+release));
 assert.match(html,/--hani-school-font/);assert.match(html,/data-hani-font="pending"/);assert.match(html,/typography-ready\.js\?release=/);
 assert(!coded['/staff-reconciliation.html']);assert(!coded['/staff-reconciliation.js']);
 assert(!assets(root,{...cfg,HANI_HODOOR_CODED_UI:undefined})['/clean-v5/hodoor-intake.html']);
 assert.throws(()=>assets(root,{...cfg,HANI_PILOT_RELEASE_SHA:undefined}),/exact clean release/);
 const docker=fs.readFileSync(path.join(root,'Dockerfile.clean'),'utf8');
 assert.match(docker,/hodoor\/server\/\*\.cjs/);
 assert.match(docker,/hodoor\/portal\/hodoor-report\.js/);
 assert.match(docker,/staff-reconciliation\/staff-reconciliation\.html/);
 assert.doesNotMatch(docker,/windows-protected-key\.py|pairs\.sqlite3|hodoor\/windows\//);
});
