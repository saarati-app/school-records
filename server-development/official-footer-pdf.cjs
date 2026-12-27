'use strict';
// Presentation-only derivative. Original signed bytes remain in the archive.
// Reserve a real footer by proportionally fitting the entire visible last
// page into a smaller rectangle. Never paint white over source content.
const {PDFDocument}=require('pdf-lib');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
async function appendFooter(original,footer,{title='مستند رسمي',timestamp=null}={}){
 const source=await PDFDocument.load(original,{updateMetadata:false}),addition=await PDFDocument.load(footer,{updateMetadata:false});
 if(source.getPageCount()<1||source.getPageCount()>100||addition.getPageCount()!==1)fail(409,'تعذر وضع التوقيع في نفس المستند.');
 const last=source.getPage(source.getPageCount()-1),crop=last.getCropBox(),foot=addition.getPage(0),f=foot.getCropBox(),w=crop.width,h=crop.height;
 if(last.getRotation().angle!==0||foot.getRotation().angle!==0||![crop.x,crop.y,w,h,f.x,f.y,f.width,f.height].every(Number.isFinite)||w<280||h<360||f.width<=0||f.height<=0)fail(409,'تعذر وضع التوقيع في نفس الصفحة بأمان؛ الأصل محفوظ.');
 const footerScale=Math.min(1,w/f.width),fh=f.height*footerScale,gap=4,scale=(h-fh-gap)/h;
 if(scale<.82)fail(409,'مساحة الصفحة لا تكفي للتوقيع دون تصغير النص أكثر من اللازم؛ الأصل محفوظ.');
 const output=await PDFDocument.create({updateMetadata:false});
 if(source.getPageCount()>1)for(const p of await output.copyPages(source,source.getPageIndices().slice(0,-1)))output.addPage(p);
 const page=output.addPage([w,h]),box=x=>({left:x.x,bottom:x.y,right:x.x+x.width,top:x.y+x.height});
 const embedded=await output.embedPage(last,box(crop)),embeddedFooter=await output.embedPage(foot,box(f));
 page.drawPage(embedded,{x:(w-w*scale)/2,y:fh+gap,width:w*scale,height:h*scale});
 page.drawPage(embeddedFooter,{x:(w-f.width*footerScale)/2,y:0,width:f.width*footerScale,height:fh});
 output.setTitle(title);output.setCreator('منظومتي المدرسية');if(timestamp&&Number.isFinite(Date.parse(timestamp))){output.setCreationDate(new Date(timestamp));output.setModificationDate(new Date(timestamp));}
 if(output.getPageCount()!==source.getPageCount())fail(409,'تعذر مطابقة عدد صفحات الأصل.');
 return Buffer.from(await output.save({useObjectStreams:false}));
}
module.exports={appendFooter};
