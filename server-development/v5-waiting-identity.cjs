'use strict';
const fs=require('node:fs'),path=require('node:path'),{PDFDocument}=require('pdf-lib');
const {renderHtml}=require('./accountability-pdf.cjs');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'});
async function sourceFor(row,manager,{coverOnly=false,schoolName='',gradeOnly=false}={}){
 if(row.period<1||row.period>7)throw Object.assign(Error('الحصة خارج نطاق نموذج الانتظار المعتمد'),{status:400});
 const pdf=await PDFDocument.load(fs.readFileSync(path.join(__dirname,'..','templates4985','identity-01.pdf')),{updateMetadata:false});
 if(pdf.getPageCount()!==1)throw Error('Waiting identity dimensions changed');
 const form=pdf.getForm(),rects=new Map();for(const f of form.getFields()){const widgets=f.acroField.getWidgets();if(widgets.length===1)rects.set(f.getName(),widgets[0].getRectangle());}
 const w=pdf.getPage(0).getWidth(),h=pdf.getPage(0).getHeight(),values=[];
 const field=(x,y,width,height,v)=>values.push('<div class="field" style="left:'+x+'pt;top:'+y+'pt;width:'+width+'pt;height:'+height+'pt">'+esc(v)+'</div>');
 // The original raster header ends above 76pt and the divider is at ~105pt; preserve all other template coordinates.
 if(schoolName)values.push('<div class="field" style="left:375pt;top:76pt;width:190pt;height:24pt;text-align:right;font-size:9pt">'+esc(schoolName)+'</div>');
 const y=341+(row.period-1)*47;
 field(38,217,399,26,row.originalName||'المعلم');field(343,253,114,26,new Intl.DateTimeFormat('ar-SA',{weekday:'long',timeZone:'Asia/Riyadh'}).format(new Date(row.date+'T12:00:00Z')));field(38,253,134,26,hijri.format(new Date(row.date+'T12:00:00Z')));
 field(465,y,60,41,row.grade+(gradeOnly?'':' / '+row.section));field(398,y,61,41,row.subject);field(292,y,100,41,row.coverName||'المعلم');field(310,722,255,28,manager);
 if(coverOnly){const box=rects.get('waiting_deputy_signature_1');if(!box)throw Error('Waiting identity field missing');field(box.x,h-box.y-box.height,box.width,box.height,'لا يلزم توقيع إضافي');}
 const positions=[['cover','waiting_signature_1_'+row.period],...(coverOnly?[]:[['manager','waiting_deputy_signature_1']])].map(([slot,name])=>{const b=rects.get(name);if(!b)throw Error('Waiting identity field missing');return {slot,page:1,x:b.x/w,y:(h-b.y-b.height)/h,w:b.width/w,h:b.height/h}});
 for(const f of [...form.getFields()])form.removeField(f);
 const html='<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:'+w+'pt '+h+'pt;margin:0}html,body{margin:0;padding:0;font:10pt "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}.sheet{position:relative;width:'+w+'pt;height:'+h+'pt}.field{position:absolute;box-sizing:border-box;padding:2pt;overflow:hidden;white-space:pre-wrap;text-align:center;overflow-wrap:anywhere}</style><div class="sheet">'+values.join('')+'</div></html>';
 const overlays=await PDFDocument.load(await renderHtml(html),{updateMetadata:false});if(overlays.getPageCount()!==1)throw Error('Waiting overlay pagination failed');
 const page=pdf.getPage(0),cover=await pdf.embedPage(overlays.getPage(0));page.drawPage(cover,{x:0,y:0,width:w,height:h});return {pdf:Buffer.from(await pdf.save()).toString('base64'),positions};
}
module.exports={sourceFor};
