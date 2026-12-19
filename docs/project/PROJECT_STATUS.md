# الحالة الفعلية — 2026-12-19
- الرأس البرمجي المرجعي: [b8ba246](https://github.com/saarati-app/school-records/commit/b8ba2461092ebcdb5375afa9d06afa22e20b7533) — أحدث عمل Dot عند المراجعة، 11 commit بعد 9e34aa7 دون تأخر.
- آخر نشر V6 التجريبي على مرفقي وفق المصنف وشاهد تشغيل GitHub: b8ba246، [النشر 50476640040](https://github.com/saarati-app/school-records/actions/runs/50476640040) ناجح؛ [HTTPS خارجي 50476774501](https://github.com/saarati-app/school-records/actions/runs/50476774501) ناجح. عنوان الخادم غير مدرج في المستودع العام؛ في المرجع الخاص.
- مرجع staging في فرع البنية: infra-check/staging-release.txt عند 063a28304097406f9efb234fc9b8842fc4d01a20. لا نشر لتغييرات التوثيق وحدها. آخر إصدار رسمي V5 محفوظ دون تغيير.
- أحدث عمل: استعادة الاتصال في جلسة التوقيع مع بقاء ما كتب في الصفحة، فرق المراجعة ومنع الإرسال التلقائي أو تكرار التوقيع. سبقه ربط الغياب المرجّل والانتظار والمساءلة وإفادة المعلم وقرار المدير والتوقيع والأرشيف العربي، تقويم الاستثناءات، سجل حضور بديل. جميعها تجريبية ببيانات اصطناعية.
- حدود: قبول أجهزة فعلية 0/36؛ الربط المتكامل والمعايير الكاملة غير مغلقة. لا اعتماد بيانات المدرسة الفعلية أو إطلاق رسمي. لا ادعاء بفحص مباشر للخادم عبر SSH هنا؛ دليل النشر والفحص الخارجي من Actions.
- الخصوصية: المستودع عام عند التدقيق، لا تخزن بيانات الطلاب/المعلمين أو أسرار أو عنوان الخادم؛ المصنف الكامل الخاص محفوظ خارج GitHub.
- راجع [الأدلة](TEST_RESULTS.md) و[العدادات](PROGRESS.json) و[الحالة التشغيلية](WORK_STATUS.json). 

نقطة عمل ChatGPT المستقلة: [فرع الحزمة المتكاملة](https://github.com/saarati-app/school-records/tree/hani-v6-integrated-chatgpt-20261219) عند [3b0e444](https://github.com/saarati-app/school-records/commit/3b0e444611c5d33f9a79cdb2e2b4c9631ba23693)، [اختبار 50479249905](https://github.com/saarati-app/school-records/actions/runs/50479249905) ناجح 8/8. حُفظ كجزء من الحزمة لا كإصدار رئيسي. النسخة المنشورة ما زالت b8ba246، لا دمج أو نشر لجزء غير مكتمل.

تقدم Dot متزامنًا: [54da29a](https://github.com/saarati-app/school-records/commit/54da29acd5b6c3b81b97e9ebcf7353905f27c90b) خاص بطابور الحضور وعزل التعارض ومنع تكرار جلسة مختلفة؛ احتفظ بملكية Dot الحالية ونطاقه. لا يوجد تعارض ملفات برمجية مع نقطة الإشعارات المستقلة عند المقارنة. فشل اختبار تلقائي واحد في نسخة التوثيق بسبب المهلة؛ راجع [سجل النتائج](TEST_RESULTS.md). آخر SHA منشور المذكور أعلاه كان مثبتًا قبل هذا التحديث؛ لا تفترض نشر 54da29a دون فحص.

## آخر حالة فعلية (2026-12-19، 14:13 بتوقيت الرياض)
صدر عن خادم مرفقي HANI_STAGE_READY للنسخة [228b0be](https://github.com/saarati-app/school-records/commit/228b0be27d658443b5d7575f354a2573471db61c) ضمن [50480215886](https://github.com/saarati-app/school-records/actions/runs/50480215886)، وأعاد [الفحص الخارجي 50480343444](https://github.com/saarati-app/school-records/actions/runs/50480343444) تأكيد SHA والجاهزية وHTTPS ومنع الوصول غير المصرح والمنافذ الداخلية. هذه أحدث نسخة منشورة مؤكدة وتتجاوز b8ba246 المذكورة تاريخيًا. بيئة اصطناعية فقط. عمل ChatGPT المعزول [064f307](https://github.com/saarati-app/school-records/commit/064f307ce2f5dfaf300cf2b7fb8ec4eb947f96ca) ناجح 15/15 ولم يدمج أو ينشر. لا تغيير للعدادات أو اعتماد أجهزة فعلية.

## نُشرت الحزمة في تجريبي مرفقي
- الإصدار `590c68778763e464fb76695de9a02142f7c7bc70`: [النشر والنسخ والاستعادة](https://github.com/saarati-app/school-records/actions/runs/50482196733) و[التحقق الخارجي HTTPS](https://github.com/saarati-app/school-records/actions/runs/50482314959) عند 14:34 بتوقيت الرياض. مرحلة تجريبية، لا إطلاق رسمي.
- [WebKit/PostgreSQL 36/36](https://github.com/saarati-app/school-records/actions/runs/50481792446) و[الإشعارات 13 وحدة + 2 WebKit](https://github.com/saarati-app/school-records/actions/runs/50481792468). [الفحص العام](https://github.com/saarati-app/school-records/actions/runs/50481792458)، [الواجهة الموسعة](https://github.com/saarati-app/school-records/actions/runs/50481792440)، [البروفة](https://github.com/saarati-app/school-records/actions/runs/50481792439) نجحت.
- الشهادة التجريبية بتوقيع المدير وPDF A4 وأرشيف مطابق؛ الإشعارات داخلية محدودة بحسب الدور والجلسة. القبول المادي وWeb Push خارج الإثبات. حُفظ Excel الخاص v9 دون إعادة حساب العدادات.

## نقطة عمل موازية — لوحة متابعة المالك
hani-v6-owner-dashboard-20261219؛ [النسخة المختبرة](https://github.com/saarati-app/school-records/commit/fd05b10c57cbf6e8a820970a6b8cc67e60508ed7)، [24/24](https://github.com/saarati-app/school-records/actions/runs/50483246112)؛ غير منشورة. أحدث رأس مشترك ملاحظ 7e92784d528dc2856acc8d14eefad4aea2599eb4 مع عمل Dot أحدث تحت الاختبار. المنحة الخاصة والمهاجرة والأداة الخاصة جاهزة في الفرع؛ التفعيل يحتاج قناة مسؤول قاعدة البيانات الخاصة، الحساب الحصري ومراجعة مسار التحديث المقيّد. النسخة المنشورة المثبتة في سجل العمل 590c687 لا تُستبدل بادعاء نشر اللوحة. لا تغيير لـV5 ولا العدادات.

## النشر التجريبي عند 14:53 بتوقيت الرياض
- الإصدار `cb2443e4bb6f808cf1962ca51005c15adbe550c8`: [النشر والاستعادة](https://github.com/saarati-app/school-records/actions/runs/50484006262)، [تحقق HTTPS الخارجي](https://github.com/saarati-app/school-records/actions/runs/50484121899) الساعة 14:54. أُغلق حجز الفرع المؤقت بعد نجاح النشر.
- إشعار الحضور يفتح اليوم المعني، وتُصفّى طلبات التوقيع قبل الحد؛ الأرشيف يفرز حسب النوع والسنة والمرجع دون كشف حالة السجل. [37/37 في WebKit وPostgreSQL](https://github.com/saarati-app/school-records/actions/runs/50482999494). اجتاز رأس النشر [الفحص العام](https://github.com/saarati-app/school-records/actions/runs/50483531070) و[البروفة](https://github.com/saarati-app/school-records/actions/runs/50483531066).
- Excel الخاص v10 دون إعادة احتساب. لم يتغير V5 ولم يعتمد إصدار رسمي أو أجهزة فعلية.


## حزمة لوحة المالك — 19 ديسمبر 2026، 17:30 الرياض
- أحدث إصدار منشور مثبت بواسطة Dot: `6dbc58f48dd80c30d0f8191503c305363eb94bd4` ([النشر](https://github.com/saarati-app/school-records/actions/runs/50497128939)، [التحقق الخارجي](https://github.com/saarati-app/school-records/actions/runs/50497264412))؛ راجع RELEASE_CHECKPOINT. لم تُفعل لوحة المالك فيه.
- مرشح مستقل `ee5782a243dfa59b5ea3d8ab9fae7e43b461e5b4` [نتائج 29/29](https://github.com/saarati-app/school-records/actions/runs/50499056965) فوق أحدث مرجع Dot. لا تعارض ملفات مثبت. الحزمة تشمل مسار تحضير خاص واستعادة قبل ترحيل إضافي، وحماية الحساب واستقاء سجل النشر الفعلي. لا تنشر قبل إعداد المنحة الخاصة والتحقق من القاعدة.
- حالة العمل: تجديد جلسة دخول مزود الخادم يتطلب موافقة المالك؛ لم تتغير قاعدة مرفقي في هذه الدفعة ولم ينشر المرشح. بعد الدخول، تحقق من الحالة الفعلية، جهز حسابًا حصريًا بكلمة مرور مخفية، استعد نسخة احتياطية مستقلة، ثم النشر المقيد واختبارات جلسة المالك وغيرها. لا تحديث للعدادات أو اعتماد أجهزة فعلية؛ لا تغيير V5.

## حزمة المالك – إثبات البروفة المعزولة 17:48 الرياض
دمج اختبارات Dot الإضافية فوق المرشح الحالي، [2/2](https://github.com/saarati-app/school-records/actions/runs/50500371078). [بروفة مرفقي المنفصلة](https://github.com/saarati-app/school-records/actions/runs/50500679413) للمرشح 54ac0ffbe6c98f7a57ea912c4ea436b78416b1db ناجحة: استعادة، حفظ الصفوف، ترحيل، إعادة تشغيل PostgreSQL، دخول HTTPS ورفض المدير المشترك والمعلم والمشرف والطالب وولي الأمر؛ كلها على runner اصطناعي لا VPS. لم ينشأ حساب المالك بعد: تعذر فتح الطرفية للمستخدم؛ استكمال تفعيل مؤقت آمن وتغيير إلزامي عند أول دخول قبل النشر. لا تغيير عدادات أو V5.
