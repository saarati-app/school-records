'use strict';
// Draft: decode synthetic XLSX files on the server, no client or public route yet.
const {createHash}=require('node:crypto');
const ExcelJS=require('exceljs'),yauzl=require('yauzl');
const MAX_FILE=5*1024*1024,MAX_EXPANDED=32*1024*1024,MAX_PARTS=128,MAX_ROWS=20001,MAX_COLS=256,MAX_PART=16*1024*1024;
async function checkedZip(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length<4||buffer.length>MAX_FILE||buffer.readUInt32LE(0)!==0x04034b50)throw Error('Invalid XLSX file');
 await new Promise((resolve,reject)=>{
  yauzl.fromBuffer(buffer,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true},(err,zip)=>{
   if(err)return reject(Error('Invalid XLSX archive'));
   let finished=false,count=0,actual=0,declared=0;const names=new Set();
   const fail=()=>{if(finished)return;finished=true;zip.close();reject(Error('Unsafe or unsupported XLSX archive'))};
   zip.on('error',fail);
   zip.on('end',()=>{if(finished)return;finished=true;if(!names.has('[Content_Types].xml')||!names.has('xl/workbook.xml'))reject(Error('Not an XLSX workbook'));else resolve()});
   zip.on('entry',entry=>{
    const name=entry.fileName;
    if(++count>MAX_PARTS||names.has(name)||entry.generalPurposeBitFlag&1||entry.uncompressedSize>MAX_PART||entry.compressedSize>MAX_FILE||name.includes('..')||name.includes('\\')||name.startsWith('/')||/vbaProject|externalLinks|embeddings|activeX/i.test(name)){fail();return}
    names.add(name);declared+=entry.uncompressedSize;if(declared>MAX_EXPANDED){fail();return}
    if(name.endsWith('/')){zip.readEntry();return}
    zip.openReadStream(entry,(e,stream)=>{
     if(e)return fail();let part=0;
     stream.on('error',fail);stream.on('data',chunk=>{part+=chunk.length;actual+=chunk.length;if(part>MAX_PART||actual>MAX_EXPANDED){stream.destroy();fail()}});
     stream.on('end',()=>{if(!finished)zip.readEntry()});
    });
   });zip.readEntry();
  });
 });
}
function cellValue(cell){
 const v=cell.value;if(v===null||v===undefined)return '';
 if(typeof v==='string'){if(v.length>2000)throw Error('Cell text too long');return v}
 if(typeof v==='number'&&Number.isFinite(v))return v;
 if(v instanceof Date&&Number.isFinite(v.getTime())&&v.toISOString().endsWith('T00:00:00.000Z'))return v.toISOString().slice(0,10);
 // Formulas, hyperlinks, rich text, errors and non-date values need manual correction.
 throw Error('Unsupported cell type');
}
async function decode(buffer,{worksheet}={}){
 await checkedZip(buffer);
 const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(buffer);
 if(workbook.properties.date1904)throw Error('1904 calendar not supported');
 if(workbook.worksheets.length<1||workbook.worksheets.length>10)throw Error('Unsupported worksheet count');
 const sheets=workbook.worksheets.map(s=>({name:s.name,rows:s.rowCount,columns:s.columnCount}));
 if(worksheet===undefined)return {sheets,fileDigest:createHash('sha256').update(buffer).digest('hex')};
 if(typeof worksheet!=='string')throw Error('Select a worksheet');
 const selected=workbook.getWorksheet(worksheet);if(!selected||selected.state!=='visible'||selected.rowCount<2||selected.rowCount>MAX_ROWS||selected.columnCount<3||selected.columnCount>MAX_COLS)throw Error('Unsupported worksheet dimensions');
 const matrix=[];for(let i=1;i<=selected.rowCount;i++){
  const row=selected.getRow(i),cells=[];for(let j=1;j<=selected.columnCount;j++)cells.push(cellValue(row.getCell(j)));matrix.push(cells);
 }
 return {sheets,worksheetIndex:workbook.worksheets.indexOf(selected)+1,header:matrix[0],rows:matrix.slice(1),fileDigest:createHash('sha256').update(buffer).digest('hex')};
}
module.exports={decode,checkedZip};
