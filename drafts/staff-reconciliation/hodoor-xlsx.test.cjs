'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),ExcelJS=require('exceljs'),{decode}=require('./hodoor-xlsx.cjs'),{preview}=require('./hodoor-import.cjs');
async function book(rows,{date1904=false}={}){const w=new ExcelJS.Workbook();w.properties.date1904=date1904;const s=w.addWorksheet('Synthetic');s.addRow(['Name','Date','State']);for(const r of rows)s.addRow(r);return Buffer.from(await w.xlsx.writeBuffer())}
test('real XLSX bytes: select named sheet, preserve dates and rows; explicit preview maps attendance',async()=>{
 const bytes=await book([['One','13/12/2026','Absent'],['One','13/12/2026','Absent']]);
 const meta=await decode(bytes);assert.deepEqual(meta.sheets,[{name:'Synthetic',rows:3,columns:3}]);assert.equal(meta.rows,undefined);
 const x=await decode(bytes,{worksheet:'Synthetic'});assert.deepEqual(x.header,['Name','Date','State']);assert.equal(x.fileDigest,meta.fileDigest);
 const p=preview({...x,mapping:{teacher:0,day:1,state:2},teacherMap:{One:'t1'},statusMap:{Absent:'absent'},dateFormat:'day-month-year'});
 assert.equal(p.events.length,1);assert.equal(p.provenance.length,2);assert.equal(p.events[0].day,'2026-12-13');
});
test('reject non-XLSX, unsupported 1904 dates, formula cells and oversized compressed file',async()=>{
 await assert.rejects(decode(Buffer.from('not a workbook')));
 await assert.rejects(decode(Buffer.alloc(5*1024*1024+1)));
 await assert.rejects(decode(await book([['One','13/12/2026','Absent']],{date1904:true})));
 await assert.rejects(decode(await book([['One','13/12/2026',{formula:'=1+1',result:2}]]),{worksheet:'Synthetic'}));
});
test('explicit worksheet selection, numeric serial and formatted calendar date remain distinct',async()=>{
 const b=await book([['One',46369,'Absent'],['One',new Date('2026-12-13T00:00:00Z'),'Absent']]);await assert.rejects(decode(b,{worksheet:'missing'}));
 const x=await decode(b,{worksheet:'Synthetic'});assert.equal(typeof x.rows[0][1],'number');assert.equal(x.rows[1][1],'2026-12-13');
});
test('actual workbook worksheets produce stable distinct source indices',async()=>{
 const w=new ExcelJS.Workbook();for(const name of ['First','Second']){const s=w.addWorksheet(name);s.addRow(['Name','Date','State']);s.addRow(['One','13/12/2026','Absent']);}
 const bytes=Buffer.from(await w.xlsx.writeBuffer());
 const a=await decode(bytes,{worksheet:'First'}),b=await decode(bytes,{worksheet:'Second'});
 assert.equal(a.fileDigest,b.fileDigest);assert.equal(a.worksheetIndex,1);assert.equal(b.worksheetIndex,2);
});
