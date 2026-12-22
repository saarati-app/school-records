'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const root=path.join(__dirname,'..');
test('served raw V5 uses canonical number in real PDF canvas and binary output',async()=>{
 const raw=path.join(root,'v5-original'),script=fs.readFileSync(path.join(root,'v5-central-letter.js'));
 const html=require('../server-development/native-letter-surface.cjs').apply(fs.readFileSync(path.join(raw,'index.html'),'utf8')).replace('</body>','<script src="v5-central-letter.js"></script></body>');
 const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
 let posted=null,browser,central=null,linked=false;
 const provision=(req,res,body)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));};
 const server=http.createServer(async(req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/api/signing/legacy-stage/bindings')return provision(req,res,{staff:[{id:'fixture-teacher',name:'معلم تجريبي'}],accounts:[{id:'teacher-account'}],bindings:linked?[{source:'fixture-teacher',target:'teacher-account',active:true}]:[]});
  if(p==='/api/signing/records'&&req.method==='POST'){const chunks=[];for await(const chunk of req)chunks.push(chunk);central=JSON.parse(Buffer.concat(chunks));return provision(req,res,{...central,transactionNumber:'42'});}
  if(p.startsWith('/api/signing/records/')){if(central&&p.endsWith('/'+central.id))return provision(req,res,{...central,transactionNumber:'42'});res.statusCode=404;return res.end();}
  if(p==='/hani-sequential-ui.html'){return res.end('synthetic central signing landing');}
  if(p==='/api/signing/me')return provision(req,res,{id:'synthetic-owner',role:'manager'});
  if(p==='/api/signing/legacy-stage/letter'&&req.method==='POST'){const chunks=[];for await(const chunk of req)chunks.push(chunk);posted=JSON.parse(Buffer.concat(chunks));return provision(req,res,{id:posted.letter.id,number:'42',date:'2026-12-23'});}
  if(p==='/api/signing/v5-original/index.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
  if(p==='/api/signing/v5-original/v5-central-letter.js'){res.setHeader('Content-Type','application/javascript');return res.end(script);}
  if(p.startsWith('/api/signing/v5-original/')&&/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.includes('..')){const f=path.join(raw,p.slice('/api/signing/v5-original/'.length));if(fs.existsSync(f)&&fs.statSync(f).isFile()){res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');return res.end(fs.readFileSync(f));}}
  res.statusCode=404;res.end();
 });
 try{
  await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});
  browser=await chromium.launch({headless:true,...(process.env.HANI_CHROMIUM?{executablePath:process.env.HANI_CHROMIUM}:{}),args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:850,height:1000}});
  await page.addInitScript(()=>{window.haniTestCanvas=[];const original=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.haniTestCanvas.push(String(t));return original.call(this,t,...a)};});
  await page.goto('http://127.0.0.1:'+server.address().port+'/api/signing/v5-original/index.html');
  await page.waitForFunction(()=>typeof db==='object'&&typeof pdf==='function'&&typeof window.HaniConfirmCentralLetter==='function');
  const offline=await page.context().setOffline(true).then(()=>page.evaluate(async()=>{
   const item={id:'offline-letter',assignment:false,title:'Offline test',recipient:'Fixture',body:'Unsent',number:null,date:'2026-12-22',centralLetterNumberRequired:true};
   db.letters.push(item);
   let rejected=false,blocked=false;try{await window.HaniConfirmCentralLetter(item.id)}catch{rejected=true}
   try{doc('letters',item)}catch{blocked=true}
   return {number:item.number,rejected,blocked};
  }));
  assert.deepEqual(offline,{number:null,rejected:true,blocked:true});
  assert.equal(posted,null);
  await page.context().setOffline(false);
  const form=await page.evaluate(()=>{go('letters');document.querySelector('[data-go=newLetter]').click();return {recipient:document.querySelector('[name=recipient]').value,label:document.querySelector('[name=recipient]').parentElement.textContent.trim(),topic:document.querySelector('[name=title]').parentElement.textContent.trim(),sender:document.querySelector('#editor').textContent.includes('من: مدير مدرسة الحني الابتدائية'),required:document.querySelector('[name=recipient]').required}});assert.deepEqual(form,{recipient:'',label:'إلى',topic:'الموضوع',sender:true,required:true});
  const out=await page.evaluate(async()=>{
   const pending={id:'browser-fixture',assignment:false,letterIdentityVersion:1,title:'Synthetic title',recipient:'Fixture',body:'Synthetic content',number:null,date:'2026-12-22',centralLetterNumberRequired:true};
   let blocked=false;try{doc('letters',pending)}catch{blocked=true}
   db.letters.push(pending);
   await window.HaniConfirmCentralLetter(pending.id);
   const view=doc('letters',pending),blob=await pdf(view),signature=new TextDecoder().decode(await blob.slice(0,5).arrayBuffer());
   return {blocked,path:view.path,header:view.pages[0].header4955,canvas:window.haniTestCanvas,signature,bytes:blob.size,date:pending.date,numeric:hij(pending.date)};
  });
  assert.equal(posted.expectedAccount,'synthetic-owner');assert.equal(posted.letter.id,'browser-fixture');assert.equal(out.blocked,true);
  assert.equal(out.signature,'%PDF-');assert.ok(out.bytes>1000);assert.match(out.path,/- 42\.pdf$/);
  assert.equal(out.header[0],'الرقم: ٤٢');assert.match(out.numeric,/^[٠-٩]{2}-[٠-٩]{2}-[٠-٩]{4}$/);
  assert.ok(out.canvas.some(x=>x.includes('الرقم: ٤٢')),JSON.stringify(out.canvas.slice(0,20)));
  assert.ok(out.canvas.includes('من: مدير مدرسة الحني الابتدائية'));assert.ok(out.canvas.includes('إلى: Fixture'));assert.ok(out.canvas.includes('الموضوع: Synthetic title'));assert.ok(!out.canvas.some(x=>x.includes('سعادة')));
  const assignment=await page.evaluate(async()=>{window.haniTestCanvas=[];db.staff.push({id:'fixture-teacher',name:'معلم تجريبي',roles:[]});const item={id:'assignment-fixture',assignment:true,letterIdentityVersion:1,title:'تكليف معلم بمهام المدير',recipient:'الجهة التجريبية',teacher:'fixture-teacher',reason:'دورة تدريبية',from:'2026-12-23',to:'2026-12-24',number:null,date:'2026-12-22',centralLetterNumberRequired:true};db.letters.push(item);await window.HaniConfirmCentralLetter(item.id);const view=doc('letters',item),blob=await basePdf12(view);return {bytes:blob.size,canvas:window.haniTestCanvas,path:view.path,positions:view.letterSigningPositions,sourceId:view.id,teacherSourceId:view.teacherSourceId,identity:view.letterIdentityVersion};});
  assert.equal(posted.letter.id,'assignment-fixture');assert.match(assignment.path,/- 42\.pdf$/);assert.ok(assignment.bytes>1000);assert.ok(assignment.canvas.includes('تكليف معلم بالقيام بأعمال مدير المدرسة'));assert.ok(assignment.canvas.includes('إلى: الجهة التجريبية'));assert.ok(assignment.canvas.includes('إقرار المعلم المكلف بالاطلاع والاستلام'));assert.ok(assignment.canvas.includes('المعلم المكلف: معلم تجريبي'));assert.ok(assignment.canvas.includes('دورة تدريبية'));assert.equal(assignment.sourceId,'assignment-fixture');assert.equal(assignment.teacherSourceId,'fixture-teacher');assert.equal(assignment.identity,1);assert.deepEqual(assignment.positions.map(p=>p.slot),['manager','teacher']);assert.ok(assignment.positions.every(p=>p.page>=1&&p.x>=0&&p.y>=0&&p.w>0&&p.h>0&&p.x+p.w<=1&&p.y+p.h<=1));assert.ok(assignment.positions[1].page>assignment.positions[0].page||assignment.positions[1].y>assignment.positions[0].y+assignment.positions[0].h);
  const blockedBinding=await page.evaluate(async()=>{try{await HaniOpenCentralAssignment('assignment-fixture');return ''}catch(e){return e.message}});assert.match(blockedBinding,/اربط المعلم/);assert.equal(central,null);
  linked=true;
  await page.evaluate(()=>showDoc('letters',db.letters.find(x=>x.id==='assignment-fixture')));
  const open=page.getByRole('button',{name:'فتح التوقيع التتابعي والاعتماد'});await open.waitFor();
  await Promise.all([page.waitForURL('**/hani-sequential-ui.html?portal=1&v5=1&record=*'),open.click()]);
  const expected='v5-native-'+require('node:crypto').createHash('sha256').update('synthetic-owner\nletters\nassignment-fixture').digest('hex');
  assert.equal(central.id,expected);assert.deepEqual(central.slots.map(x=>[x.id,x.account]),[['manager','synthetic-owner'],['teacher','teacher-account']]);assert.equal(Buffer.from(central.source.pdf,'base64').subarray(0,5).toString(),'%PDF-');assert.equal(central.source.positions.length,2);
  console.log('HANI_NATIVE_ASSIGNMENT_REAL_ENTRY_BOUND_TEACHER_PASS');
  const [day,month,year]=out.numeric.split('-');
  assert.equal(out.header[1],'التاريخ: '+out.numeric);
  assert.ok(out.canvas.includes('التاريخ: \u2066'+year+'/'+month+'/'+day+'\u2069'),JSON.stringify(out.canvas.slice(0,20)));
 }finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
});
