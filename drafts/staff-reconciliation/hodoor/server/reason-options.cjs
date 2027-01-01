'use strict';
// Short operational explanation only. Reject unknown vocabulary rather than
// sending possible names, identifiers, contact, medical, or personal details.
const choices=['مشكلة في الجوال','تعطل حضوري','نسيان','أخرى'];
const safeWords=new Set(('لم لا ما لم يتم تعذر تعطل توقف الانقطاع انقطاع ضعف الشبكة شبكة الاتصال اتصال الانترنت الإنترنت النظام نظام التطبيق تطبيق البرنامج برنامج حضوري الجوال جوال الهاتف هاتف الجهاز جهاز البطارية بطارية الشحن شحن نفاد نفذت الكهرباء كهرباء الإشارة اشارة التغطية تغطية خطأ خلل مشكلة مشكله تقني تقنية فني فنية مؤقت مؤقتة بطيء بطء تحميل فتح إغلاق اغلاق الدخول دخول تسجيل التسجيل الخروج خروج العودة عودة الانصراف انصراف الحضور حضور البصمة بصمة الوقت وقت الدوام دوام تأخر تاخر التأخر نسيان نسيت لم انتبه أنتبه الانتباه استخدام استخدمت استخدم الاستئذان استئذان الطلب طلب الإذن الاذن لم يتمكن تمكن أتمكن اتمكن حاولت المحاولة تكرار تكرر رفض قبول رمز التحقق تحقق الوصول وصول تحديث التحديث تعارض تعليق علق شاشة الشاشة مكان الموقع موقع تحديد أعاد اعادة إعادة التشغيل تشغيل إشارة اشارة تزامن المزامنة خارج داخل الفصل فصول المدرسة مدرسة غادرت مغادرة مهمة عمل تكليف اجتماع اجتماعًا مراجعة إثبات اثبات توثيق الانتظار انتظار خدمة الخدمة عدم وجود يوجد مع خلال أثناء بعد قبل حتى نهاية بداية بسبب حصل حدث كان كانت هناك وتم ثم إلى الى في على من عند عن هذا هذه و أو او ان أن إن إني اني بأن لكن لكي لذلك لذا بدون دون فقط غير عدت عودة لمستخدم المستخدم حساب الحساب الإعدادات إعدادات تم إجراء اجراء مراجعة أحتاج احتاج استكمال إعادة محاولة الطلب المسبق لم يصل وصل لم يعمل يعمل أظهر ظهر توقيت اختلاف فرق غير متاح متاح حفظ حُفظ حفظت تنبيه إشعار اشعار الوقت الصحيح صحيح خطأ نظامي لم أسجل اسجل سجلت لم يسجل سجّل').split(/\s+/));
const fail=()=>{throw Object.assign(Error('اختر السبب؛ عند اختيار أخرى اكتب توضيحًا تشغيليًا مختصرًا دون أسماء أو بيانات شخصية أو معرفات. استخدم كلمات عامة عن التسجيل أو الجهاز أو الدوام.'),{status:400})};
function reason(outcome,explanation){
 if(!choices.includes(outcome)||typeof explanation!=='string')fail();
 const text=explanation.normalize('NFKC').replace(/[\u064b-\u065f\u0670]/g,'').trim().replace(/\s+/g,' ');
 if(outcome!=='أخرى'){if(text)fail();return {outcome,explanation:''};}
 if(!text||text.length>120||text.split(' ').length>16||!/^[\u0621-\u063a\u0641-\u064a\s،.]+$/.test(text))fail();
 const words=text.replace(/[،.]/g,' ').split(/\s+/).filter(Boolean);if(words.some(w=>!safeWords.has(w)&&!(w.startsWith('و')&&safeWords.has(w.slice(1)))))fail();
 return {outcome,explanation:text};
}
function parse(reply){let x;try{x=JSON.parse(reply)}catch{fail()}if(!x||Array.isArray(x)||Object.keys(x).sort().join()!=='explanation,outcome')fail();return reason(x.outcome,x.explanation);}
const display=x=>[x.outcome,x.explanation].filter(Boolean).join(' — ');
function issue(outcome){return ['مشكلة في الجوال','تعطل حضوري','استخدمت الاستئذان وتعطل التسجيل'].includes(outcome)?'technical':['نسيان','استخدمت الاستئذان ونسيت تسجيل الانصراف'].includes(outcome)?'forgotten':'review'}
module.exports={choices,reason,parse,display,issue};
