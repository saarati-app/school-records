'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {withReleaseSwitch,materialize,OLD,NEW,COOKIE,SLOTS,ROOT}=require('./v593-clean-generation-fixture.cjs');
test('every clean relative static module import is bound to the exact HTML release',()=>{
 const a=materialize(OLD);let imports=0;
 for(const [name,asset] of Object.entries(a)){if(!/\.(?:m?js)$/.test(name))continue;for(const match of asset.body.toString().matchAll(/\bfrom\s+['"](\.\/[^'"]+\.(?:m?js))(\?release=([a-f0-9]{40}))?['"]/g)){imports++;assert.equal(match[3],OLD,name+' imports '+match[1]);}}
 assert.ok(imports>=25,imports);console.log('EXACT_RELATIVE_IMPORTS',imports);
});
test('old app module refused after release switch in ordinary app and every lab pane',()=>withReleaseSwitch(async({url,switchRelease})=>{
 const get=p=>fetch(url+p,{headers:{cookie:COOKIE},redirect:'manual'});
 const prefixes=['/clean-v5/',...SLOTS.map(s=>'/clean-v5/portal-lab/pane/'+s+'/clean-v5/')];
 let checks=0;
 for(let i=0;i<prefixes.length;i++){const r=await get(prefixes[i]+'index.html?role='+(i===0?'manager':i<5?'teacher':i===5?'parent':'supervisor'));assert.equal(r.status,200);assert.match(await r.text(),new RegExp('app\\.js\\?release='+OLD));checks++;}
 const first=await get('/clean-v5/school.js?release='+OLD);assert.equal(first.status,200);const source=await first.text();const qr=source.match(/from\s+['"]\.\/qr\.js(?:\?release=([a-f0-9]{40}))?['"]/);assert.ok(qr);assert.equal(qr[1],OLD,'QR must never be imported under an unqualified newer release');
 switchRelease();
 for(const prefix of prefixes){for(const [suffix,expected] of [['app.js?release='+OLD,409],['app.js?release='+NEW,200],['app.js?release='+NEW+'&release='+OLD,409],['qr.js?release='+OLD,409],['qr.js?release='+NEW,200]]){const r=await get(prefix+suffix);assert.equal(r.status,expected,prefix+suffix);if(expected===200)assert.equal(r.headers.get('x-hani-clean-release'),NEW);else assert.doesNotMatch(await r.text(),/import \{|const LAB_PREFIX/);checks++;}}
 const r=await get('/clean-v5/qr.js?release='+qr[1]);assert.equal(r.status,409);console.log('ATOMIC_RELEASE_HTTP_CHECKS',checks+1);
}));
test('all router modules have a single existing JS/CSS source and historic HTML stays retired',()=>withReleaseSwitch(async({url})=>{
 const a=materialize(OLD),source=a['/clean-v5/app.js'].body.toString(),router=source.match(/const modules=\{([\s\S]*?)\n\};/)[1],pairs=[...router.matchAll(/'([^']+)':'([^']+)'/g)].map(m=>[m[1],m[2]]),names=pairs.map(p=>p[0]),modules=[...new Set(pairs.map(p=>p[1]))],builtins=[...source.match(/const builtins=new Set\(\[([^\]]+)\]\);/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);
 assert.equal(new Set([...names,...builtins]).size,names.length+builtins.length);
 for(const module of modules){assert.ok(a['/clean-v5/'+module+'.js']);assert.ok(a['/clean-v5/'+module+'.css']);assert.match(a['/clean-v5/'+module+'.js'].body.toString(),/export (?:async )?function mount\(/);}
 assert.equal((a['/clean-v5/index.html'].body.toString().match(/\bid="app"/g)||[]).length,1);
 assert.equal((a['/clean-v5/index.html'].body.toString().match(/\bid="view"/g)||[]).length,1);
 assert.match(source,/\$\('view'\)\.replaceChildren\(root\)/);assert.match(source,/controller\?\.abort\(\)/);
 const oldPaths=require('node:child_process').execFileSync('git',['-c','safe.directory='+ROOT,'ls-files','*.html'],{cwd:ROOT,encoding:'utf8'}).trim().split('\n').filter(p=>!p.startsWith('clean-v5/'));
 let gone=0,redirect=0;
 for(const file of oldPaths){const r=await fetch(url+'/'+file,{redirect:'manual'});if(['index.html','manzoomati.html'].includes(file)){assert.equal(r.status,303,file);assert.equal(r.headers.get('location'),'/clean-v5/landing.html');redirect++;}else{assert.equal(r.status,410,file);gone++;}}
 console.log('CLEAN_ROUTER_SOURCE_COVERAGE',{routes:names.length+builtins.length,modules:modules.length,oldHtmlGone:gone,canonicalRedirects:redirect});
}));
