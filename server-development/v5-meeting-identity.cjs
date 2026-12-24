'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{PDFDocument}=require('pdf-lib'),policy=require('./sequential-policy.cjs');
const {renderHtml,vectors}=require('./accountability-pdf.cjs'),{meetingHtml}=require('./v5-meeting-pdf.cjs');
const extensions=require('./v5-meeting-extensions.cjs');
const catalog=[...require('../hani-v6-catalog.json').filter(c=>/^t(1[2-9]|2[0-7])$/.test(c.id)),...extensions.catalog];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const purposes=require('./v5-meeting-purpose.cjs');
const meetingDates=require('./v5-meeting-date.cjs');
function parse(body){
 const purpose=purposes.parse(body);const text=purpose?purpose.prefix+'\nالحاضرون:\n'+purpose.attendance.join('\n'):String(body);
 const m=text.match(/^([^\n]+)\nالمدرسة: ([^\n]*)\nرئيس الاجتماع: ([^\n]*)\nالتاريخ: (\d{4}-\d{2}-\d{2})\nرقم الاجتماع: ([^\n]*)\nالفصل والفترة: ([^\n]*)\nالمكان: ([^\n]*)\nالوقت: ([^\n]*)\nجدول الأعمال:\n([\s\S]*?)\nالتوصيات المقترحة:\n([\s\S]*?)\nالقرارات المعتمدة:\n([\s\S]*?)\nموعد الاجتماع القادم: ([^\n]*)(?:\nحضور مدير المدرسة: ([^\n]*))?\nالحاضرون:\n([\s\S]*)$/);
 if(!m)return null;
 const [,title,school,director,date,number,period,place,time,agenda,recommendations,decisions,next,managerAttendance,people]=m;
 const item=catalog.find(c=>c.title===title)||extensions.legacyExam(title);if(!item)return null;
 return {title,school,director,date,number,period,place,time,agenda,recommendations,decisions,next,managerAttendance,people:people.split('\n').filter(Boolean),...(purpose?{purpose}:{}),id:Number(item.id.slice(1))};
}
function overlayHtml(d,rects,r,{preview=false}={}){
 let annex=false;
 const dst=[[],[]];
 function field(name,value,page,opts={}){
  const q=rects.get(name);if(!q)throw Error('Missing identity field '+name);
  const {x,y,width,height}=q;let text=String(value??'');const limit=opts.long?Math.floor(width/7)*Math.max(1,Math.floor(height/16)):Math.floor(width/5.4)*Math.max(1,Math.floor(height/16));
  if(!opts.svg&&(text.length>limit||text.split('\n').length>Math.floor(height/13))){annex=true;text='انظر النص الكامل في المرفق المعتمد';}
  dst[page].push('<div class="field'+(opts.long?' long':'')+(opts.svg?' ink':'')+(opts.heading?' heading':'')+'" style="left:'+(x+1)+'pt;top:'+(842-y-height+1)+'pt;width:'+(width-2)+'pt;height:'+(height-2)+'pt">'+(opts.svg?value:esc(text))+'</div>');
 }
 function dateField(name,value,page){const q=rects.get(name),parts=meetingDates.dates(value);if(!q||!parts)throw Error('Invalid meeting date field');const {x,y,width,height}=q,usable=height-2,primary=Math.min(10.5,usable*.48,(width-4)/7.5),secondary=Math.min(8.5,usable-primary-1,(width-4)/7.5);if(primary<7||secondary<6)throw Error('Meeting date identity field too small');dst[page].push('<div class="field date" style="left:'+(x+1)+'pt;top:'+(842-y-height+1)+'pt;width:'+(width-2)+'pt;height:'+usable+'pt"><div style="font-size:'+primary+'pt;line-height:'+(primary+0.25)+'pt"><bdi dir="ltr">'+parts.hijri+'</bdi> هـ</div><div style="font-size:'+secondary+'pt;line-height:'+(secondary+0.25)+'pt"><bdi dir="ltr">'+parts.gregorian+'</bdi> م</div></div>')}
 for(let p=0;p<2;p++){const suffix=p+1;field('header_number_'+suffix,d.number,p);dateField('header_date_'+suffix,d.date,p);field('school_name_'+suffix,d.school,p)}
 dateField('date',d.date,0);field('number',d.number,0);field('place',d.place+' · '+d.period+(d.time==='—'?'':' · '+d.time),0);field('person',d.director,0);
 field('agenda_heading','محاور الاجتماع',0,{heading:true});field('recommendations_heading','توصيات مقترحة للمناقشة والاعتماد',0,{heading:true});
 const agenda=d.agenda.replace(/^(بداية الاختبارات(?: الشهرية)?): (\d{4}-\d{2}-\d{2})$/m,(_,label,v)=>{const date=meetingDates.dates(v);return date?label+': '+date.hijri+' هـ / '+date.gregorian+' م':v});
 field('agenda',agenda,0,{long:true});field('meeting_recommendations',d.recommendations,0,{long:true});field('actual_decisions',d.decisions,0,{long:true});
 dst[0].push('<div class="field status" style="left:150pt;top:156pt;width:295pt;height:18pt">'+(r.transactionNumber?'رقم المعاملة: '+esc(r.transactionNumber)+' · ':'')+''+(preview?'معاينة قبل الاعتماد · ليست مستندًا معتمدًا':'محضر معتمد بالتوقيع التتابعي · النسخة التجريبية')+'</div>');
 const separate=d.purpose?purposes.layout(r):null;const teachers=separate?separate.attendanceSlots:r.slots.filter(x=>x.role==='teacher'),manager=separate?separate.approval:r.slots.find(x=>x.role==='manager');if(!manager||teachers.length!==d.people.length)throw Error('Attendance and signer mismatch');
 const maxPeople=d.id>=39?12:6;
 if(separate||d.people.length>maxPeople||teachers.length>maxPeople||d.next!=='—'||d.managerAttendance)annex=true;
 for(let i=0;i<maxPeople;i++){
   field('person_'+(i+1),d.people[i]||'',1);
   if(teachers[i]?.ink)field('signature_slot_'+(i+1),vectors(teachers[i]),1,{svg:true});
   else field('signature_slot_'+(i+1),d.people[i]?'حضور دون توقيع إلكتروني':'',1);
 }
 if(manager.ink)field('director_signature_slot',vectors(manager),1,{svg:true});else field('director_signature_slot','بانتظار التوقيع',1);
 // The physical school stamp is not simulated or inserted.
 return {annex,html:'<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:595pt 842pt;margin:0}html,body{margin:0;padding:0;font:11pt/1.3 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}.sheet{position:relative;width:595pt;height:842pt;break-after:page}.sheet:last-child{break-after:auto}.field{position:absolute;background:white;box-sizing:border-box;padding:1pt 3pt;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;text-align:right;display:block}.field.date{padding:0 2pt;text-align:center;white-space:nowrap}.field.date bdi{direction:ltr;unicode-bidi:isolate}.field.heading{background:transparent;font-size:11pt}.field.long{line-height:1.35;font-size:11pt}.field.ink{padding:2pt;text-align:center}.ink svg{width:100%;height:100%;max-height:100%;direction:ltr}.status{text-align:center;color:#176b60;font-size:10pt}</style><body>'+dst.map(p=>'<div class="sheet">'+p.join('')+'</div>').join('')+'</body></html>'};
}
async function identityPdf(r,{preview=false}={}){
 if(!preview&&(!policy.verify(r)||r.slots.some(x=>!x.ink)))throw Error('Approved meeting required');
 const d=parse(r.body);if(d&&r.transactionNumber)d.number=r.transactionNumber;if(!d)return null;if(d.purpose)purposes.layout(r);else if(r.slots.filter(x=>x.role==='teacher').length!==d.people.length)return null;
 // Existing V5.26 records remain bound to their original PDF and title.
 const sourceBytes=extensions.legacyExam(d.title)?fs.readFileSync(path.join(__dirname,'meeting-identity-history','identity-'+d.id+'-v5.26.pdf')):fs.readFileSync(path.join(__dirname,'..','templates4985','identity-'+d.id+'.pdf'));
 // New integrated groups bind the approved template bytes to the central,
 // immutable body. Never change the source silently after a request is created.
 const group=d.decisions.match(/(?:^|\n)(?:الملف المتكامل للقرار والتكليف والمهام|محضر الاجتماع العام) — قالب الهوية (\d+) SHA256:([a-f0-9]{64})(?:\n|$)/);
 if(group&&(Number(group[1])!==d.id||createHash('sha256').update(sourceBytes).digest('hex')!==group[2]))throw Error('Integrated meeting identity bytes changed');
 const source=await PDFDocument.load(sourceBytes,{updateMetadata:false});
 const templatePages=[39,40].includes(d.id)?3:2;
 if(source.getPageCount()!==templatePages||source.getPages().some(p=>Math.abs(p.getWidth()-595)>1||Math.abs(p.getHeight()-842)>1))throw Error('Unexpected identity dimensions');
 const form=source.getForm(),rects=new Map();
 for(const f of form.getFields()){const widgets=f.acroField.getWidgets();if(widgets.length!==1)throw Error('Unexpected identity field widgets');rects.set(f.getName(),widgets[0].getRectangle());}
 const rendered=overlayHtml(d,rects,r,{preview});
 for(const f of [...form.getFields()])form.removeField(f);
 const overlay=await PDFDocument.load(await renderHtml(rendered.html,{priority:preview?'normal':'official'}));if(overlay.getPageCount()!==2)throw Error('Identity overlay pagination error');
 for(let i=0;i<2;i++){const p=source.getPage(i),cover=await source.embedPage(overlay.getPage(i));p.drawPage(cover,{x:0,y:0,width:p.getWidth(),height:p.getHeight()});}
 // Preserve every approved field in a complete appendix when any cannot fit the original form.
 if(rendered.annex||group){const extra=await PDFDocument.load(await renderHtml(meetingHtml(r,{preview}),{priority:preview?'normal':'official'}));for(const page of await source.copyPages(extra,extra.getPageIndices()))source.addPage(page);}
 source.setTitle(d.title);source.setSubject(preview?'Unapproved preview identity '+d.id+' · version '+r.version:'Approved identity '+d.id+' · '+r.approval.digest);if(!preview){source.setCreationDate(new Date(r.approval.at));source.setModificationDate(new Date(r.approval.at));}
 return Buffer.from(await source.save());
}
module.exports={parse,overlayHtml,identityPdf};
