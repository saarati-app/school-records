'use strict';
// In restored integrated fixture, call after the manager and assigned teacher
// have signed chosen assignment, before closing tp or teacherView. Each
// argument is supplied by disposable existing real-app fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{PDFDocument}=require('pdf-lib'),{createHash}=require('node:crypto');
const digest=x=>createHash('sha256').update(x).digest('hex');
module.exports=async function questionWorkflow({origin,chosen,t,m,done,tHeaders,managerHeader,otherHeaders,supervisorHeaders,parentHeaders,tp,page,pool}){
  const base='/api/signing/exam-question-files/'+chosen.id,post=(action,headers,payload)=>fetch(origin+base+'/'+action,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(payload)}),get=(headers,tail='')=>fetch(origin+base+tail,{headers});
  const modelRes=await get(tHeaders);assert.equal(modelRes.status,200,await modelRes.clone().text());const model=await modelRes.json();assert.ok(model.tasks.length>0);assert.ok(model.tasks.every(t=>t.file===null&&t.code.startsWith('question:')));
  for(const hdr of [otherHeaders,supervisorHeaders,parentHeaders,{...tHeaders,'X-Hani-Semester':'2'}])assert.ok([403,404,409].includes((await get(hdr)).status));
  const task=model.tasks[0],doc=await PDFDocument.create();doc.addPage().drawText('Synthetic question and answer fixture only');const questionPDF=Buffer.from(await doc.save({useObjectStreams:false}));
  const file={name:'synthetic-question.pdf',type:'application/pdf',data:questionPDF.toString('base64')},payload={expectedAccount:t.id,recordVersion:done.version,code:task.code,expectedRevision:0,file};
  assert.equal((await post('upload',tHeaders,{...payload,code:'question:'+'0'.repeat(64)})).status,404);
  assert.equal((await post('upload',tHeaders,{...payload,file:{...file,data:Buffer.from('not pdf').toString('base64')}})).status,400);
  assert.equal((await post('upload',managerHeader,{...payload,expectedAccount:m.id})).status,403);
  await tp.reload();await tp.getByRole('heading',{name:'تسليم ملفات الأسئلة ونماذج الإجابة (سري)'}).waitFor();
  const teacherCard=tp.locator('.exam-question-files article').first();
  const templateDownload=tp.waitForEvent('download'),templateWait=tp.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/template'));
  await teacherCard.getByRole('button',{name:'تنزيل قالب الأسئلة ونموذج الإجابة الفارغ'}).click();
  const templateRes=await templateWait;assert.equal(templateRes.status(),200);const templateBytes=fs.readFileSync(await (await templateDownload).path());assert.equal((await PDFDocument.load(templateBytes)).getPageCount(),2);
  const extract=b=>{const x=require('node:child_process').spawnSync('pdftotext',['-layout','-','-'],{input:b});assert.equal(x.status,0);return x.stdout.toString('utf8').normalize('NFKC');};
  assert.equal(task.code,require('../server-development/exam-control-records.cjs').questionCode(task.metadata.grade,task.metadata.subject,task.metadata.model));assert.ok(extract(templateBytes).includes(task.metadata.subject));
  if(process.env.HANI_EXAM_PROOF_DIR)fs.writeFileSync(path.join(process.env.HANI_EXAM_PROOF_DIR,'proof-question-template.pdf'),templateBytes);
  const taskQuery='?code='+encodeURIComponent(task.code);
  assert.equal((await get(tHeaders,'/template?code='+encodeURIComponent('question:'+'0'.repeat(64)))).status,404);
  assert.equal((await get(tHeaders,'/receipt'+taskQuery+'&revision=1')).status,409);
  for(const h of [otherHeaders,supervisorHeaders,parentHeaders,{...tHeaders,'X-Hani-Semester':'2'}])assert.ok([403,404,409].includes((await get(h,'/template'+taskQuery)).status));
  await teacherCard.locator('input[type=file]').setInputFiles({name:file.name,mimeType:file.type,buffer:questionPDF});
  const up=tp.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/upload')&&r.request().method()==='POST');await teacherCard.getByRole('button',{name:'تسليم PDF'}).click();const uploaded=await up;assert.equal(uploaded.status(),200,await uploaded.text());const f=await uploaded.json();assert.equal(f.sha256,digest(questionPDF));assert.equal(f.revision,1);assert.equal(f.decision,'pending');
  const receiptDownload=tp.waitForEvent('download'),receiptWait=tp.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/receipt'));await teacherCard.getByRole('button',{name:'تنزيل بيان التسليم الإلكتروني'}).click();const receiptRes=await receiptWait;assert.equal(receiptRes.status(),200);const receiptBytes=fs.readFileSync(await (await receiptDownload).path());assert.equal((await PDFDocument.load(receiptBytes)).getPageCount(),1);assert.ok(extract(receiptBytes).replace(/[\s\p{Cf}]/gu,'').includes(f.sha256));assert.ok(extract(receiptBytes).includes('synthetic-question.pdf'));
  for(const h of [otherHeaders,supervisorHeaders,parentHeaders,{...tHeaders,'X-Hani-Semester':'2'}])assert.ok([403,404,409].includes((await get(h,'/receipt'+taskQuery+'&revision=1')).status));
  const dl=await get(managerHeader,'/file?code='+encodeURIComponent(task.code)+'&revision=1');assert.equal(dl.status,200);assert.match(dl.headers.get('content-disposition'),/^attachment/);assert.equal(dl.headers.get('cache-control'),'no-store');assert.equal(digest(Buffer.from(await dl.arrayBuffer())),f.sha256);
  for(const h of [otherHeaders,supervisorHeaders,parentHeaders])assert.ok([403,404].includes((await get(h,'/file?code='+encodeURIComponent(task.code)+'&revision=1')).status));
  const review=(revision,sha256,decision,note)=>({expectedAccount:m.id,recordVersion:done.version,code:task.code,revision,sha256,decision,note});
  assert.equal((await post('review',tHeaders,{...review(1,f.sha256,'accepted',''),expectedAccount:t.id})).status,403);
  await page.goto(origin+'/clean-v5/index.html?role=manager&view=task&id='+chosen.id+'&workspaceYear=1448&workspaceSemester=1');await page.getByRole('heading',{name:'تسليم ملفات الأسئلة ونماذج الإجابة (سري)'}).waitFor();
  const managerCard=page.locator('.exam-question-files article').first();await managerCard.getByRole('checkbox').check();await managerCard.locator('textarea').fill('Synthetic review: revise answer page');
  const rev=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/review')&&r.request().method()==='POST');await managerCard.getByRole('button',{name:'إعادة للمعلم'}).click();const rejected=await rev;assert.equal(rejected.status(),200,await rejected.text());assert.equal((await rejected.json()).decision,'rejected');
  await tp.reload();await tp.getByText('أعيد للتعديل',{exact:true}).waitFor();
  const newPDF=await PDFDocument.create();newPDF.addPage().drawText('Synthetic revised answer file only');const newBytes=Buffer.from(await newPDF.save({useObjectStreams:false}));const newFile={...file,name:'synthetic-question-revised.pdf',data:newBytes.toString('base64')};
  const concurrent=await Promise.all([post('upload',tHeaders,{...payload,expectedRevision:1,file:newFile}),post('upload',tHeaders,{...payload,expectedRevision:1,file:newFile})]);assert.ok(concurrent.every(r=>r.status===200));const finals=await Promise.all(concurrent.map(r=>r.json()));assert.equal(finals[0].revision,2);assert.equal(finals[0].sha256,finals[1].sha256);
  assert.equal((await post('review',managerHeader,review(1,f.sha256,'accepted',''))).status,409);
  await page.reload();await page.getByRole('heading',{name:'تسليم ملفات الأسئلة ونماذج الإجابة (سري)'}).waitFor();const managerFinal=page.locator('.exam-question-files article').first();await managerFinal.getByRole('checkbox').check();const acceptedWait=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/review')&&r.request().method()==='POST');await managerFinal.getByRole('button',{name:'اعتماد الاستلام'}).click();const acceptedRes=await acceptedWait;assert.equal(acceptedRes.status(),200,await acceptedRes.text());assert.equal((await acceptedRes.json()).decision,'accepted');
  const finalReceiptDownload=page.waitForEvent('download'),finalReceiptWait=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/receipt'));await managerFinal.getByRole('button',{name:'تنزيل بيان التسليم الإلكتروني'}).click();const finalReceiptRes=await finalReceiptWait;assert.equal(finalReceiptRes.status(),200);const finalReceiptBytes=fs.readFileSync(await (await finalReceiptDownload).path());assert.equal((await PDFDocument.load(finalReceiptBytes)).getPageCount(),1);assert.ok(extract(finalReceiptBytes).replace(/[\s\p{Cf}]/gu,'').includes(digest(newBytes)));assert.ok(extract(finalReceiptBytes).includes('synthetic-question-revised.pdf'));assert.equal((await get(managerHeader,'/receipt'+taskQuery+'&revision=1')).status,409);
  if(process.env.HANI_EXAM_PROOF_DIR)fs.writeFileSync(path.join(process.env.HANI_EXAM_PROOF_DIR,'proof-question-receipt.pdf'),finalReceiptBytes);
  assert.equal((await post('upload',tHeaders,{...payload,expectedRevision:2,file})).status,409);
  const hist=await pool.query('SELECT revision,decision,sha256 FROM hani_exam_question_files WHERE record=$1 AND task_code=$2 ORDER BY revision',[chosen.id,task.code]);assert.deepEqual(hist.rows.map(r=>[r.revision,r.decision]),[[1,'rejected'],[2,'accepted']]);
  assert.equal(hist.rows[1].sha256,digest(newBytes));console.log('EXAM_CONFIDENTIAL_QUESTION_PDF_TEACHER_UI_MANAGER_REVIEW_REJECT_REUPLOAD_ACCEPT_HASH_EXACT_CONCURRENT_ROLE_TERM_PASS');console.log('EXAM_QUESTION_TEMPLATE_TWO_PAGES_AND_ACTUAL_RECEIPT_UI_HASH_MODEL_SCOPE_PASS');
};
