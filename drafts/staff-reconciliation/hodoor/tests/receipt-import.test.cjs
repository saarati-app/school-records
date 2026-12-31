'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {readReceipt,resolvePair,openReceiptImport}=require('../server/receipt-import.cjs'),core=require('../server/reconcile.cjs');
const python=process.platform==='win32'?'python.exe':'python3';
test('real receipt workbooks, stable numeric codes, replay, wrong-day and unknown bindings',async()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'receipt-test-'));
 try{
  const dir=path.join(home,'.hani-hodoor-acceptance');fs.mkdirSync(dir);
  execFileSync(python,[path.join(__dirname,'pair-fixture.py'),home,'make']);
  const f=name=>fs.readFileSync(path.join(home,'Downloads',name+'.xlsx')).toString('base64');
  const receive=(attendance,permissions,extra={})=>JSON.parse(execFileSync(python,['-I','-B',path.join(__dirname,'../server/pair.py'),dir],{input:JSON.stringify({attendance,permissions,...extra}),stdio:['pipe','pipe','pipe']}));
  const receipt=receive(f('attendance'),f('permissions'));
  assert.equal(receipt.state,'pending-review');assert.equal(receipt.from,'2026-12-31');
  assert.equal(receive(f('attendance'),f('permissions')).id,receipt.id);
  assert.throws(()=>receive(f('attendance'),f('permissions'),{from:'2027-01-01',to:'2027-01-02'}));
  // Reordered, renamed input: TEST-A and TEST-B retain their original codes.
  execFileSync(python,['-c',`from openpyxl import load_workbook
from pathlib import Path
import sys
p=Path(sys.argv[1])
w=load_workbook(p/'attendance.xlsx'); s=w.active
rows=list(s.values); s.delete_rows(5,s.max_row-4)
for r in reversed(rows[4:]):
 r=list(r);r[1]='اسم مختلف';s.append(r)
w.save(p/'reordered.xlsx')
w=load_workbook(p/'permissions.xlsx');w.active.cell(5,8,'2027-01-01');w.active.cell(5,9,'2027-01-01');w.save(p/'wrongday.xlsx')
`,path.join(home,'Downloads')]);
  assert.equal(receive(f('reordered'),f('permissions')).id,receipt.id);
  assert.throws(()=>receive(f('attendance'),f('wrongday')));
  const next=receive(f('next'),f('permissions'));
  const p=await readReceipt(receipt.id,dir),q=await readReceipt(next.id,dir);
  assert.deepEqual(p.attendance.map(x=>x.teacher),[1,2]);assert.deepEqual(q.attendance.map(x=>x.teacher),[2,3]);
  const map=new Map([[1,'t1'],[2,'t2'],[3,'t3']]);const b=resolvePair(p,map);
  assert.equal(b.attendance[0].teacher,'t1');assert.equal(b.permissions[0].teacher,'t2');
  assert.throws(()=>resolvePair(q,new Map([[2,'t2']])),/mapping/);
  assert.throws(()=>resolvePair(p,new Map([[1,'t1'],[2,'t1']])),/Ambiguous/);
  let s=core.ingest(core.newStore(),b).store;
  assert.equal(core.ingest(s,b).same,3);
  assert.equal(core.ingest(s,resolvePair(q,map)).adds,1);
  execFileSync(python,['-c',`from openpyxl import load_workbook
from pathlib import Path
import sys
p=Path(sys.argv[1])
for name,identity in [('four','TEST-D'),('five','TEST-E')]:
 w=load_workbook(p/'next.xlsx');w.active.cell(5,1,identity);w.save(p/(name+'.xlsx'))
`,path.join(home,'Downloads')]);
  const fourth=await readReceipt(receive(f('four'),f('permissions')).id,dir);
  const fifth=await readReceipt(receive(f('five'),f('permissions')).id,dir);
  assert.deepEqual(fourth.attendance.map(x=>x.teacher),[2,4]);
  assert.deepEqual(fifth.attendance.map(x=>x.teacher),[2,5]);
  // An inactive mapping is omitted from the active directory, never reassigned.
  assert.throws(()=>resolvePair(q,new Map([[2,'t2'],[5,'t5']])),/mapping/);
  assert.equal(resolvePair(fifth,new Map([[2,'t2'],[5,'t5']])).attendance[1].teacher,'t5');
  assert.doesNotMatch(JSON.stringify(p),/TEST-|اسم وهمي|REQ-/);
  await assert.rejects(readReceipt('f'.repeat(64),dir),/Receipt unavailable/);
 }finally{fs.rmSync(home,{recursive:true,force:true})}
});
test('school and manager gate before reading receipt',async()=>{
 let reads=0;
 const pool={connect:async()=>({release(){},query:async()=>({rowCount:0,rows:[]})})};
 const s=openReceiptImport(pool,{read:async()=>{reads++;throw Error('must not read')}});
 await assert.rejects(s.preview({id:'teacher'},'e'.repeat(64)),/Synthetic manager/);
 await assert.rejects(s.preview({id:'acceptance-manager'},'e'.repeat(64)),/Synthetic database/);
 assert.equal(reads,0);
});
test('multi-day and untimed permissions remain documented source references, never invent daily durations',async()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'range-receipt-'));
 try{
  const dir=path.join(home,'.hani-hodoor-acceptance');fs.mkdirSync(dir);
  execFileSync(python,['-c',`from openpyxl import Workbook
from pathlib import Path
import sys
p=Path(sys.argv[1])
def save(name,headers,rows):
 w=Workbook();s=w.active;s.append([]);s.append(['SYNTHETIC']);s.append([]);s.append(headers)
 for r in rows:s.append(r)
 w.save(p/name)
save('attendance.xlsx',['السجل المدني','التاريخ','حالة التحضير','توقيت الحضور','توقيت الإنصراف'],[
 ['TEST-A','2026-12-30','غياب','-','-'],['TEST-A','2026-12-31','مكتمل','07:00','11:33'],['TEST-A','2027-01-03','مكتمل','06:45','11:33']])
save('permissions.xlsx',['رقم الطلب','السجل المدني','حالة الطلب','نوع الطلب','من وقت','إلى وقت','من تاريخ','إلى تاريخ'],[
 ['REQ-X','TEST-A','مقبول','مهمة عمل','08:00','09:00','2026-12-29','2027-01-02'],
 ['REQ-Y','TEST-A','مقبول','مهمة عمل','-','-','2027-01-03','2027-01-03']])
`,home]);
  const payload=Object.fromEntries(['attendance','permissions'].map(k=>[k,fs.readFileSync(path.join(home,k+'.xlsx')).toString('base64')]));
  const receive=()=>JSON.parse(execFileSync(python,['-I','-B',path.join(__dirname,'../server/pair.py'),dir],{input:JSON.stringify(payload),stdio:['pipe','pipe','pipe']}));
  const r=receive();assert.equal(receive().id,r.id);
  const stored=await readReceipt(r.id,dir);
  assert.equal(stored.permissions.length,5);
  assert(stored.permissions.every(p=>p.from==='-'&&p.to==='-'));
  assert.equal(stored.permissions[0].originFromDay,'2026-12-29');assert.equal(stored.permissions[0].originFromClock,'08:00');
  const decoded=resolvePair(stored,new Map([[1,'t1']])),st=core.ingest(core.newStore(),decoded).store;
  const context={schedule:{'2026-12-31':{from:'06:45',to:'11:33'},'2027-01-03':{from:'06:45',to:'11:33'}}};
  const events=core.events(st,context);assert.equal(events.length,2);
  assert.equal(events.find(e=>e.type==='absence').red,false);assert.equal(events.find(e=>e.type==='late').red,true);
  const report=require('../server/reports.cjs').view(st,context,{actor:{role:'teacher',id:'t1'},teacher:'t1',termFrom:'2026-12-30',termTo:'2027-01-03',financialYear:'2027'});
  assert.equal(report.counts.acceptedMinutes,0);assert.equal(report.counts.rejectedMinutes,0);assert.equal(report.counts.absenceDays,1);
  assert.equal(report.timeReport.flatMap(x=>x.incidents).filter(x=>x.نوع==='طلب استئذان (حضوري)').length,3);
  assert(report.timeReport.flatMap(x=>x.incidents).filter(x=>x.نوع==='طلب استئذان (حضوري)').every(x=>x.مدة_الطلب===null));
  assert.doesNotMatch(JSON.stringify(stored),/TEST-A|REQ-X|REQ-Y/);
 }finally{fs.rmSync(home,{recursive:true,force:true})}
});
