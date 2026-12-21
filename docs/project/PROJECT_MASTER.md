# سجلاتي المدرسية — المرجع المشترك
آخر تدقيق: 2026-12-19. هذا هو مدخل الاستئناف لكل من ChatGPT وDot؛ المرجع الفني هو GitHub وليس ذاكرة محادثة منفردة.

| الملف | الغرض |
|---|---|
| [REQUIREMENTS.md](REQUIREMENTS.md) | المتطلبات والمرجع التفصيلي |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | الحالة الفعلية ونقطة الاستعادة |
| [DEVELOPMENT_RULES.md](DEVELOPMENT_RULES.md) | التفويض والمنهجية الجديدة |
| [TEST_RESULTS.md](TEST_RESULTS.md) | أدلة الاختبارات وحدودها |
| [PROGRESS.json](PROGRESS.json) | العدادات المستقلة وقواعدها |
| [NEXT_TASKS.md](NEXT_TASKS.md) | مسارات الإغلاق والأولويات |
| [HANDOVER.md](HANDOVER.md) | التنسيق واستئناف العمل |
| [WORK_STATUS.json](WORK_STATUS.json) | حالة العمل وملكية الدفعات |
| [فهرس المرجع التاريخي](reference/INDEX.json) | جميع أوراق المصنف المرجعي وإحداثياتها |
| [أرشيف المرجع](reference/workbook-history.zip) | 82 ورقة؛ JSON قابل للاستخراج والقراءة، مع حجب الخصوصية |
| [متابعة إضافات Dot](reference/dot-addendum.json) | تفاصيل N01–N12 التاريخية |

