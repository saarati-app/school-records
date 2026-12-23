'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {originalV5Assets,prefix}=require('../server-development/original-v5-assets.cjs');
const {serve}=require('../server-development/sequential-http.cjs');
test('clean original UI and absence/signature files exact; legacy external config/cache disabled; owner-only HTTPS route',async()=>{
 const root=path.join(__dirname,'..','v5-original'),assets=originalV5Assets(root);
 for(const file of ['index.html','workflow44.js','signatures37.js','records494.js','foundation.js','teacher.html','templates4985/identity-01.pdf']){
  assert.deepEqual(assets[prefix+file].body,fs.readFileSync(path.join(root,file)));
 }
 assert.equal(assets[prefix+'portal-config.js'].body.toString(),'window.SCHOOL_CLOUD={};\n');
 assert.equal(assets[prefix+'sw.js'],undefined);
 assert.doesNotMatch(assets[prefix+'index.html'].body.toString(),/legacy-session-preview\.js|hani-native-v5/);
 const auth={verify:async token=>{if(!token)throw Object.assign(Error('Unauthorized'),{status:401});return {id:token.startsWith('a')?'owner':'teacher'}}};
 const server=serve({},auth,assets,{ownerProtectedAssets:new Set(Object.keys(assets)),ownerDashboard:{allowed:async a=>a.id==='owner',needsActivation:async()=>false}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const req=(file,token)=>fetch('http://127.0.0.1:'+server.address().port+prefix+file,{headers:token?{Cookie:'hani_session='+token.repeat(64)}:{}});
  assert.equal((await req('index.html')).status,401);
  assert.equal((await req('index.html','b')).status,403);
  const html=await req('index.html','a');assert.equal(html.status,200);assert.equal(html.headers.get('cache-control'),'no-store');assert.match(html.headers.get('content-security-policy'),/connect-src 'self' https:\/\/cdn\.jsdelivr\.net/);assert.equal(await html.text(),fs.readFileSync(path.join(root,'index.html'),'utf8'));
  assert.equal((await req('sw.js','a')).status,404);
 }finally{await new Promise(r=>server.close(r));}
});

test('hosted legacy review and letter use shared ink without altering frozen original',()=>{
 const root=path.join(__dirname,'..','v5-original'),frozen=fs.readFileSync(path.join(root,'index.html'),'utf8');
 const base=originalV5Assets(root)[prefix+'index.html'].body.toString('utf8'),hosted=originalV5Assets(root,{retirementHistory:true})[prefix+'index.html'].body.toString('utf8');
 assert.equal(base,frozen);
 assert.ok(hosted.includes("inkPad16=SchoolInk496.pad(c)"));assert.ok(hosted.includes("inkPad17=SchoolInk496.pad(c)"));
 assert.ok(hosted.includes("image:inkPad16.image(),demo:true"));assert.ok(hosted.includes("name:n,image:inkPad17.image(),at:"));
 assert.ok(hosted.includes("c.haniInkPad2026=SchoolInk496.pad(c"));
 assert.ok(hosted.includes("$('#sig').haniInkPad2026.clear()"));
 assert.equal((hosted.match(/c\.onpointerdown=e=>/g)||[]).length,0);
});
