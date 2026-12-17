# تشغيل بوابة القبول المستقلة
هذه حزمة تشغيل لبيئة اصطناعية وليست نشر الإنتاج. تحتاج خادماً مستقلاً يدعم Docker Compose v2 واسم نطاق يشير إليه وفتح TCP 80 و443. لا تحتاج Render أو Codespaces. لا تنشئ اشتراكاً مدفوعاً دون موافقة المدير، ولا تستخدم بيانات المدرسة.
من نسخة الفرع hani-v5-6-development شغّل bash deploy/setup.sh <نطاق القبول>. يولد أسراراً محلية ويهيئ PostgreSQL فارغة وحسابات القبول الخمسة، ويشغل Caddy للحصول على HTTPS تلقائياً. يحفظ قاعدة البيانات والشهادات في وحدات تخزين مستقلة. الخادم المركزي لا ينشر منفذه مباشرة، ويتحقق Caddy من شهادة الاتصال الداخلي. لا يقرأ ملفات V5 الحقيقية.
أسماء الحسابات acceptance-manager وacceptance-teacher وacceptance-parent وacceptance-supervisor وacceptance-student؛ الأسرار في deploy/private/accounts.env ولا ترسل إلى GitHub.
للتحديث من نسخة جديدة: cd deploy ثم docker compose up -d --build. لا تستخدم down -v ولا تعيد setup على قاعدة موجودة.
فحص خارجي: HANI_EXTERNAL_CONFIRM=READ_ONLY_ACCEPTANCE HANI_EXTERNAL_ORIGIN=https://<النطاق> node server-development/external-acceptance.cjs من جذر المستودع.
النسخ: bash deploy/backup.sh. تحفظ نسخة محلية بصيغة pg_dump مع بصمة؛ يجب تشفيرها ونقلها إلى تخزين مستقل وتفعيل الجدولة واختبار الاستعادة قبل الإنتاج. الشهادة الداخلية تحتاج تجديداً قبل سنة. لم يحدد مزود استضافة فعلي، ولا تزال عملية نشر الخادم وقبول الأجهزة وترحيل V5 الحقيقي غير مكتملة.

## النسخ المجدول المستقل
بعد تجهيز نقطة تخزين مستقلة مركبة ومفتاح تشفير خارج المستودع، يمكن جدولة `bash deploy/backup-offsite.sh` يومياً عبر cron مع HANI_BACKUP_KEY_FILE وHANI_BACKUP_DEST. لا تنشئ هذه الحزمة التخزين أو الجدولة فعلياً؛ يرفض السكربت غياب نقطة التركيب. يجب اختبار الاستعادة الفعلية ومراجعة السجلات قبل القبول.
