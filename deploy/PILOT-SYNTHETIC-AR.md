# إعداد بيانات التجربة الموسعة فقط

لا تستخدم قاعدة V5 أو بيانات المدرسة. أنشئ قاعدة PostgreSQL جديدة باسم hani_acceptance. استخدم TLS موثوقاً للقاعدة المدارة عبر HANI_MANAGED_DATABASE=1؛ متغير HANI_DATABASE_URL دون معاملات استعلام، ولا تعطل التحقق من الشهادة.

قبل التشغيل لمرة واحدة، اضبط HANI_ACCEPTANCE_CONFIRM=INITIALIZE_EMPTY_ACCEPTANCE_ONLY و HANI_ACCEPTANCE_EXPANDED=1 وكلمات مرور مستقلة (12–128 حرفاً) في أسرار المضيف: HANI_ACCEPTANCE_MANAGER_PASSWORD و HANI_ACCEPTANCE_TEACHER_PASSWORD و HANI_ACCEPTANCE_PARENT_PASSWORD و HANI_ACCEPTANCE_SUPERVISOR_PASSWORD و HANI_ACCEPTANCE_STUDENT_PASSWORD و HANI_ACCEPTANCE_TEACHER_2_PASSWORD و HANI_ACCEPTANCE_TEACHER_3_PASSWORD و HANI_ACCEPTANCE_TEACHER_4_PASSWORD. لا تحفظ القيم في GitHub أو في هذا الملف.

نفذ npm run acceptance:init مرة واحدة فقط. يرفض البرنامج أي قاعدة غير فارغة أو اسم قاعدة مختلف. لا تعاود التهيئة عند استيقاظ الخادم. بعد التهيئة احذف أسرار كلمات المرور الخاصة بالتهيئة من بيئة تشغيل الخادم.

تضم التجربة 4 معلمين و13 طالباً وهمياً موزعين على الصفوف 1 و2 و5 و6، وجدولاً أسبوعياً مصطنعاً من 4 حصص، وحساب ولي أمر مرتبط بأبناء تجريبيين. لا يمثل الجدول واقع المدرسة. الحسابات الأساسية acceptance-manager و acceptance-teacher و acceptance-parent و acceptance-supervisor و acceptance-student، والمعلمون الإضافيون acceptance-teacher-2/3/4. الطلاب الإضافيون سجلات حضور دون كلمات مرور.

لا يعد هذا الملف نشراً فعلياً. يجب تجهيز مضيف HTTPS ملائم وتهيئة قاعدة مستقلة والتحقق من جاهزية الخدمة قبل مشاركة الرابط. لا تستخدم وضع المعاينة المحلية خارج الجهاز ولا تضع أسراراً في الواجهة.
