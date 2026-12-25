'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {originalV5Assets,prefix}=require('../server-development/original-v5-assets.cjs');
const {serve}=require('../server-development/sequential-http.cjs');
const {spec}=require('../v5-original/template-preview.js');
const raw=path.join(__dirname,'..','v5-original'),read=n=>fs.readFileSync(path.join(raw,n));
const context={window:{}};vm.runInNewContext(read('catalog4990.js').toString(),context);const catalog=context.window.schoolCatalog4990;
const choose=(d,title,route,draft={k:'meet'},meeting=false)=>spec({dataset:d,closest:()=>meeting},title,route,draft,catalog);
test('actual raw V5 entry structure maps native student/staff and all 20 meetings',()=>{
 const records=read('records494.js').toString(),ready=read('ready4998.js').toString(),ops=read('operations4991.js').toString();
 assert.match(records,/data-pilot494|dataset.pilot494/);assert.ok(records.includes('كشف حضور وغياب الطلاب'));assert.ok(ready.includes("go('packs4998')"));assert.ok(ops.includes("waiting:'waiting'"));
 assert.equal(choose({},'كشف حضور وغياب الطلاب','cat0').asset,'identity-03');
 assert.equal(choose({go:'ledger'},'الغياب والتأخر','cat0').asset,'identity-04');
 assert.equal(choose({go:'inquiries'},'مساءلات المعلمين','cat0').asset,'accountability');
 assert.equal(choose({go:'waiting'},'حصص الانتظار','cat0').asset,'waiting');
 const meetings=catalog.filter(x=>(x.id>=12&&x.id<=27)||(x.id>=39&&x.id<=42));assert.equal(meetings.length,20);
 for(const m of meetings){assert.equal(choose({},m.name+' — جاهز للتعبئة','packs4998').asset,'identity-'+m.id);assert.equal(choose({},m.name+' — محفوظ','packs4998').asset,'identity-'+m.id);assert.equal(choose({},m.name,'period0'),null)}
 assert.equal(choose({},'المعلم — محفوظ','packs4998',{k:'duty'}).native,'unavailable');assert.equal(choose({recordTemplateId:'38'},'أي اسم جديد','anywhere').asset,'identity-38');assert.equal(choose({recordPreviewId:'fixture-record',recordPreviewVersion:'7'},'أي سجل','anywhere').version,7);assert.equal(choose({},'متابعة الأعمال التحريرية','cat1').asset,'identity-05');assert.equal(choose({},'مستند معتمد','cat4'),null);
});
test('exact raw index stays unchanged; boot adds optional previews and explicit authenticated cancellation only; all 33 assets owner-protected, no store',async()=>{
 const assets=originalV5Assets(raw);
 assert.deepEqual(assets[prefix+'index.html'].body,read('index.html'));
 const boot=assets[prefix+'boot492.js'].body.toString();
 assert.match(boot,/loadBootAsset\('template-preview\.js',false\)/);
 assert.ok(boot.indexOf('cover.remove();')<boot.lastIndexOf('startPreviews();')); // never block verified storage on optional preview
 const script=assets[prefix+'template-preview.js'].body.toString();assert.ok(script.includes('[data-pilot494] button'));assert.ok(script.includes('template-previews/'));assert.ok(script.includes('ليست مستندًا معتمدًا'));assert.ok(script.includes('/preview-pdf?version='));assert.equal((script.match(/method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/gi)||[]).length,1);assert.match(script,/async function nativePost\(/);assert.match(script,/if\(!confirm\(/);assert.match(script,/nativePost\('legacy-stage\/native-draft-cancel'/);assert.match(script,/nativePost\('records\/'\+fresh\.ref\+'\/cancel'/);assert.ok(script.includes("img.loading='lazy'"));
 const images=Object.keys(assets).filter(k=>k.startsWith(prefix+'template-previews/'));assert.equal(images.length,33);assert.ok(images.includes(prefix+'template-previews/identity-12.jpg'));assert.equal(assets[prefix+'template-previews/manifest.json'],undefined);
 const auth={verify:async token=>{if(!token)throw Object.assign(Error('Unauthorized'),{status:401});return {id:token.startsWith('a')?'owner':'teacher'}}};
 const server=serve({},auth,assets,{ownerProtectedAssets:new Set(Object.keys(assets)),ownerDashboard:{allowed:async a=>a.id==='owner',needsActivation:async()=>false}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
  const req=(f,t)=>fetch('http://127.0.0.1:'+server.address().port+prefix+f,{headers:t?{Cookie:'hani_session='+t.repeat(64)}:{}});
  for(const f of ['template-preview.js','template-previews/identity-12.jpg','template-previews/identity-39.jpg','template-previews/accountability.jpg']){
   assert.equal((await req(f)).status,401);assert.equal((await req(f,'b')).status,403);
   const res=await req(f,'a');assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
   if(f.endsWith('.jpg')){assert.equal(res.headers.get('content-type'),'image/jpeg');assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0,3).toString('hex'),'ffd8ff')}
  }
  assert.equal((await req('template-previews/not-allowed.jpg','a')).status,404);
 }finally{await new Promise(r=>server.close(r))}
});
