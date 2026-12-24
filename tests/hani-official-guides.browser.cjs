'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{createHash}=require('node:crypto'),{chromium,webkit,devices}=require('playwright'),jsQR=require('jsqr');
const root=path.join(__dirname,'..'),raw=path.join(root,'v5-original'),pfx='/api/signing/v5-original/',{officialGuideAssets,prefix,handleOfficialGuidePage}=require('../server-development/official-guide-assets.cjs');
const digest=b=>createHash('sha256').update(b).digest('hex');
test('public official guide endpoint only serves pinned byte-exact originals',async()=>{
 const docs=officialGuideAssets(root),m=JSON.parse(docs[prefix+'manifest.json'].body);
 assert.equal(m.documents.length,15);assert.ok(m.documents.some(x=>x.id==='procedural-guide'&&x.pages===172));assert.ok(m.unavailable.some(x=>x.id==='principal-authorities'));assert.equal(Object.keys(docs).length,16);
 const server=require('../server-development/sequential-http.cjs').serve({}, {verify:async()=>{throw Object.assign(Error('No account'),{status:401})}},docs);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{
 const origin='http://127.0.0.1:'+server.address().port;
 for(const x of m.documents){const res=await fetch(origin+prefix+x.id+'.pdf');assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'application/pdf');const data=Buffer.from(await res.arrayBuffer());assert.equal(data.length,x.bytes);assert.equal(digest(data),x.sha256)}
 const conduct=m.documents.find(x=>x.id==='code-of-conduct-educational'),reference=require('node:child_process').execFileSync('pdftoppm',['-f','2','-l','2','-scale-to','1400','-png','-singlefile','-'],{input:docs[prefix+conduct.id+'.pdf'].body,maxBuffer:4*1024*1024});const rendered=await fetch(origin+prefix+conduct.id+'/page/2.png');assert.equal(rendered.status,200);assert.equal(rendered.headers.get('content-type'),'image/png');assert.equal(digest(Buffer.from(await rendered.arrayBuffer())),digest(reference));
 for(const probe of ['principal-authorities.pdf','../api/signing/records','..%2fapi%2fsigning%2frecords','private.pdf','manifest.json/extra','unknown/page/1.png','code-of-conduct-educational/page/22.png','code-of-conduct-educational/page/0.png','code-of-conduct-educational/page/10000.png'])assert.notEqual((await fetch(origin+prefix+probe)).status,200);
 }finally{await new Promise(r=>server.close(r))}
});
test('manager other files guides, real original PDF page navigation, QR, download and Home on Chromium and WebKit',{timeout:120000},async()=>{
 const html=require('../server-development/hosted-app-surface.cjs').apply(require('../server-development/native-letter-surface.cjs').apply(fs.readFileSync(path.join(raw,'index.html'),'utf8'))),
 types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
 const vendor=require('../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(root),assets=require('../server-development/original-v5-assets.cjs').originalV5Assets(raw),guides=officialGuideAssets(root),manifest=JSON.parse(guides[prefix+'manifest.json'].body);
 let writes=0;const server=http.createServer(async(req,res)=>{let p=new URL(req.url,'http://fixture').pathname;
 if(req.method!=='GET'&&req.method!=='HEAD'){writes++;res.statusCode=403;return res.end()}
 if(await handleOfficialGuidePage(req,res,guides,p))return;
 if(p==='/api/signing/me'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({id:'synthetic-owner',role:'manager',school:'synthetic-school'}))}
 if(p==='/api/signing/records'){res.setHeader('Content-Type','application/json');return res.end('[]')}
 if(p===pfx+'index.html'){res.setHeader('Content-Type',types['.html']);return res.end(html)}
 if(vendor[p]||assets[p]||guides[p]){let a=vendor[p]||assets[p]||guides[p];res.setHeader('Content-Type',a.type);return res.end(a.body)}
 let f;if(p==='/hani-sequential-ui.html')f=path.join(root,p.slice(1));else if(p.startsWith(pfx)&&/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.includes('..')){let rel=p.slice(pfx.length);f=path.join(rel.startsWith('template-previews/')?root:raw,rel)}else if(/^\/hani-[a-z0-9-]+\.js$/.test(p))f=path.join(root,p.slice(1));
 if(f&&fs.existsSync(f)&&fs.statSync(f).isFile()){res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');return res.end(fs.readFileSync(f))}res.statusCode=404;res.end()});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));try{
 for(const [engine,opts,label] of [[chromium,{viewport:{width:1280,height:800}},'desktop'],[webkit,devices['iPad Mini'],'ipad'],[webkit,devices['iPhone 13'],'iphone']]){
 const browser=await engine.launch();try{const context=await browser.newContext(opts),page=await context.newPage(),entry='http://127.0.0.1:'+server.address().port+pfx+'index.html',origin=new URL(entry).origin;
 await page.goto(entry);await page.waitForFunction(()=>typeof db==='object'&&typeof window.HaniRecordCards?.launch==='function'&&!!window.HaniViewGuard);
 await page.locator('.hani-home-main-grid .hani-folder-card').first().waitFor();
 assert.equal(await page.locator('.hani-home-main-grid .hani-folder-card .tile:visible').count(),5);
 await page.locator('#hani-other-files').click();await page.locator('#hani-guide-folder').click();await page.locator('.hani-guide-card').first().waitFor();
 assert.equal(await page.locator('.hani-guide-card').count(),15);assert.equal(page.url(),entry);assert.equal(context.pages().length,1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));const conduct=page.locator('[data-guide-id="code-of-conduct-educational"]');
 await conduct.locator('canvas').waitFor();await conduct.locator('canvas').evaluate(c=>new Promise(resolve=>{const check=()=>c.width>=250&&c.width===c.height?resolve():requestAnimationFrame(check);check()}));
 const pix=await conduct.locator('canvas').evaluate(c=>({w:c.width,h:c.height,data:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)}));
 assert.equal(jsQR(new Uint8ClampedArray(pix.data),pix.w,pix.h).data,origin+prefix+'code-of-conduct-educational.pdf');
 if(process.env.HANI_GUIDE_EVIDENCE){fs.mkdirSync(process.env.HANI_GUIDE_EVIDENCE,{recursive:true});await page.waitForTimeout(3500);await page.screenshot({path:path.join(process.env.HANI_GUIDE_EVIDENCE,label+'-guides.png')})}
 await conduct.locator('.hani-guide-qr').click();await page.locator('#hani-guide-view img[data-guide-page="1"]').waitFor({timeout:40000});assert.equal(page.url(),entry);
 await page.getByRole('button',{name:'التالي',exact:true}).click();await page.locator('#hani-guide-view img[data-guide-page="2"]').waitFor({timeout:20000});
 const canvasStats=await page.locator('#hani-guide-view img').evaluate(async im=>{await im.decode();const c=document.createElement('canvas');c.width=200;c.height=280;const ctx=c.getContext('2d');ctx.drawImage(im,0,0,200,280);const pixel=ctx.getImageData(0,0,200,280).data;let ink=0,leftBlue=0,rightBlue=0;for(let y=50;y<200;y++)for(let x=0;x<200;x++){let i=(y*200+x)*4;if(Math.min(pixel[i],pixel[i+1],pixel[i+2])<200)ink++;if(pixel[i]<60&&pixel[i+1]>70&&pixel[i+1]<170&&pixel[i+2]>100&&pixel[i+2]<210){if(x<75)leftBlue++;if(x>125)rightBlue++}}return {w:im.naturalWidth,h:im.naturalHeight,ink,leftBlue,rightBlue}});
 assert.ok(canvasStats.w>500&&canvasStats.h>500&&canvasStats.ink>100&&canvasStats.leftBlue>5*canvasStats.rightBlue&&canvasStats.leftBlue>500,JSON.stringify(canvasStats));
 const href=await page.getByRole('link',{name:'تنزيل الملف الأصلي'}).getAttribute('href');assert.equal(href,prefix+'code-of-conduct-educational.pdf');const downloaded=Buffer.from(await (await fetch(origin+href)).arrayBuffer());assert.equal(digest(downloaded),manifest.documents.find(x=>x.id==='code-of-conduct-educational').sha256);
 if(process.env.HANI_GUIDE_EVIDENCE){await page.getByRole('button',{name:'السابق',exact:true}).click();await page.locator('#hani-guide-view img[data-guide-page="1"]').waitFor({timeout:20000});await page.screenshot({path:path.join(process.env.HANI_GUIDE_EVIDENCE,label+'-viewer.png')});}
 await page.locator('#back').click();await page.locator('#hani-guide-page').waitFor();await page.getByRole('link',{name:'الاطلاع على الدليل'}).nth(3).click();await page.locator('#hani-guide-view img[data-guide-page="1"]').waitFor({timeout:40000});
 // Direct navigation Home from the open guide, without leaving the manager page.
 await page.locator('[data-hani-destination="home"]').click();await page.locator('.hani-home-main-grid').waitFor();assert.equal(page.url(),entry);assert.equal(context.pages().length,1);assert.equal(await page.locator('#hani-guide-view').count(),0);
 }finally{await browser.close()}
 }
 }finally{await new Promise(r=>server.close(r))}
});
