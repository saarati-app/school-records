'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium,webkit,devices}=require('playwright');
const root=path.join(__dirname,'..'),raw=path.join(root,'v5-original'),prefix='/api/signing/v5-original/';
let sampled=0;async function checkPdf(page){const a=page.locator('.hani-native-review a[download]').first();await a.waitFor({timeout:30000});assert.equal(await a.evaluate(async el=>String.fromCharCode(...new Uint8Array(await (await fetch(el.href)).arrayBuffer()).slice(0,5))),'%PDF-');const img=page.locator('.hani-native-review [data-pdf-rendered] img').first();await img.waitFor({timeout:30000});const stats=await img.evaluate(async im=>{await im.decode();const c=document.createElement('canvas');c.width=160;c.height=220;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,160,220);let d=ctx.getImageData(0,0,160,220).data,ink=0,nonWhite=0,min=255;for(let i=0;i<d.length;i+=4){let p=Math.min(d[i],d[i+1],d[i+2]);min=Math.min(min,p);if(p<200)ink++;if(p<245)nonWhite++;}c.width=1;c.height=1;return {ink,nonWhite,min,width:im.naturalWidth,height:im.naturalHeight}});console.log('PDF_PIXEL_EVIDENCE',++sampled,JSON.stringify(stats));if(stats.ink<40&&process.env.HANI_VISUAL_EVIDENCE){const file=path.join(process.env.HANI_VISUAL_EVIDENCE,'blank-debug-'+sampled);fs.mkdirSync(process.env.HANI_VISUAL_EVIDENCE,{recursive:true});fs.writeFileSync(file+'.pdf',Buffer.from(await a.evaluate(async el=>Array.from(new Uint8Array(await (await fetch(el.href)).arrayBuffer())))));await page.screenshot({path:file+'.png',fullPage:true});}assert.ok(stats.ink>=40&&stats.nonWhite>=100,'PDF rendered blank rather than real document '+JSON.stringify(stats));}
test('home navigation closes true native PDF previews and daily tasks never leak out of home', {timeout:120000},async()=>{
const html=require('../server-development/native-letter-surface.cjs').apply(fs.readFileSync(path.join(raw,'index.html'),'utf8')),types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
const vendor=require('../server-development/pdf-preview-vendor-assets.cjs').pdfPreviewVendorAssets(root),assets=require('../server-development/original-v5-assets.cjs').originalV5Assets(raw);let posts=0;
const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://fixture').pathname;if(req.method!=='GET'&&req.method!=='HEAD'){posts++;res.statusCode=403;return res.end()}
 if(p==='/api/signing/me'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({id:'synthetic-owner',role:'manager'}))}
 if(p==='/api/signing/paper-attendance/template.pdf'){res.setHeader('Content-Type','application/pdf');return res.end(assets[prefix+'templates4985/identity-03.pdf'].body)}
 if(p==='/api/signing/records'){res.setHeader('Content-Type','application/json');return res.end('[]')}
 if(p==='/api/signing/attendance/period-workflow/daily-data'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({students:[]}))}
 if(p===prefix+'index.html'){res.setHeader('Content-Type',types['.html']);return res.end(html)}
 if(vendor[p]||assets[p]){let a=vendor[p]||assets[p];res.setHeader('Content-Type',a.type);return res.end(a.body)}
 let f;if(p==='/hani-sequential-ui.html')f=path.join(root,p.slice(1));else if(p.startsWith(prefix)&&/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.includes('..')){let rel=p.slice(prefix.length);f=path.join(rel.startsWith('template-previews/')?root:raw,rel)}
 else if(/^\/hani-[a-z0-9-]+\.js$/.test(p))f=path.join(root,p.slice(1));
 if(f&&fs.existsSync(f)&&fs.statSync(f).isFile()){res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');return res.end(fs.readFileSync(f))}
 res.statusCode=404;res.end();
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{await Promise.all([[chromium,{viewport:{width:390,height:844}}],[webkit,devices['iPad Mini']]].map(async ([engine,opts])=>{
 const browser=await engine.launch();try{const context=await browser.newContext(opts),page=await context.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port+prefix+'index.html');
 await page.waitForFunction(()=>typeof db==='object'&&typeof window.HaniRecordCards?.launch==='function'&&!!window.HaniViewGuard);
 const entry=page.url(),main=page.locator('[data-hani-destination="home"]'),tasks=page.locator('#portalBadge47:visible,#app [data-hani-home-task-panel]:visible');
 await page.locator('#v5-paper-attendance-entry').waitFor();await page.waitForFunction(()=>document.querySelector('#app').dataset.haniHomeTasks==='yes');
 assert.ok(await tasks.count()>0,'home has daily tasks');
 await page.locator('#v5-paper-attendance-entry').locator('..').getByRole('button',{name:'معاينة',exact:true}).click();
 await checkPdf(page);assert.equal(await tasks.count(),0,'home preview hides task strip: '+JSON.stringify(await page.evaluate(()=>({route,appClass:document.getElementById('app').className,appData:document.getElementById('app').dataset.haniHomeTasks,preview:!!document.querySelector('#app .hani-preview-pane'),visible:[...document.querySelectorAll('#portalBadge47,[data-hani-home-task-panel]')].map(e=>({id:e.id,cls:e.className,hidden:e.hidden,rendered:e.getBoundingClientRect().height,display:getComputedStyle(e).display,parents:[e.parentElement?.outerHTML.slice(0,150),e.parentElement?.parentElement?.outerHTML.slice(0,120)],text:e.textContent.slice(0,150)}))}))));
 await page.waitForTimeout(31000);assert.equal(await tasks.count(),0,'home preview still hides task strip after actual 15s/30s timers');
 await main.click();await page.waitForFunction(()=>route==='home'&&!document.querySelector('#app .hani-preview-pane')&&!document.querySelector('#app').classList.contains('hani-preview-open'));
 await page.locator('#v5-paper-attendance-entry:visible').waitFor();assert.ok(await tasks.count()>0,'home restores daily tasks');assert.equal(page.url(),entry);
 await page.evaluate(()=>go('cat0'));await page.waitForSelector('[data-template-preview="identity-03"]');assert.equal(await tasks.count(),0,'daily register is not home');
 await page.locator('[data-template-preview="identity-03"]').locator('..').locator('..').getByRole('button',{name:/معاينة/}).first().click();
 await checkPdf(page);assert.equal(await tasks.count(),0,'category preview hides home strip');
 await main.click();await page.waitForFunction(()=>route==='home'&&!document.querySelector('#app .hani-preview-pane'));assert.ok(await tasks.count()>0);
 for(const route of ['records','cat0','cat1','cat2','cat3','cat4','letters','settings']){await page.evaluate(r=>go(r),route);await page.waitForTimeout(100);assert.equal(await tasks.count(),0,route+' must not show daily strip');}
 assert.equal(context.pages().length,1);assert.equal(page.url(),entry);console.log('HANI_HOME_PREVIEW_NAV_OK',engine.name(),opts.viewport?.width);
 }finally{await browser.close()}
}))}finally{await new Promise(r=>server.close(r))}
});