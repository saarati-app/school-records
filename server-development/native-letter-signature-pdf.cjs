'use strict';
const {headerText}=require('./school-header-layout.cjs');
// New native letters only: server-verified signer display names, real Riyadh
// signing time, official identity appendix. No historical source is rewritten.
const fs=require('node:fs'),path=require('node:path'),{PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const {vectors,renderHtml}=require('./accountability-pdf.cjs');
const {htmlTimestamp}=require('./v5-meeting-date.cjs');
const logo='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'..','moe-logo4955.png')).toString('base64');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const validDate=x=>Number.isFinite(Date.parse(x));
const roles={manager:'مدير المدرسة',teacher:'المعلم',supervisor:'المشرف التربوي'};
const methods={remote:'عن بعد','in-person':'حضوري','witnessed-in-person':'حضوري بإثبات المدير',proxy:'بالنيابة'};
function nativeV2(r){return !!(r?.source?.letterSigningVersion===2&&Array.isArray(r.source.letterSigners)&&/^v5-native-[a-f0-9]{64}$/.test(r.id)&&(r.body.startsWith('تكليف معلم بالقيام بأعمال مدير المدرسة\n')||r.body.startsWith('خطاب رسمي بجدول توقيع\n')));}
function signingDate(when){if(!validDate(when))throw Error('Invalid actual signing time');const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{calendar:'islamic-umalqura',numberingSystem:'latn',timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(when)).map(z=>[z.type,z.value]));return p.year+'/'+p.month+'/'+p.day;}
async function dateOnSource(pdf,r){
 if(!nativeV2(r)||!r.body.startsWith('تكليف معلم بالقيام بأعمال مدير المدرسة\n'))return;
 const pos=r.source.positions.find(x=>x.slot==='teacher'),slot=r.slots.find(x=>x.id==='teacher'),a=pos?.signedDate;if(!slot?.ink)return;
 if(!a||!['x','y','w','h'].every(k=>Number.isFinite(a[k]))||a.x<0||a.y<0||a.w<=0||a.h<=0||a.x+a.w>1||a.y+a.h>1)throw Error('Invalid native letter date anchor');
 const page=pdf.getPage(pos.page-1),box=page.getCropBox(),font=await pdf.embedFont(StandardFonts.Helvetica),value=signingDate(slot.signedAt),width=a.w*box.width,height=a.h*box.height,size=Math.min(10,height*.72,width/(font.widthOfTextAtSize(value,1)||1));
 if(size<7)throw Error('Native signing date does not fit');
 page.drawText(value,{x:box.x+a.x*box.width+(width-font.widthOfTextAtSize(value,size))/2,y:box.y+(1-a.y-a.h)*box.height+(height-size)*.55,size,font,color:rgb(.09,.24,.22)});
}
function annexHtml(r){
 if(!nativeV2(r)||!r.approval||r.slots.some(s=>!s.ink||!validDate(s.signedAt)))throw Error('Approved native letter required');
 const title=r.body.startsWith('تكليف معلم')?'تكليف معلم بالقيام بأعمال مدير المدرسة':'خطاب رسمي';
 const signatures=r.slots.map((slot,i)=>{
  const name=r.source.letterSigners.find(x=>x.slot===slot.id)?.name||roles[slot.role];
  return '<section class="sheet"><header>'+headerText('المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء<br>مدرسة الحني الابتدائية')+'<div class="logo"><img alt="شعار وزارة التعليم" src="'+logo+'"></div>'+headerText('الرقم: <bdi>'+esc(r.transactionNumber||'—')+'</bdi><br>التاريخ: '+htmlTimestamp(r.approval.at)+'','meta')+'</header><h1>توثيق التوقيع الإلكتروني</h1><p class="title">'+esc(title)+' · التوقيع '+(i+1)+' من '+r.slots.length+'</p><div class="line"><b>صفة التوقيع:</b> '+esc(roles[slot.role])+'</div><div class="line"><b>الاسم المثبت في السجل:</b> '+esc(name)+'</div><div class="line"><b>تاريخ ووقت التوقيع الفعلي:</b> '+htmlTimestamp(slot.signedAt)+'</div><div class="line"><b>طريقة التوقيع:</b> '+esc(methods[slot.method]||slot.method)+'</div><div class="ink">'+vectors(slot)+'</div><div class="approval"><b>اعتماد مدير المدرسة</b><br>'+htmlTimestamp(r.approval.at)+'</div><footer>توثيق مرتبط بالخطاب الأصلي المعتمد؛ لا يحل محل صفحة الخطاب.<br>الحساب الموقّع: <bdi>'+esc(slot.signedBy)+'</bdi> · الحساب المحدد: <bdi>'+esc(slot.account)+'</bdi><br>المرجع: <bdi>'+esc(r.id)+'</bdi><br>بصمة الاعتماد: <bdi>'+esc(r.approval.digest)+'</bdi></footer></section>';
 }).join('');
 return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>@page{size:A4;margin:13mm;@bottom-center{content:"توثيق التوقيعات · صفحة " counter(page) " من " counter(pages);font:9pt "Noto Naskh Arabic";color:#536d64}}html,body{margin:0;font:13pt/1.5 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}header{display:table;table-layout:fixed;width:100%;border-bottom:1pt solid #168574;padding-bottom:3mm}header>div{display:table-cell;width:33.333%;vertical-align:middle;font-size:10pt}header .logo{text-align:center}header img{width:33mm;height:auto}.meta{text-align:left;font-size:9pt}h1{text-align:center;font-size:22pt;color:#176350;margin:10mm 0 3mm}.title{text-align:center;margin:0 0 8mm;color:#45695e}.sheet{break-after:page}.sheet:last-child{break-after:auto}.line{border:.65pt solid #bdd4cc;padding:3mm;margin:2mm 0;overflow-wrap:anywhere}.ink{margin:5mm 0;padding:4mm;height:47mm;border:1pt solid #a8c8bf;text-align:center}.ink svg{width:100mm;height:42mm;direction:ltr}.approval{background:#e4f0ec;border:1pt solid #a8c8bf;padding:3mm}footer{font:9pt/1.6 "Noto Naskh Arabic","DejaVu Sans",sans-serif;margin-top:10mm;overflow-wrap:anywhere;border-top:1pt solid #bdd4cc;padding:3mm 0}bdi{unicode-bidi:isolate}footer bdi{direction:ltr}</style></head><body>'+signatures+'</body></html>';
}
async function append(pdf,r){const extra=await PDFDocument.load(await renderHtml(annexHtml(r),{priority:'official'}),{updateMetadata:false});if(extra.getPageCount()!==r.slots.length)throw Error('Native letter signing appendix pagination mismatch');for(const page of await pdf.copyPages(extra,extra.getPageIndices()))pdf.addPage(page);}
module.exports={nativeV2,signingDate,dateOnSource,annexHtml,append};