المستودع [school-records](https://github.com/saarati-app/school-records)، فرع التطوير `hani-v5-6-development`. لا تعديل على V5؛ V6 هو البيئة التجريبية. الوثائق الفنية السابقة محفوظة في [server-development](../../server-development)، خصوصًا [القبول](../../server-development/ACCEPTANCE-AR.md)، [التشغيل](../../server-development/OPERATIONS-AR.md)، [الاستعادة](../../server-development/RECOVERY-AR.md)، [الدمج](../../server-development/MAJOR-CONSOLIDATED-AR.md) و[الصلاحيات والإشعارات](../../server-development/PERMISSIONS-NOTIFICATIONS-AR.md). لا تُستبدل هذه المستندات.

المصنف الخاص School-Records-Master-2026-12-19-Verified.xlsx، النسخة 7، هو أصل المتطلبات التفصيلية. نسخة نصية من جميع أوراقه مرفقة هنا بعد الحجب؛ لا تنشر بيانات حساسة. أي نقص في المحادثات غير المسترجعة أو دلائل لم تُفتح يُعلّم صراحة وليس دليل قبول.

مرجع إضافي من Dot: [RELEASE_CHECKPOINT.json](RELEASE_CHECKPOINT.json). آخر نشر مثبت وفحص خارجي موثق في [PROJECT_STATUS.md](PROJECT_STATUS.md) و[WORK_STATUS.json](WORK_STATUS.json).

## لوحة المالك (إضافة 19 ديسمبر)
[مرجع لوحة متابعة التطوير](https://github.com/saarati-app/school-records/blob/fd05b10c57cbf6e8a820970a6b8cc67e60508ed7/docs/project/OWNER_DASHBOARD.md) — فرع مستقل اجتاز الاختبار، والتفعيل التجريبي ينتظر الدمج والمهاجرة الآمنة. [حالة العمل](WORK_STATUS.json).

أحدث مرشح جاهز لبروفة النشر: [54ac0ff](https://github.com/saarati-app/school-records/commit/54ac0ffbe6c98f7a57ea912c4ea436b78416b1db) و[بروفة 50500679413](https://github.com/saarati-app/school-records/actions/runs/50500679413). المرجع الأحدث للحالة هو WORK_STATUS وRELEASE_CHECKPOINT، لا يعني الاختبار نشرًا فعليًا.

**أحدث نشر للوحة المالك:** [الإصدار المدمج](https://github.com/saarati-app/school-records/commit/97ff34372a2fd121c391f143089bc686666a79af)، [نتيجة النشر](https://github.com/saarati-app/school-records/actions/runs/50502981833)، [التحقق الخارجي](https://github.com/saarati-app/school-records/actions/runs/50503333297). [توثيق اللوحة](OWNER_DASHBOARD.md). راجع WORK_STATUS وRELEASE_CHECKPOINT للقبول المعلق.


## توجيه نهائي: V5 الأصلية بعد التطوير
[استمرارية V5 والمزامنة والعدادات وكلمات المرور](V5_CONTINUITY_LIVE.md). هذا التوجيه يضيف المتطلبات دون إلغاء المتطلبات السابقة.

- [مرجع تشغيل واجهة V5 الأصلية في البيئة التجريبية](https://github.com/saarati-app/school-records/blob/f48075c867f94c3dfe038ad09d2b08d7d7ed51ab/docs/project/NATIVE_V5_HOSTED_CHECKPOINT.md) — حزمة حقيقية قيد فحوص النشر، لا تدّعي نشرًا قبل WORK_STATUS.


- [تفصيل عدادات V5 ومصادرها](OWNER_COUNTER_DRILLDOWN.md) — نشر 20 ديسمبر، راجع حالة المشروع والاختبارات للنسخة المثبتة.


## تحديث موثق — ٢٠ ديسمبر ٢٠٢٦، ٠٧:٤٧ الرياض
- نُشر على مرفقي الإصدار [2605cbe](https://github.com/saarati-app/school-records/commit/2605cbed0dde3fca109b59de0986277c0f75b2b7)، [النشر 50582298680](https://github.com/saarati-app/school-records/actions/runs/50582298680)، [التحقق الخارجي 50582503049](https://github.com/saarati-app/school-records/actions/runs/50582503049).
- 13/13 مجموعات CI ناجحة؛ [54/54 اختبارات الواجهات](https://github.com/saarati-app/school-records/actions/runs/50581907479)، [6/6 اختبارات الحساب](https://github.com/saarati-app/school-records/actions/runs/50581907588)، [اختبار الترحيل الشامل](https://github.com/saarati-app/school-records/actions/runs/50581907493). تمت مطابقة بيانات الجداول القديمة الـ26 وترحيل إضافي إلى 28 جدولًا، والنسخ والاستعادة وإعادة التشغيل. استعادة وتغيير الاسم اختُبرا على مدير مالك ومعلم اصطناعيين؛ صلاحية المالك ثابتة بمعرّف الحساب لا باسمه. لا تغيير لكلمة مرور محمد ولا اختبار قبول على أجهزته الحقيقية.
- استرداد الحساب يتطلب إعداد رموز استرداد خاصة بعد تسجيل الدخول، من [صفحة الحساب](https://91.226.221.62/hani-account-recovery.html). لا تُسجّل الرموز أو بيانات الدخول في GitHub.
- استكمال العمل: مسارات V5 المركزية المتبقية وربط أدلة رفع السجلات بالمهام؛ لا تغيير في عدادات القبول التاريخية أو اعتماد رسمي. Dot للمراقبة المستقلة دون نشر متزامن.


## تحديث وتسليم — ٢٠ ديسمبر ٢٠٢٦، ٠٨:٠٣ الرياض
- الإصدار الفعلي [87710be](https://github.com/saarati-app/school-records/commit/87710be86dbf6d5f0dc970fac0ff0cffc8fa51ba) منشور؛ [النشر 50583626648](https://github.com/saarati-app/school-records/actions/runs/50583626648)، [التحقق الخارجي 50583819991](https://github.com/saarati-app/school-records/actions/runs/50583819991)، 10/10 مجموعات ناجحة، [54/54](https://github.com/saarati-app/school-records/actions/runs/50583188447)، [13/13 عدادات المهام](https://github.com/saarati-app/school-records/actions/runs/50583188401). فشل [50582936576](https://github.com/saarati-app/school-records/actions/runs/50582936576) في تمييز Dot بعد نقل المسؤولية، وصحح وأعيد اختباره [50583188378](https://github.com/saarati-app/school-records/actions/runs/50583188378) بنجاح. لم يعد ترحيل قاعدة الحساب. لا قبول جديد للمدرسة الفعلية. 
- راجع [تدقيق الاجتماعات V5](MEETINGS_V5_AUDIT.md) و[جدولة النواقص 347](REMAINING_SCHEDULE.json). يظل ربط المحضر المولد بالقالب والموظفين الفعليين والتوقيع المركزي ودليل رفع سجل معين مهام مفتوحة، دون تغيير العدادات التاريخية. أول دفعة تالية الاجتماعات واعتماد تبعياتها. لا توجد دفعة نشر جارية، نقطة استئناف آمنة لـDot عند تسليم المسؤولية.


## تأسيس التنسيق الثلاثي — 20 ديسمبر 2026
راجع [SHARED_AGENT_PROTOCOL.md](SHARED_AGENT_PROTOCOL.md) قبل أي تسليم إلى جوجو. هذه دفعة توثيق معزولة للمراجعة، لا تصريح بالكتابة أو النشر حتى إغلاق بوابة التأسيس.

## قرار المالك الأحدث — 21 ديسمبر 2026: تنفيذ وتسليم بإدارة ChatGPT وحده
- ألغى محمد مشاركة جوجو في المشروع بالكامل. لا تكليف أو مراجعة أو كتابة أو استخدام لتفويض العمل السابق؛ تحفظ الفروع والتسليمات والأدلة التاريخية بلا حذف. لم تثبت هوية تقنية مستقلة لجوجو، لذلك لا يُدّعى إبطال وصول تقني ولا يُغيّر وصول حساب المالك المشترك عشوائيًا.
- ChatGPT مسؤول التنفيذ والتكامل والنسخ والاستعادة والمراجعة والنشر بعد اكتمال الشروط؛ Dot مراقبة بالقراءة فقط إلى أن يصدر تكليف مستقل جديد من محمد. هذا النص يلغي أي توزيع تشغيلي أقدم للأدوار دون محو التاريخ.
- الأولوية: استكمال أدلة النسخ المستقلة والمفتاح القابل للاسترداد والاستعادة على هدف مستقل، ثم مراجعة مرشحي الجدول #8 و#9 والنشر المنضبط في موقع سجلاتي الحالي وتحقق محمد الفعلي. لا مراسلة لمرفقي ولا شراء ولا نقل بيانات حقيقية أو تجاوز شروط الإصدار. الحجز المشترك BLOCKED، generation=0، وsafe_to_merge=false / safe_to_deploy=false حتى إثبات الجاهزية.
- المرجع الحاكم: WORK_STATUS.json → collaboration_setup.owner_operating_direction_20261221.chatgpt_sole_delivery_direction_20261221.
