'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Riyadh'});
function layout(certificate,signature=null,reference=null){
 const p=Object.fromEntries(hijri.formatToParts(new Date(certificate.date+'T12:00:00Z')).map(t=>[t.type,t.value]));
 const h=[p.year,p.month,p.day].join('-');
 const nomineeRole=certificate.recipientRole==='teacher'?'المعلم':'الطالب';
 const dense=certificate.name.length>75||certificate.text.length>220;
 return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>شهادة شكر وتقدير</title>
 <style>@page{size:A4 landscape;margin:12mm}body{margin:0;font:17pt/1.5 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#123e35}
 main{border:1.4mm double #346d60;min-height:156mm;box-sizing:border-box;padding:10mm 24mm;text-align:center}
 h1{font-size:35pt;margin:6mm 0 2mm}h2{font-size:28pt;margin:2mm 0}.stamp{font-size:13pt;color:#735817}
 .text{margin:4mm auto;max-width:202mm;overflow-wrap:break-word}.meta{display:block;font:10pt monospace;margin-top:4mm}.signature{border-top:1px solid #b5c8be;margin:7mm auto 0;width:76mm;padding-top:2mm;font-size:13pt}
 .dense{padding:6mm 18mm;font-size:13pt;line-height:1.18}.dense h1{font-size:27pt;margin:3mm 0}.dense h2{font-size:19pt;margin:1mm 0;overflow-wrap:break-word}.dense .text{max-width:222mm;margin:3mm auto;line-height:1.28}.dense .signature{margin-top:3mm;font-size:11pt}.dense .meta{margin-top:2mm}.dense .stamp{margin:2mm 0}</style>
 <main${dense?' class="dense"':''}><p class="stamp">${signature?'نسخة تجريبية · غير صالحة للإرسال الرسمي':'معاينة تجريبية · غير معتمدة'}</p><h1>شهادة شكر وتقدير</h1><p>تُقدَّم هذه الشهادة إلى ${nomineeRole}</p>
 <h2>${esc(certificate.name)}</h2><p class="text">${esc(certificate.text)}</p>
 <div class="signature">${signature?'توقيع مدير المدرسة<br>'+signature:'توقيع مدير المدرسة بعد الاعتماد'}</div>
 <p class="meta" dir="ltr">G ${esc(certificate.date)} | H ${esc(h)}</p>${reference?'<div class="meta" dir="ltr">'+esc(reference)+'</div>':''}</main></html>`;
}
function draftHtml(certificate){return layout(certificate)}
function approvedHtml(record){
 const cert=record?.appreciation,slot=record?.slots?.[0];
 if(cert?.schema!==1||!record?.approval||!slot?.ink||slot.signedBy!==cert.issuer||!require('./sequential-policy.cjs').verify(record))throw Error('يلزم اعتماد الشهادة أولًا');
 const n=(x)=>x.toFixed(3);
 const parts=slot.ink.strokes.map(s=>{
  const points=s.points.map(([x,y])=>[n(480*x),n(176*y)]);
  if(points.length===1)return '<circle cx="'+points[0][0]+'" cy="'+points[0][1]+'" r="'+n(s.width*240)+'" fill="#194da6"/>';
  return '<polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#194da6" stroke-width="'+n(s.width*480)+'" stroke-linecap="round" stroke-linejoin="round"/>';
 }).join('');
 const k=slot.size||1;
 const drawing='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 176" width="134" height="47" aria-hidden="true"><g transform="translate('+n(240*(1-k))+' '+n(88*(1-k))+') scale('+n(k)+')">'+parts+'</g></svg>';
 return layout(cert,drawing,record.id+' | v'+record.version);
}
function previewHtml(record){const cert=record?.appreciation,slot=record?.slots?.[0];if(cert?.schema!==1||record.cancelled)throw Error('الشهادة غير متاحة');return layout(cert,slot?.ink?require('./accountability-pdf.cjs').vectors(slot):null,null);}
module.exports={draftHtml,approvedHtml,previewHtml};
