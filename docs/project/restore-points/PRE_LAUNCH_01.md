# سجلاتي المدرسية — ما قبل الإطلاق النهائي 1

هذه نقطة استعادة برمجية ثابتة. لا تُحرّك الفرع ولا تستبدلها بإصدار لاحق.

- الفرع: [backup/v5-pre-launch-01](https://github.com/saarati-app/school-records/tree/backup/v5-pre-launch-01)
- Commit: `39f269f720e7bb2d11a7a2cfb495f182a43db49b`
- Git tree: `f2d7e9def0688fbc26cc982dd0ffaa5605e0200a`
- الإصدار نشر على مرفقي 23/12/2026 الساعة 18:54:52، وتم التحقق الخارجي الساعة 18:55:55 بتوقيت الرياض.
- [Full](https://github.com/saarati-app/school-records/actions/runs/51372848348) · [Rootless](https://github.com/saarati-app/school-records/actions/runs/51372847768) · [النشر](https://github.com/saarati-app/school-records/actions/runs/51374297546) · [التحقق الخارجي](https://github.com/saarati-app/school-records/actions/runs/51374790053)
- الملف المحمول `School-Records-V5-Pre-Launch-01.zip` (119681862 بايت)، المصدر الكامل 815 ملفًا وبصماتها SHA-256. تم تنزيل نسخة المستخدم المحفوظة وإعادة فك الضغط ومطابقة 815/815 ملفًا وفتح 192/192 PDF.
- SHA-256 ZIP: `dde47a2b49eeceddd2aa03222704f4b3defb30a3ff6d704e70b6da1065ed98ce`.
- [توليد الأرشيف](https://github.com/saarati-app/school-records/actions/runs/51373013055)؛ نسخة GitHub ثابتة، وملف محمول خاص أُعطي للمستخدم للحفظ محليًا. لا يحتوي الأرشيف على قاعدة بيانات المدرسة الفعلية أو الأسرار.

## الاستعادة الآمنة
1. أنشئ فرع استعادة جديدًا من هذا الالتزام (لا force-push ولا تحرك فرع backup).
2. افحص ZIP بقائمة SOURCE_SHA256SUMS.txt، وشغّل الاختبارات في بيئة معزولة. راجع deploy/START-HERE-AR.md وserver-development/OPERATIONS-AR.md وRECOVERY-AR.md.
3. احتفظ بنسخة بيانات مشفرة حديثة قبل أي استعادة واختبر توافق قاعدة البيانات؛ لا تكتب فوق البيانات الأحدث ولا تهيّئ خادمًا حيًا. عند نقل الاستضافة استعد الإعدادات الخاصة/المفاتيح/قاعدة البيانات والمرفقات من نسخها المشفرة المستقلة، واختبر HTTPS والصلاحيات والتوقيع والمزامنة.
4. انشر commit الناتج من مسار Full + Rootless + controlled staging ثم تحقق خارجيًا. لا تجعل الإصدار السابق يستبدل بيانات جديدة.
5. هذه نقطة رقم 1 لإصدار 39f269f فقط؛ حزمة الإرسال التلقائي لغياب المعلمين الموقّع وتوسيع الأرشيف المشفر اختُبرت منفصلة وما زالت قيد الدمج. لا تعتبرها مشمولة في هذه النسخة حتى إصدار لاحق مثبت.
