# سجل أدلة الاختبار
مرجع الأدلة التاريخية الكامل: [أرشيف المصنف](reference/workbook-history.zip)، بما فيه أوراق CI/alpha والفهرس وسجل تدقيق 347. الاختبار 225 وCI235 نتائج ناجحة سابقة معتمدة بتوجيه المالك؛ لم يُسترجع هنا رقم تشغيلهما الدقيق، فلا نختلق رابطًا أو نتيجة رقمية. آخر دليل مباشر:
| تشغيل GitHub | النتيجة | النطاق |
|---|---|---|
| [50476151201](https://github.com/saarati-app/school-records/actions/runs/50476151201) | success | انحدار كامل، المصنف يوثق 54 اختبار متصفح |
| [50476151192](https://github.com/saarati-app/school-records/actions/runs/50476151192) | success | staging rootless |
| [50476151242](https://github.com/saarati-app/school-records/actions/runs/50476151242) | success | مصالحة/توقيع وإعادة اتصال |
| [50476151204](https://github.com/saarati-app/school-records/actions/runs/50476151204) | success | بوابات/مظهر |
| [50476640040](https://github.com/saarati-app/school-records/actions/runs/50476640040) | success | نشر مرفقي؛ job 155749426928 |
| [50476774501](https://github.com/saarati-app/school-records/actions/runs/50476774501) | success | HTTPS خارجي |
سجل الإصدارات السابقة في المصنف: 9e34aa7، 6a0e46a، 9f1d155، 224c18b، 4396504، 113bd3c، b50f8eb، ثم b8ba246. 
حدود الإثبات: WebKit/Chromium/PostgreSQL وحسابات اصطناعية ≠ جهاز iPad/iPhone فعلي، ولا اعتماد رسمي. التوقيع عند الانقطاع لا يبقى بعد إغلاق الصفحة بحسب الدليل، ولا يدعم الإرسال التلقائي. التقويم والمساءلة والحضور البديل لها قبول مدرسي مفتوح. لا تغيير للعدادات من نجاح هذه الاختبارات الجزئية. 
كل دفعة لاحقة تسجل SHA، run ID، النطاق، عدد النجاح/الفشل/غير المختبر، وقت النشر، دليل rollback، ومعيار البند الذي تغير. 

## نقطة حفظ التطوير المستقل — 19 ديسمبر
[3b0e444](https://github.com/saarati-app/school-records/commit/3b0e444611c5d33f9a79cdb2e2b4c9631ba23693) على `hani-v6-integrated-chatgpt-20261219`: [تشغيل 50479249905](https://github.com/saarati-app/school-records/actions/runs/50479249905) ناجح، job 155757512038؛ 7/7 اختبارات Node و1/1 اختبار واجهة WebKit ببيانات اصطناعية (إجمالي 8/8). لم يبدأ اختبار Chromium المحلي بسبب عدم وجود binary؛ CI WebKit عوّض اختبار الواجهة الاصطناعي. يثبت تحديث الإشعارات وإعادة الاتصال وعزل القراءة عند تغير الحساب والمدرسة وإخفاء المعرفات الشبيهة برقم الهوية في صندوق الإشعار. لا يثبت قبول N01/N03/N11 بالكامل أو Web Push أو الأجهزة الفعلية. لم يدمج أو ينشر هذا checkpoint. العدادات ثابتة.

## فحص تلقائي بعد رفع التوثيق (لا تعديل برمجي)
[50478915690](https://github.com/saarati-app/school-records/actions/runs/50478915690)، SHA d0dbb447: **53/54، فشل واحد**: teacher-followup-ui.spec.js تجاوز مهلة 30000ms في اختبار teacher iPhone لفتح الحصص وتسجيل الحضور والمتابعة. لا دليل على سبب وظيفي بعد، ولا يُحسب نجاحًا. مقارنة d0dbb447 مع b8ba246 تؤكد أن التغيير توثيق فقط. لا يُعاد تشغيل النسخة الأقدم كاملة؛ أحدث عمل Dot له اختبارات مستقلة تشمل الانحدار: [50479337592](https://github.com/saarati-app/school-records/actions/runs/50479337592)، [50479337603](https://github.com/saarati-app/school-records/actions/runs/50479337603)، [50479337668](https://github.com/saarati-app/school-records/actions/runs/50479337668). [فحص الواجهة الموسع 50479337580](https://github.com/saarati-app/school-records/actions/runs/50479337580) ناجح. راجع حالتها الحية قبل أي نشر؛ لا تُعد نتيجة غير مكتملة نجاحًا.

## نتيجة المرشح ونهاية التحقق (19 ديسمبر)
- [50479337592](https://github.com/saarati-app/school-records/actions/runs/50479337592) على 54da29a: 54/54؛ اختبار المعلم الذي تجاوز المهلة سابقًا نجح في 1.4 ثانية. [50479337603](https://github.com/saarati-app/school-records/actions/runs/50479337603)، [50479337668](https://github.com/saarati-app/school-records/actions/runs/50479337668)، [50479337580](https://github.com/saarati-app/school-records/actions/runs/50479337580) ناجحة.
- على آخر مرشح نشر 228b0be: [50479822239](https://github.com/saarati-app/school-records/actions/runs/50479822239)، [50479822183](https://github.com/saarati-app/school-records/actions/runs/50479822183)، [50479822150](https://github.com/saarati-app/school-records/actions/runs/50479822150) كلها success. عملية النشر [50480215886](https://github.com/saarati-app/school-records/actions/runs/50480215886) ناجحة، والفحص الخارجي [50480343444](https://github.com/saarati-app/school-records/actions/runs/50480343444) ناجح، سجل HANI_STAGE_READY مطابق للمرشح.
- الحزمة المعزولة 064f307، [50480216212](https://github.com/saarati-app/school-records/actions/runs/50480216212) ناجح: 13/13 Node (شامل HTTP الحقيقي)، 2/2 WebKit على واجهة اصطناعية، 0 فشل. تحديث صندوق الإشعار وعدد الإشعارات المتاحة في البوابة فقط؛ ليس اعتماد Web Push أو قبول الأجهزة. غير منشورة.

## نُشرت الحزمة في تجريبي مرفقي
- الإصدار `590c68778763e464fb76695de9a02142f7c7bc70`: [النشر والنسخ والاستعادة](https://github.com/saarati-app/school-records/actions/runs/50482196733) و[التحقق الخارجي HTTPS](https://github.com/saarati-app/school-records/actions/runs/50482314959) عند 14:34 بتوقيت الرياض. مرحلة تجريبية، لا إطلاق رسمي.
- [WebKit/PostgreSQL 36/36](https://github.com/saarati-app/school-records/actions/runs/50481792446) و[الإشعارات 13 وحدة + 2 WebKit](https://github.com/saarati-app/school-records/actions/runs/50481792468). [الفحص العام](https://github.com/saarati-app/school-records/actions/runs/50481792458)، [الواجهة الموسعة](https://github.com/saarati-app/school-records/actions/runs/50481792440)، [البروفة](https://github.com/saarati-app/school-records/actions/runs/50481792439) نجحت.
- الشهادة التجريبية بتوقيع المدير وPDF A4 وأرشيف مطابق؛ الإشعارات داخلية محدودة بحسب الدور والجلسة. القبول المادي وWeb Push خارج الإثبات. حُفظ Excel الخاص v9 دون إعادة حساب العدادات.

## لوحة المالك — 19 ديسمبر 2026
- [الحزمة الأولى](https://github.com/saarati-app/school-records/actions/runs/50482591648) 23/23، قبل إضافة المنحة المستقلة.
- [اختبار المنحة](https://github.com/saarati-app/school-records/actions/runs/50483044523) تعثر أولًا في مصدر GitHub ثم نجحت إعادة المحاولة.
- [نسخة نهائية](https://github.com/saarati-app/school-records/actions/runs/50483246112) 24/24: 19 وحدات وانحدار متأثر، اختبار PostgreSQL فعلي (منحة وتهيئة حساب حصري وإلغاء فوري ورفض نقل الملكية)، اختبار GitHub حي من رأس 7e92784، 3 WebKit بينها لوحة المالك على مقاسي iPad وiPhone. لا إخفاق في المحاولة النهائية. لم تنشر اللوحة على مرفقي ولم تُفعّل الهوية الفعلية؛ لا دليل أجهزة حقيقية.
- دلائل النسخة المنشورة السابقة 590c687: [54/54 اختبار متصفح](https://github.com/saarati-app/school-records/actions/runs/50481792458)، [36/36 WebKit/PG](https://github.com/saarati-app/school-records/actions/runs/50481792446)، [15/15 إشعارات](https://github.com/saarati-app/school-records/actions/runs/50481792468). مجموعات مستقلة لا تجمع كنسبة اكتمال عامة.

## النشر التجريبي عند 14:53 بتوقيت الرياض
- الإصدار `cb2443e4bb6f808cf1962ca51005c15adbe550c8`: [النشر والاستعادة](https://github.com/saarati-app/school-records/actions/runs/50484006262)، [تحقق HTTPS الخارجي](https://github.com/saarati-app/school-records/actions/runs/50484121899) الساعة 14:54. أُغلق حجز الفرع المؤقت بعد نجاح النشر.
- إشعار الحضور يفتح اليوم المعني، وتُصفّى طلبات التوقيع قبل الحد؛ الأرشيف يفرز حسب النوع والسنة والمرجع دون كشف حالة السجل. [37/37 في WebKit وPostgreSQL](https://github.com/saarati-app/school-records/actions/runs/50482999494). اجتاز رأس النشر [الفحص العام](https://github.com/saarati-app/school-records/actions/runs/50483531070) و[البروفة](https://github.com/saarati-app/school-records/actions/runs/50483531066).
- Excel الخاص v10 دون إعادة احتساب. لم يتغير V5 ولم يعتمد إصدار رسمي أو أجهزة فعلية.


### 2026-12-19 — حزمة المالك المتكاملة (مستقلة، لا نشر)
- [CI 50499056965](https://github.com/saarati-app/school-records/actions/runs/50499056965) للمرشح `ee5782a243dfa59b5ea3d8ab9fae7e43b461e5b4`: 24/24 وحدة وانحدار متأثر + 1/1 PostgreSQL معزول + 1/1 مصدر GitHub الفعلي (رأس 2bda858، تحقق خارجي 50497264412) + 3/3 WebKit محاكاة iPad/iPhone والإشعارات = 29/29، 0 فشل، 0 تخطي. تحقق صياغة سكربتي التحضير والتحديث. لا يعد اختبار نشر أو قبول أجهزة فعلية أو إثبات ترحيل مرفقي.

### 17:48 — بروفة المالك المتكاملة
[50500371078](https://github.com/saarati-app/school-records/actions/runs/50500371078): اختبارا دمج صلاحيات Dot 2/2. [50500679413](https://github.com/saarati-app/school-records/actions/runs/50500679413): نجاح بروفة النشر على runner مستقل (HANI_OWNER_BACKUP_RESTORE_REHEARSAL_OK، HANI_OWNER_ORIGINAL_ROWS_PRESERVED، HANI_OWNER_PRIVATE_PREPARE_OK، HANI_STAGE_UPDATE_OK، HANI_OWNER_HTTPS_ROLE_ISOLATION_OK). لا يعد دليل نشر VPS أو جهاز فعلي.

### تفعيل المالك بكلمة مرور مؤقتة
نجحت [وحدات وPostgreSQL وWebKit](https://github.com/saarati-app/school-records/actions/runs/50501750371) و[صلاحيات الدمج](https://github.com/saarati-app/school-records/actions/runs/50501750352) و[بروفة HTTPS](https://github.com/saarati-app/school-records/actions/runs/50501750346) للمرشح `b39d62691631ab1aafa0d509ad2ac7a297ee8238`. على مرفقي نفسه ظهرت HANI_OWNER_BACKUP_RESTORE_REHEARSAL_OK وHANI_OWNER_ORIGINAL_ROWS_PRESERVED وHANI_OWNER_PRIVATE_PREPARE_OK؛ لم ينشر التطبيق الجديد بعد. لا تغيير للعدادات أو V5.

### لوحة المالك — نشر فعلي 19 ديسمبر 2026
- الإصدار الفعلي `97ff34372a2fd121c391f143089bc686666a79af`: [فحص عام 54/54](https://github.com/saarati-app/school-records/actions/runs/50502355292)، [البروفة](https://github.com/saarati-app/school-records/actions/runs/50502355235) نجحت في المحاولة الثانية بعد إخفاق تحقق مصدر اللوحة في الأولى، [النشر](https://github.com/saarati-app/school-records/actions/runs/50502981833) نجح بعد معالجة قفل موروث من عملية conmon بإعادة تشغيل التطبيق دون حذف القفل، [HTTPS خارجي](https://github.com/saarati-app/school-records/actions/runs/50503333297) ناجح. فحص فعلي داخل مرفقي: 428 وتغيير إجباري دون cookie للحساب الحصري، 403 لجميع الأدوار الخمسة، 401 بدون جلسة. قراءة GitHub حيّة 6/25 وتحذير مصدر واحد؛ لا يدعى اكتمال جميع الحقول. النسخ والاستعادة وحفظ الصفوف مثبتة. اختبار الدخول بعد تغيير المالك كلمة مروره وقبول أجهزة فعلية لا يزالان مفتوحين. إصلاح سكربت وراثة القفل منفصل `75cc402e42b232b27ac56758ff2c14a60a956673`، bash -n واختبار FD محلي ناجحان، غير منشور. لا أسرار ولا هوية حساب في هذه الوثائق، لا تغيير لعدادات V5/V6.

### قبول المستخدم الفعلي — الآيباد
19 ديسمبر 2026: أكد المالك إتمام خطوة الدخول وأرسل صورة من Safari على آيباد حقيقي تُظهر رسالة «تم تسجيل الدخول» وبوابة المدير. الصورة لا تُظهر لوحة المالك نفسها ولا هوية الحساب؛ لا يُعد ذلك إثباتًا لاختبار اللوحة أو الآيفون أو تغيير كلمة المرور على مستوى قاعدة البيانات. لم تُرفع الصورة أو أي بيانات خاصة، ولم تتغير العدادات. الخطوة التالية: فتح لوحة المالك في جلسة Safari نفسها والتحقق المرئي.

### قبول لوحة المالك على الآيباد الحقيقي — 19 ديسمبر
أرسل المالك صورًا تؤكد ظهور اللوحة المحمية على Safari وقراءة العدادات والاختبارات، وهذا قبول مرئي للوحة الحالية فقط. يطلب تبسيطها، وتقديم العدادات، وقراءة دقيقة، والوصول من صدر البوابة. المرشح 2c25bf0f45cd0c1707cffa8d6a6f70b3d5c1839c اجتاز 7 اختبارات محلية؛ CI والنشر معلقان. لا تعديل للعدادات؛ لا دليل قبول iPhone فعلي.

- مرشح تبسيط المالك: [50504842791](https://github.com/saarati-app/school-records/actions/runs/50504842791) ناجح (وحدات، صلاحيات، PostgreSQL، مصدر GitHub، محاكاة WebKit). لا نشر قبل الاختبار المتكامل؛ أضيف تحقق مباشر جديد لمصدري العدادات والنشاط في الحزمة المدمجة.

## متابعة V5 الأصلية — 19 ديسمبر
- حزمة الاستمرارية cd2b915cea896a3de0bb8132f15d4a9c63e7c24c [فحص شامل 54/54](https://github.com/saarati-app/school-records/actions/runs/50530831529)، [فحص المالك](https://github.com/saarati-app/school-records/actions/runs/50530831526) ناجحان. [اختبار حسابات](https://github.com/saarati-app/school-records/actions/runs/50529975646) ناجح؛ تعذر المصدر العام في محاولتين، اختُبر مصدر GitHub الفعلي عبر صلاحية Actions المقيدة كبديل CI فقط.
- [V5 WebKit وPostgreSQL 2/2](https://github.com/saarati-app/school-records/actions/runs/50530789169) و[تحديث تلقائي جهازين 2/2](https://github.com/saarati-app/school-records/actions/runs/50531228032) ناجحان في سياقات آيفون وآيباد محاكاة؛ بيانات اصطناعية. لا قبول أجهزة فعلية.
- [البروفة السابقة](https://github.com/saarati-app/school-records/actions/runs/50531038979) نجح حفظ واستعادة جميع صفوف القاعدة، وترحيل 24→26 جدولًا، والمنع دون جلسة، وفشلت قراءة لقطة V5 عبر HTTPS بسبب صلاحيات دور التطبيق؛ التصحيح في f48075c867f94c3dfe038ad09d2b08d7d7ed51ab مع تحقق صلاحيات جاهزية. لا نشر لهذا المرشح حتى الفحص النهائي.


## نشر واجهة V5 الأصلية — 19 ديسمبر 2026، 22:54 الرياض
- الإصدار المنشور `84bf81b69a0daf3aa167eb25ada9860e6701a3c4`، [النشر](https://github.com/saarati-app/school-records/actions/runs/50532283091)، [HTTPS خارجي](https://github.com/saarati-app/school-records/actions/runs/50532469068). نجاح فعلي: الترحيل الإضافي 24→26 جدولًا، النسخ والاستعادة، استمرار القاعدة بعد إعادة التشغيل، رفض طلبات V5 والمالك دون جلسة، شهادة HTTPS، وتطابق الإصدار.
- الواجهة الأصلية محمية للمالك في `/api/signing/v5/index.html`، بعد دخول البوابة نفسها. تزامن لقطة PostgreSQL كل 10 ثوانٍ عند تأكيد أساس مشترك وخلو المسودات؛ لا كتابة فوق اختلاف أو جلسة أخرى. عدادات حقيقية، تحديثات كل 10 ثوانٍ للمصادر المحلية، نشاط GitHub بحسب حد المصدر (3 دقائق)، تغيير كلمة السر ذاتيًا بحد أدنى 8، دون اشتراط تركيب أحرف معينة مع رفض الكلمات الشائعة. لا تغيير لنسخة main.
- اختبارات الالتزام نفسه: 11/11 مجموعات، [انحدار شامل 54/54](https://github.com/saarati-app/school-records/actions/runs/50531706228)، [بروفة](https://github.com/saarati-app/school-records/actions/runs/50531706212)، [V5 WebKit وPostgreSQL](https://github.com/saarati-app/school-records/actions/runs/50531706327)، [صلاحية المالك](https://github.com/saarati-app/school-records/actions/runs/50531706205). الاختبارات الآلية ليست قبول أجهزة Apple فعلية. بيئة اصطناعية فقط؛ لا بيانات مدرسة فعلية ولا إغلاق عدادات. ملف Excel v13، 82 ورقة؛ خطة إغلاق النواقص 12 مسارًا محفوظة.
- التالي: Prioritize Dot native absence handoff 1b4672eba657fec9765dea684534bf080633c63a with conflict guards; then individual V5 form/record central parity, signature/archiving links, evidence-backed upload task ledger, remaining Excel P0/P1 requirements; physical iPhone/iPad acceptance pending. Keep stable V5 main untouched.


### ربط غياب V5 الأصلي بالسجل المركزي
مرشح 401d62f0840f86300e942e7c6f39c24bd9a66307، [اختبار WebKit + PostgreSQL 2/2](https://github.com/saarati-app/school-records/actions/runs/50536363982) ناجح: نموذج الغياب الأصلي، القراءة المتبادلة، عدم تعديل المسودة، منع التكرار، منع حساب غير المالك في المسار المستضاف. لم ينشر بعد؛ الفحوص المتكاملة والنشر الفعلي والقبول على الأجهزة لازمة. العدادات لا تتغير.


### 20 ديسمبر — تعميق عدادات V5
مرشح مستقل `dc480edfc936deb1d1a265308585c6cf89d77242` [فحص](https://github.com/saarati-app/school-records/actions/runs/50568692945): 8 اختبارات برمجية و2 WebKit ناجحة، اختبار PostgreSQL مؤجل في هذا الفحص الموجّه إلى CI المدمج. 347 بندًا تاريخيًا في 12 مسارًا من Excel v14، بلا تغير للقبول. حافظ على تسليم Dot الأخير وفرع الحسابات المستقل. النشر فقط بعد نجاح الفحوص الفعلية للإصدار المدمج.


### نشر عدادات V5 المتفرعة — 20 ديسمبر، 05:18 الرياض
- الإصدار المنشور `02acc9078093eb4fbc26ff1f432b011538dc3e48`، [النشر](https://github.com/saarati-app/school-records/actions/runs/50569422794)، [التحقق الخارجي HTTPS](https://github.com/saarati-app/school-records/actions/runs/50569576850) ناجحان، و[الاختبار الشامل 54/54](https://github.com/saarati-app/school-records/actions/runs/50568975502)، [البروفة](https://github.com/saarati-app/school-records/actions/runs/50568975484)، [العدادات](https://github.com/saarati-app/school-records/actions/runs/50568975496)، [WebKit + PostgreSQL](https://github.com/saarati-app/school-records/actions/runs/50568975481)، جميع 7 مجموعات على الالتزام نفسه ناجحة. ثبتت استعادة النسخة، استمرار القاعدة بعد إعادة التشغيل، رفض الواجهة دون جلسة، وتطابق الإصدار.
- نفس رابط المالك `/api/signing/owner-project.html` ورابط V5 `/api/signing/v5/index.html`؛ فتح المجموعات والعدادات الفرعية وإبقاء حالتِها عند التحديث، 12 مسار Excel v14 = 347 بند تدقيق تاريخي (209 جزئي، 80 تدقيق مطلوب، 42 نقص مثبت، 13 نجاح آلي محدود، 3 مؤجلة)، وليس قبولًا جديدًا. قراءة WORK_STATUS وPROGRESS كل 10 ثوانٍ، GitHub Actions كل 3 دقائق حسب حصة المصدر؛ أعداد قاعدة البيانات حقيقية. عدادات القبول لا تتغير.
- حزمة استرداد الحساب وتغيير اسم الدخول على فرع مستقل `hani-v5-account-integration-20261220`، Commit `525fa116301fa3e045684c36f2d7b90580303a08`، [6/6 اختبارات](https://github.com/saarati-app/school-records/actions/runs/50569077549) ناجحة؛ لم ترحّل إلى مرفقي، لم تتغير كلمة مرور أو بيانات حساب حقيقي. التالي بوابة ترحيل محكومة، نسخ واستعادة واختبار HTTPS. قبول أجهزة المستخدم الفعلية والإطلاق الرسمي ما زالا غير مكتملين.


### 2026-12-20 — account hosted candidate checkpoint
- Commit `342ce1cad49fbf710e7669c3966db3845627a0d7`, JS/Python/shell syntax checked locally. GitHub actual runs [hosted migration](https://github.com/saarati-app/school-records/actions/runs/50581639188) and [account recovery](https://github.com/saarati-app/school-records/actions/runs/50581639127), in progress at recording. Not a pass, not published, no acceptance count change.


## تحديث موثق — ٢٠ ديسمبر ٢٠٢٦، ٠٧:٤٧ الرياض
- نُشر على مرفقي الإصدار [2605cbe](https://github.com/saarati-app/school-records/commit/2605cbed0dde3fca109b59de0986277c0f75b2b7)، [النشر 50582298680](https://github.com/saarati-app/school-records/actions/runs/50582298680)، [التحقق الخارجي 50582503049](https://github.com/saarati-app/school-records/actions/runs/50582503049).
- 13/13 مجموعات CI ناجحة؛ [54/54 اختبارات الواجهات](https://github.com/saarati-app/school-records/actions/runs/50581907479)، [6/6 اختبارات الحساب](https://github.com/saarati-app/school-records/actions/runs/50581907588)، [اختبار الترحيل الشامل](https://github.com/saarati-app/school-records/actions/runs/50581907493). تمت مطابقة بيانات الجداول القديمة الـ26 وترحيل إضافي إلى 28 جدولًا، والنسخ والاستعادة وإعادة التشغيل. استعادة وتغيير الاسم اختُبرا على مدير مالك ومعلم اصطناعيين؛ صلاحية المالك ثابتة بمعرّف الحساب لا باسمه. لا تغيير لكلمة مرور محمد ولا اختبار قبول على أجهزته الحقيقية.
- استرداد الحساب يتطلب إعداد رموز استرداد خاصة بعد تسجيل الدخول، من [صفحة الحساب](https://91.226.221.62/hani-account-recovery.html). لا تُسجّل الرموز أو بيانات الدخول في GitHub.
- استكمال العمل: مسارات V5 المركزية المتبقية وربط أدلة رفع السجلات بالمهام؛ لا تغيير في عدادات القبول التاريخية أو اعتماد رسمي. Dot للمراقبة المستقلة دون نشر متزامن.


## تحديث وتسليم — ٢٠ ديسمبر ٢٠٢٦، ٠٨:٠٣ الرياض
- الإصدار الفعلي [87710be](https://github.com/saarati-app/school-records/commit/87710be86dbf6d5f0dc970fac0ff0cffc8fa51ba) منشور؛ [النشر 50583626648](https://github.com/saarati-app/school-records/actions/runs/50583626648)، [التحقق الخارجي 50583819991](https://github.com/saarati-app/school-records/actions/runs/50583819991)، 10/10 مجموعات ناجحة، [54/54](https://github.com/saarati-app/school-records/actions/runs/50583188447)، [13/13 عدادات المهام](https://github.com/saarati-app/school-records/actions/runs/50583188401). فشل [50582936576](https://github.com/saarati-app/school-records/actions/runs/50582936576) في تمييز Dot بعد نقل المسؤولية، وصحح وأعيد اختباره [50583188378](https://github.com/saarati-app/school-records/actions/runs/50583188378) بنجاح. لم يعد ترحيل قاعدة الحساب. لا قبول جديد للمدرسة الفعلية. 
- راجع [تدقيق الاجتماعات V5](MEETINGS_V5_AUDIT.md) و[جدولة النواقص 347](REMAINING_SCHEDULE.json). يظل ربط المحضر المولد بالقالب والموظفين الفعليين والتوقيع المركزي ودليل رفع سجل معين مهام مفتوحة، دون تغيير العدادات التاريخية. أول دفعة تالية الاجتماعات واعتماد تبعياتها. لا توجد دفعة نشر جارية، نقطة استئناف آمنة لـDot عند تسليم المسؤولية.


## النشر الفعلي 20 ديسمبر 2026، 10:19 الرياض
- الإصدار 57047cd7035f9d9947afdd3cc6b998b3fad95613؛ [الاختبار 54/54](https://github.com/saarati-app/school-records/actions/runs/50595152365)، [اختبار الاجتماعات وPDF وWebKit](https://github.com/saarati-app/school-records/actions/runs/50595152464)، 8/8 مجموعات، [النشر](https://github.com/saarati-app/school-records/actions/runs/50595589491)، [التحقق الخارجي](https://github.com/saarati-app/school-records/actions/runs/50595729485) ناجحة. HANI_STAGE_READY وHANI_PREMIUM_PORTAL_EXTERNAL_OK، استعادة النسخ واستمرار القاعدة بعد إعادة التشغيل. المحاولة السابقة 50586055973 رفضت الرأس غير الحالي بأمان؛ لا تجاوز للحماية.
- واجهة V5: 16 قالبًا قابلًا للاختيار مباشرة، اختيار الحاضرين فعليًا، محاور جاهزة وقرارات غير مفترضة، طلب التوقيع المركزي بالتتابع، منع تكرار الطلب، PDF عربي بعد الاعتماد (لا يدعى مطابقًا لقالب الهوية المحدد)، روابط حضور الطلاب والجدول والإحصاءات والغياب وحضوري البديل والتوقيع والحسابات والبوابات والاستعادة. لم تدخل أسماء/بيانات فعلية أو اعتماد أجهزة فعلية.
- 49 مهمة متابعة في WORK_STATUS؛ لا تعديل للقبول 6/25. المتبقي: تعيين حساب المعلم المركزي بصورة دائمة ومثبتة، ربط الجدول والصف والمادة، مسار حضور الحصة وإبلاغ اليوم الكامل والإفادة والاستئذان، سجل حضوري البديل بالهوية والوقت (خاص)، التوقيع والعودة لكل سجل، قالب الهوية الدقيق، أربع دورات، عدادات فرعية لكل مرحلة، قبول المالك. ChatGPT واجهات وسجلات، Dot محركات وDB/API وخادم مستقل. لا حجز نشر حالي.
