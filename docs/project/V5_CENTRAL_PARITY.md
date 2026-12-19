# V5 المرجع: نفس العمل، ببيانات مركزية
النسخة المرجعية العاملة: رأس main في GitHub عند d8d753e. تطوير V6 يجري على فرع منفصل ولا يغيّر main. المقارنة عند bb918e9: ملفات التصميم design28 وdesign30، التخزين المحلي storage50، الحفظ والتصدير sync4986، وصانع النماذج builder496 مطابقة لنسخ V5 المقارنة. الفروق المرصودة ضمن المجموعة هي index.html وrecords-bridge27؛ تشمل التاريخ والتوزيع للمدير وحماية سجل مرتبط معتمد، لا استبدال محرك. ينبغي حفظ الطابع والتنسيقات المعتمدة؛ هذا ليس ادعاء تطابق جميع الشاشات.
- في V5: الواجهة الأصلية، التحضير والانتظار والمسـاءلات والتقارير والنماذج، وحفظ محلي/تصدير.
- في V6 على مرفقي (اصطناعي فقط): PostgreSQL، دوران مستقلان، أرشيف التوقيع، تقارير الغياب، النسخ والاسترجاع. اختبار دورة غياب وأرشفة من نفس البرنامج أدواته اصطناعية: 50515917445.
- جسر المعاينة V5 على جلسة V6: حفظ واستعادة يدوية ومراجعة خرائط البيانات، تحكم بالإصدارات لمنع الاستبدال. لا تستخدم بيانات حقيقية، ولا يدل نقل لقطات كاملة على مزامنة السجل الواحد أو مزامنة كل المحركات.
- هذه الحزمة: مقارنة نسخة مركزية عند عودة الاتصال وأثناء عرض الصفحة، وإشعار واضح إذا حفظ جهاز آخر. الإبقاء على المسودة المحلية وإيقاف الكتابة حتى المراجعة، دون تحميل فوقها أو إرسالها تلقائيًا بسبب الاكتشاف. الاختبار يستخدم جلستين مستقلتين وبيانات اصطناعية مع PostgreSQL.
- الباقي: ربط مسارات V5 المعتادة بالسجل المركزي المقابل دون إعادة برمجتها، إثبات التعارض والمزامنة مسارًا بمسار، التحقق الفعلي من iPad وiPhone والاستعادة، ثم قبول المدرسة. لا أوزان جديدة ولا إغلاق لأي بند بالمعاينة وحدها.

- خطوة سجلية إضافية: نافذة القراءة في معاينة V5 تعرض غياب المعلم في تاريخ محدد من سجل V6 المعتمد للحفظ المركزي، دون نسخ الحدث إلى محرر V5 المحلي أو إظهار الإفادة. مدخل التسجيل والاعتماد يحيل إلى المسار المركزي القائم. تثبت جلستان اصطناعيتان القراءة بعد حفظ فعلي عبر واجهة الخدمة فقط؛ لم يُربط محرر V5 الأصلي للكتابة المباشرة بعد.

### Guarded canonical absence entry

- The V5 preview adapter can explicitly create a one-day staff absence through the existing ledger transaction, using the signed-in manager's school. Nothing is saved to the V5 snapshot by this action.
- The server checks the expected account inside the same transaction. Repeating an existing absence for that teacher/day from the preview does not create another entry or recreate its draft. Existing attendance engines and original V5 files stay intact.
- This path is gated by the existing **local acceptance-only** legacy stage. It does not enable V5 on the hosted trial or cover all V5 forms, cases, devices or records.
- Acceptance requires both actual preview pages to enter and read records in opposite directions under distinct sessions, with PostgreSQL, repeat prevention and role/school boundaries. No real data is used.

### Native V5 form handoff (guarded)

The original *New teacher absence* form has a separate central-preview action. It carries the date and optional reason only after explicit confirmation; a central teacher account must be selected rather than inferred from a local name or ID. The original form and local save behavior are unchanged. Unsupported leave types, director opinion, transaction numbers and oversized notes are not silently discarded. Existing central absences and their notes remain unchanged. Central viewing does not echo the note.

The final V5 workflow decorates the native editor into a multi-teacher checklist. In that view the guarded handoff supports one selected teacher and one day, with explicit central identity selection; the original group/range workflow remains available separately and unchanged. The decorated checklist does not present a note field, so this handoff does not invent one.


### دمج الحزمة في واجهة V5 المنشورة
يُدمج مسار الغياب المركزي مع حماية الحساب الحصري والمزامنة من الإصدار 84bf81b دون تغيير محركات V5 الأصلية. تحقق يدوي من اللقطة دون رفع أو استرجاع آلي عند الضغط، وعدم استبدال صفحة الغياب عند فتح نافذة السجل المركزي، وحماية معاملة الغياب من تكرار المعلم واليوم ومن اختلاف الحساب، وحفظ المسودة المحلية والنموذج الأصلي. الاختبار المحلي للمعاينة واختبار المسار المستضاف المقيد يحاكيان الآيفون والآيباد مع قاعدة PostgreSQL اصطناعية. لا قبول أجهزة فعلية أو تغيير للعدادات أو تشغيل بيانات المدرسة.
