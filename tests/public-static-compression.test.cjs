'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{gunzipSync}=require('node:zlib');
const {publicStaticBody,acceptsGzip}=require('../server-development/public-static-compression.cjs');
function mock(){const h=new Map();return {getHeader:key=>h.get(key.toLowerCase()),setHeader:(key,value)=>h.set(key.toLowerCase(),value)};}
test('gzip negotiation respects explicit refusal and wildcard',()=>{for(const [header,want] of [['gzip, br',true],['br',false],['gzip;q=0,*;q=1',false],['*;q=0.5',true],['gzip;q=0.8',true],['gzip;q=invalid',false]])assert.equal(acceptsGzip(header),want);});
test('only public code delivered compressed; exact bytes and no API/cache policy change',async()=>{
 const asset={body:Buffer.from('const x = "public script";\n'.repeat(6000))},req={headers:{'accept-encoding':'gzip'}};
 for(const path of ['/clean-v5/app.js','/clean-v5/portal-lab/portal.js','/hani-pdf-engine/pdf.worker.mjs']){const res=mock();res.setHeader('Cache-Control','no-store');const result=await publicStaticBody(req,res,path,asset,asset.body);assert.equal(res.getHeader('Content-Encoding'),'gzip');assert.equal(res.getHeader('Cache-Control'),'no-store');assert.equal(Number(res.getHeader('Content-Length')),result.length);assert.equal(res.getHeader('Vary'),'Accept-Encoding');assert.deepEqual(gunzipSync(result),asset.body);assert.ok(result.length<asset.body.length/10);}
 for(const path of ['/api/signing/staff-ledger/archive.pdf','/clean-v5/index.html','/clean-v5/release.json','/hani-guides/example.pdf']){const res=mock();assert.equal(await publicStaticBody(req,res,path,asset,asset.body),asset.body);assert.equal(res.getHeader('Content-Encoding'),undefined);}
 const res=mock();assert.equal(await publicStaticBody({headers:{'accept-encoding':'gzip;q=0'}},res,'/clean-v5/app.js',asset,asset.body),asset.body);assert.equal(res.getHeader('Vary'),'Accept-Encoding');assert.equal(res.getHeader('Content-Encoding'),undefined);
});
