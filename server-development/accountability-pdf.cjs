'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');const fs=require('node:fs');const logo='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'..','moe-logo4955.png')).toString('base64');
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const timeZone='Asia/Riyadh';
const hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-arab',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
const riyadh=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-arab',{timeZone,dateStyle:'medium',timeStyle:'short'});
const isoDay=(d)=>{
 const parts=Object.fromEntries(hijri.formatToParts(new Date(d+'T12:00:00Z')).map(p=>[p.type,p.value]));
 const fields=items=>'<span class="date-numbers">'+items.map(x=>'<span>'+escape(x)+'</span>').join('<span>-</span>')+'</span>';
 return fields([parts.year,parts.month,parts.day])+' هـ / '+fields(d.split('-'))+' م';
};
const method={remote:'عن بعد','in-person':'حضوري',proxy:'بالنيابة'};
function vectors(slot){
 const scale=slot.size||1; const n=x=>x.toFixed(3);
 const traces=slot.ink.strokes.map(s=>{
  const points=s.points.map(([x,y])=>[n(480*x),n(176*y)]);
  const stroke=n(s.width*480);
  return points.length===1?'<circle cx="'+points[0][0]+'" cy="'+points[0][1]+'" r="'+n(Number(stroke)/2)+'" fill="#194da6"/>':'<polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#194da6" stroke-width="'+stroke+'" stroke-linecap="round" stroke-linejoin="round"/>';
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="205" height="76" viewBox="0 0 480 176"><g transform="translate('+n(240*(1-scale))+' '+n(88*(1-scale))+') scale('+n(scale)+')">'+traces+'</g></svg>';
}
function formHtml(r){
 const a=r.accountability;
 if(a?.schema!==1||r.slots.length!==2||!r.approval||!a.reply||!a.decision)throw Error('Incomplete approved accountability');
 const signerName=(s,i)=>s.signedBy===s.account?(i===0?a.managerName:a.teacherName):null;
 const signature=(s,i)=>'<div class="signature"><strong>'+(i===0?'توقيع المدير':'توقيع المعلم')+'</strong><div><bdi dir="auto">'+escape(signerName(s,i)?signerName(s,i)+' — '+s.signedBy:s.signedBy)+'</bdi> · '+escape(method[s.method])+'</div><div>'+escape(riyadh.format(new Date(s.signedAt)))+'</div>'+vectors(s)+'</div>';
 return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>مساءلة الغياب - النسخة التجريبية</title><style>'+
 '@page{size:A4;margin:15mm 16mm 17mm;@bottom-center{content:"نسخة تجريبية  |  صفحة " counter(page) " من " counter(pages);font:10pt "Noto Naskh Arabic";color:#3c514c}}'+
 'html{direction:rtl;font:13pt/1.5 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#142e28}body{margin:0}.moe-head{display:table;width:100%;font-size:11pt;margin-bottom:2mm}.moe-head>div{display:table-cell;vertical-align:middle}.moe-head img{width:42mm;height:auto}header{border-block-end:2pt solid #39775f;padding-bottom:4mm;margin-bottom:4mm}h1{font-size:25pt;line-height:1.2;margin:1mm 0}h2{font-size:16pt;line-height:1.2;margin:0 0 1mm;break-after:avoid}.tag{font-weight:bold;color:#765623}.date-numbers,.date-numbers span{display:inline-block;direction:ltr;color:#142e28}table{border-collapse:collapse;width:100%}td{padding:1.4mm 2mm;border:0.6pt solid #c4d8ce}td:first-child{background:#edf6f0;width:26%;font-weight:bold}section{margin:3mm 0}.field{white-space:pre-wrap;overflow-wrap:break-word;margin:0;padding:2.5mm;border:0.6pt solid #c4d8ce;orphans:2;widows:2}.signature-row{display:table;width:100%;border-spacing:2mm;break-inside:avoid}.signature{display:table-cell;width:50%;border:0.6pt solid #c4d8ce;padding:1mm 2mm}.signature svg{direction:ltr;display:block;margin:auto}footer{break-inside:avoid;border-top:0.6pt solid #c4d8ce;padding-top:2mm;font-size:10pt}.digest{direction:ltr;unicode-bidi:isolate;font-family:monospace;font-size:8.5pt;word-break:break-all}</style></head><body>'+
 '<header><div class="moe-head"><div>المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء</div><div style="text-align:left"><img alt="شعار وزارة التعليم" src="'+logo+'"></div></div><div class="tag">معاينة تشغيلية · بيانات تدريبية · غير صالح للإرسال الرسمي</div><h1>مساءلة عن غياب معلم</h1><div>بيان الغياب والإفادة ورأي المدير والتوقيعات</div></header>'+
 '<table>'+(a.teacherName?'<tr><td>اسم المعلم</td><td>'+escape(a.teacherName)+'</td></tr>':'')+'<tr><td>حساب المعلم</td><td><bdi dir="auto">'+escape(a.teacher)+'</bdi></td></tr><tr><td>من</td><td>'+isoDay(a.from)+'</td></tr><tr><td>إلى</td><td>'+isoDay(a.to)+'</td></tr></table>'+
 '<section><h2>إفادة المعلم</h2><p class="field" dir="auto">'+escape(a.reply)+'</p></section>'+
 (a.attachments?.length?'<section><h2>مرفقات الإفادة المحفوظة</h2>'+a.attachments.map(f=>'<p class="field">'+escape(f.name)+' · '+escape(f.type)+'</p>').join('')+'</section>':'')+
 '<section><h2>رأي المدير والقرار</h2><p class="field" dir="auto">'+escape(a.decision)+'</p></section>'+
 '<div class="signature-row">'+r.slots.map(signature).join('')+'</div>'+
 '<footer><div>اعتماد المدير: <bdi dir="auto">'+escape(r.approval.by)+'</bdi> · '+escape(riyadh.format(new Date(r.approval.at)))+' بتوقيت الرياض</div>'+
 '<div>المرجع: <bdi dir="ltr">'+escape(r.id)+'</bdi> · الإصدار <bdi dir="ltr">'+escape(r.version)+'</bdi></div><div>بصمة الاعتماد: <bdi class="digest" dir="ltr">'+escape(r.approval.digest)+'</bdi></div></footer></body></html>';
}
let active=0;
function renderHtml(html){
 if(active>=2)throw Object.assign(Error('PDF rendering busy; retry shortly'),{status:503});
 active++;
 return new Promise((resolve,reject)=>{
  const c=spawn(process.env.HANI_PDF_PYTHON||'python3',[path.join(__dirname,'render-accountability-pdf.py')],{stdio:['pipe','pipe','pipe'],shell:false});const chunks=[];let total=0,closed=false;
  c.stderr.resume();c.stdin.on('error',()=>{});
  const done=(err,b)=>{if(closed)return;closed=true;clearTimeout(timer);err?reject(err):resolve(b)};
  const fail=()=>Object.assign(Error('Arabic accountability PDF could not be generated'),{status:503});
  const timer=setTimeout(()=>{c.kill('SIGKILL');done(fail())},8000);
  c.once('error',()=>done(fail()));
  c.stdout.on('data',chunk=>{total+=chunk.length;if(total>5*1024*1024){c.kill('SIGKILL');done(fail());return}if(!closed)chunks.push(chunk)});
  c.once('close',code=>{const pdf=Buffer.concat(chunks);if(code!==0||pdf.subarray(0,5).toString()!=='%PDF-')return done(fail());done(null,pdf)});
  c.stdin.end(html);
 }).finally(()=>{active--});
}
module.exports={formHtml,renderHtml,vectors,renderForm:r=>renderHtml(formHtml(r))};
