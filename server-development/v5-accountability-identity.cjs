'use strict';
// Use the actual approved enhanced Ministry form, not a recreated header.
const fs=require('node:fs'),path=require('node:path'),{PDFDocument,PDFName,PDFDict}=require('pdf-lib'),policy=require('./sequential-policy.cjs');
const {renderHtml,formHtml,vectors}=require('./accountability-pdf.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
function overlay(r){
 const a=r.accountability,dst=[];
 function field(x,y,w,h,v,{ink=false,white=true,size=10}={}){
  dst.push('<div class="field'+(ink?' ink':'')+'" style="left:'+x+'pt;top:'+y+'pt;width:'+w+'pt;height:'+h+'pt;font-size:'+size+'pt;background:'+(white?'white':'transparent')+'">'+(ink?v:esc(v))+'</div>');
 }
 const date=d=>hijri.format(new Date(d+'T12:00:00Z'));
 const teacher=r.slots[1],manager=r.slots[0],days=Math.round((Date.parse(a.to)-Date.parse(a.from))/86400000)+1;
 field(31,29,103,14,r.transactionNumber||'—');field(34,49,103,14,date(a.from));field(35,64,103,13,a.attachments?.length||'—');
 const label=(account,name)=>name||'حساب: '+account;
 const managerLabel=id=>label(id,id===manager.account?a.managerName:null);
 const teacherLabel=id=>label(id,id===teacher.account?a.teacherName:null);
 field(297,168,194,15,teacherLabel(a.teacher)); // no inferred civil ID, title or name.
 field(30,187,68,16,days+' يومًا (مدة الفترة)');
 field(32,208,529,15,'من '+date(a.from)+' إلى '+date(a.to)+' هـ');
 field(250,229,222,12,teacherLabel(a.teacher));
 field(35,312,174,17,managerLabel(manager.signedBy));
 field(35,332,170,24,vectors(manager),{ink:true});
 // Keep the full reply and decision intact in a second approved-page annex; show
 // only bounded values in the original field space without changing the original labels.
 field(33,423,526,45,a.reply.length<=220?a.reply:'الإفادة كاملة في الملحق المعتمد',{size:10});
 field(347,489,157,12,teacherLabel(teacher.signedBy));
 field(168,486,149,26,vectors(teacher),{ink:true});
 field(35,658,524,50,'رأي المدير: '+(a.decision.length<=220?a.decision:'القرار الكامل في الملحق المعتمد')+' · اعتماد إلكتروني: '+managerLabel(r.approval.by),{size:10});
 field(35,621,171,16,managerLabel(r.approval.by));
 // Do not repeat the first signature as a fictitious second manager signature.
 field(35,646,173,15,'معتمد إلكترونيًا؛ انظر الملحق');
 return '<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:595.276pt 841.89pt;margin:0}html,body{margin:0;padding:0;font-family:"Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}.sheet{position:relative;width:595.276pt;height:841.89pt}.field{position:absolute;box-sizing:border-box;padding:1pt 2pt;overflow:hidden;text-align:right;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.25}.field.ink{direction:ltr;padding:0}.ink svg{width:100%;height:100%;direction:ltr}</style><div class="sheet">'+dst.join('')+'</div></html>';
}
async function identityPdf(r){
 if(!policy.verify(r)||!r.accountability||r.slots.length!==2)throw Error('Approved accountability required');
 const source=await PDFDocument.load(fs.readFileSync(path.join(__dirname,'..','templates4985','identity-07.pdf')),{updateMetadata:false});
 if(source.getPageCount()!==1)throw Error('Unexpected accountability identity pages');
 // This approved template contains blank PDF Widget annotations with absent
 // normal appearance streams. pdf-lib's removeField() assumes an appearance
 // and throws. Disable only editable widgets; retain original page content
 // and any other annotations, then draw the signed snapshot over that page.
 const annots=source.getPage(0).node.Annots();
 if(annots)for(let i=annots.size()-1;i>=0;i--){
  const annot=annots.lookup(i,PDFDict);
  if(annot.get(PDFName.of('Subtype'))===PDFName.of('Widget'))annots.remove(i);
 }
 source.catalog.delete(PDFName.of('AcroForm'));
 const cover=await PDFDocument.load(await renderHtml(overlay(r)),{updateMetadata:false});if(cover.getPageCount()!==1)throw Error('Accountability overlay pagination failed');
 const page=source.getPage(0),embedded=await source.embedPage(cover.getPage(0));page.drawPage(embedded,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});
 const annex=await PDFDocument.load(await renderHtml(formHtml(r)),{updateMetadata:false});for(const p of await source.copyPages(annex,annex.getPageIndices()))source.addPage(p);
 source.setTitle('مساءلة غياب — الهوية الوزارية');source.setSubject(r.approval.digest);
 return source;
}
module.exports={identityPdf,overlay};
