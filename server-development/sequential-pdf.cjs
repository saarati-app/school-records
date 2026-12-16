'use strict';
// Development export: approved snapshot and vector signature appendix.
// Official Arabic document layout and archival byte storage are separate integration work.
const policy=require('./sequential-policy.cjs');
const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
async function exportApproved(record,version){
 const candidates=[record,...(record.history||[]).map(h=>h.snapshot)];
 const r=version===undefined?record:candidates.find(x=>x.version===version);
 if(!r||!policy.verify(r))fail(409,'Approved snapshot required');
 const pdf=await PDFDocument.create({updateMetadata:false});
 pdf.setTitle('Approved signing appendix');pdf.setCreator('Hani development');
 const date=new Date(r.approval.at);pdf.setCreationDate(date);pdf.setModificationDate(date);
 const font=await pdf.embedFont(StandardFonts.Helvetica);
 const safe=x=>String(x).replace(/[^\x20-\x7e]/g,'?').slice(0,100);
 const text=(page,x,y,s,size=10)=>page.drawText(safe(s),{x,y,size,font,color:rgb(.1,.2,.15)});
 const blue=rgb(25/255,77/255,166/255);
 for(let i=0;i<r.slots.length;i++){
  const slot=r.slots[i],page=pdf.addPage([595.28,841.89]);
  text(page,40,795,'APPROVED SIGNING APPENDIX - DEVELOPMENT',14);
  text(page,40,766,'Record: '+r.id+' / Version: '+r.version);
  text(page,40,746,'Approval SHA-256: '+r.approval.digest,9);
  text(page,40,726,'Slot '+(i+1)+' of '+r.slots.length+' / '+slot.role);
  text(page,40,706,'Assigned: '+slot.account+' / Actual signer: '+slot.signedBy);
  text(page,40,686,'Method: '+slot.method+' / Signed: '+slot.signedAt);
  text(page,40,666,'Approved: '+r.approval.at);
  if(slot.method==='proxy')text(page,40,646,'Delegated by: '+slot.delegation.authorizedBy);
  const width=480,height=176,x=57,y=410,scale=slot.size||1;
  page.drawRectangle({x,y,width,height,borderWidth:.6,borderColor:rgb(.7,.8,.75)});
  const px=q=>x+width*(1-scale)/2+q[0]*width*scale;
  const py=q=>y+height*(1-scale)/2+(1-q[1])*height*scale;
  for(const stroke of slot.ink.strokes){
   const radius=stroke.width*width*scale/2;
   for(let j=0;j<stroke.points.length;j++){
    const q=stroke.points[j];
    page.drawCircle({x:px(q),y:py(q),size:radius,color:blue});
    if(j){const a=stroke.points[j-1];page.drawLine({start:{x:px(a),y:py(a)},end:{x:px(q),y:py(q)},thickness:radius*2,color:blue});}
   }
  }
  text(page,40,370,'Vector ink / appearance scale '+Math.round(scale*100)+'%');
  text(page,40,350,'This appendix does not replace the original official document.');
 }
 return Buffer.from(await pdf.save({useObjectStreams:false}));
}
module.exports={exportApproved};
