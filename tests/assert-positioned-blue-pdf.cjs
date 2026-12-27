'use strict';
const assert=require('node:assert/strict'),{PDFDocument,PDFArray,decodePDFRawStream}=require('pdf-lib');
// Inspect the actual decoded PDF page drawing commands rather than trusting an
// application flag. Original content streams stay byte-identical after decoding;
// each exact source signer anchor must contain its own real blue line segment.
function streams(doc,page){const c=page.node.Contents();if(!c)return [];const a=c instanceof PDFArray?c.asArray():[c];return a.map(x=>Buffer.from(decodePDFRawStream(doc.context.lookup(x)).decode()).toString('latin1'));}
async function assertPositionedBluePdf(sourceBytes,finalBytes,record){
 const source=await PDFDocument.load(sourceBytes),final=await PDFDocument.load(finalBytes);
 assert.equal(final.getPageCount(),source.getPageCount(),'human-facing PDF must not add technical pages');
 const after=[];
 for(let i=0;i<source.getPageCount();i++){
  const before=streams(source,source.getPage(i)),out=streams(final,final.getPage(i));after[i]=out;
  assert.deepEqual(final.getPage(i).getSize(),source.getPage(i).getSize(),'source page dimensions unchanged');
  for(const stream of before)assert.ok(out.includes(stream),'original visible page content must remain intact');
 }
 for(const pos of record.source.positions){
  const slot=record.slots.find(s=>s.id===pos.slot);assert.ok(slot?.ink?.strokes.length,'actual signed slot '+pos.slot);
  const stroke=slot.ink.strokes.find(s=>s.points.length>1);assert.ok(stroke,'nontrivial signed vector '+pos.slot);
  const b=source.getPage(pos.page-1).getCropBox(),w=pos.w*b.width,h=pos.h*b.height,x=b.x+pos.x*b.width,y=b.y+(1-pos.y-pos.h)*b.height,scale=slot.size||1;
  const point=q=>[x+w*(1-scale)/2+q[0]*w*scale,y+h*(1-scale)/2+(1-q[1])*h*scale],expected=[...point(stroke.points[0]),...point(stroke.points[1])];
  const commands=after[pos.page-1].join('\n');
  const lines=[...commands.matchAll(/([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+RG\s+(?:[^qQ]*?)(-?[0-9.]+)\s+(-?[0-9.]+)\s+m\s+(-?[0-9.]+)\s+(-?[0-9.]+)\s+l\s+S/g)];
  assert.ok(lines.some(m=>[25/255,77/255,166/255].every((v,i)=>Math.abs(Number(m[i+1])-v)<1e-6)&&expected.every((v,i)=>Math.abs(Number(m[i+4])-v)<.03)),'actual blue positioned line missing for '+pos.slot+' on page '+pos.page);
 }
}
module.exports={assertPositionedBluePdf};
