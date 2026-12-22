'use strict';
// An approved Arabic meeting snapshot, using the existing protected PDF renderer.
// Not a claim of pixel-exact identity template parity.
const {vectors}=require('./accountability-pdf.cjs'),policy=require('./sequential-policy.cjs');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function meetingHtml(r,{preview=false}={}){
 if(!/^v5-meeting-[a-f0-9]{64}$/.test(r.id)||(!preview&&(!policy.verify(r)||r.slots.some(s=>!s.ink))))throw Error('Approved meeting required');
 const dt=new Intl.DateTimeFormat('ar-SA',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'});
 const signatures=r.slots.map((s,i)=>'<section class="sig"><strong>'+esc(i+1)+' — '+(s.role==='manager'?'المدير':'المعلم')+'</strong><div><bdi>'+esc(s.signedBy||s.account)+'</bdi> — '+(s.ink?esc(dt.format(new Date(s.signedAt))):'بانتظار التوقيع')+'</div><div>'+(s.ink?vectors(s):'لم يتم التوقيع بعد')+'</div></section>').join('');
 return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>محضر اجتماع — V5</title><style>@page{size:A4;margin:15mm;@bottom-center{content:"نسخة تجريبية | صفحة " counter(page) " من " counter(pages)}}html{font:13pt/1.55 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}header{border-bottom:2pt solid #237b68;padding-bottom:3mm}h1{font-size:22pt}article{white-space:pre-wrap;overflow-wrap:anywhere;padding:3mm 0}.sig{border:1pt solid #bdd4cc;padding:2mm;margin:2mm 0;break-inside:avoid}.sig svg{direction:ltr}footer{font-size:9pt;overflow-wrap:anywhere}</style></head><body><header><div>المملكة العربية السعودية · وزارة التعليم</div><h1>محضر اجتماع — سجلاتي المدرسية V5</h1><p>'+(preview?'معاينة قبل الاعتماد — ليست مستندًا معتمدًا':'نسخة تجريبية — اعتماد التوقيعات المركزية')+'</p></header><article>'+esc(r.body)+'</article><h2>التوقيعات التتابعية المثبتة</h2>'+signatures+'<footer>'+(!preview?'اعتماد المدير: <bdi>'+esc(r.approval.by)+'</bdi> — '+esc(dt.format(new Date(r.approval.at)))+'<br>مرجع: <bdi>'+esc(r.id)+'</bdi><br>بصمة الاعتماد: <bdi>'+esc(r.approval.digest)+'</bdi>':'معاينة قبل الاعتماد · الإصدار '+esc(r.version) + ' · المرجع: '+esc(r.id))+'</footer></body></html>';
}
module.exports={meetingHtml};
