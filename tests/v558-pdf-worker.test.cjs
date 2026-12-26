'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const pdf=require('../server-development/accountability-pdf.cjs');
const text=b=>execFileSync('pdftotext',['-','-'],{input:b,encoding:'utf8'});
test('worker reuses interpreter for distinct content, two bounded lanes, abort on invalid frame, continue fresh', {timeout:30000},async()=>{
 const make=n=>'<html dir="rtl"><meta charset=utf-8><style>@page{size:A4;margin:20mm}h1{font-family:Noto Sans Arabic}</style><h1>اختبار عربي</h1><p dir="ltr">FIXTURE-'+n+'</p><img style="width:40mm" src="'+pdf.logo+'"></html>';
 const t0=performance.now(),first=await pdf.renderHtml(make('ONE')),firstMs=Math.round(performance.now()-t0),before=pdf.workerStats();
 const t1=performance.now(),second=await pdf.renderHtml(make('TWO')),warmMs=Math.round(performance.now()-t1);assert.match(text(first),/FIXTURE-ONE/);assert.match(text(second),/FIXTURE-TWO/);assert.doesNotMatch(text(second),/FIXTURE-ONE/);assert.equal(pdf.workerStats().startedWorkers,before.startedWorkers);assert.ok(pdf.workerStats().warmJobs>before.warmJobs);
 const outputs=await Promise.all(['THREE','FOUR','FIVE'].map(n=>pdf.renderHtml(make(n))));for(let i=0;i<outputs.length;i++)assert.match(text(outputs[i]),new RegExp('FIXTURE-'+['THREE','FOUR','FIVE'][i]));assert.ok(pdf.workerStats().live<=2);
 await assert.rejects(()=>pdf.renderHtml(make('FAILED'),{schoolStamp:{type:'image/png',data:'invalid'}}),e=>e.status===503);
 const again=await pdf.renderHtml(make('AFTER'));assert.match(text(again),/FIXTURE-AFTER/);assert.doesNotMatch(text(again),/FIXTURE-FAILED/);assert.ok(pdf.workerStats().live<=2);
 console.log('HANI_V558_DISTINCT_RENDERER_COLD_WARM_MS',JSON.stringify({firstMs,warmMs,worker:pdf.workerStats()}));
})
