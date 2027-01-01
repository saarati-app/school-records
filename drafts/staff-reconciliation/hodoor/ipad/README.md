# iPad local decoder and shortcut-stage review prototype (synthetic-only)
Baseline V5.92 d085a83b2825257776001066455a0a891f1e84cc.
This folder is isolated from production. No real identities, credentials, network, registry persistence, or server submission.
Run: npm ci --ignore-scripts; mkdir -p fixture; python ../tests/pair-fixture.py fixture make; python numeric-fixture.py; node test.cjs; node shortcut-stage.test.cjs. Desktop WebKit test: python -m playwright install webkit; python browser-test.py.
The shortcut stage generator reuses the canonical Edge report and queue DOM predicates. Its initial invocation only accepts a supported official route. It requires unique visible navigation, exact dates, and an existing queue baseline. It does not constitute a working multi-page Apple Shortcut; Apple requires every JavaScript action to receive the Safari webpage, and navigation/lifetime and download access remain to be proved on the device.
Node tests passed for synthetic files and native numeric dates/clocks. Desktop WebKit CI is pending. Real iPad execution, verified encrypted shared registry, canonical production envelope integration, native Shortcut orchestration, and download pairing remain unverified. Do not deploy or connect real records.

## iPad rehearsal r2 · تسليم لجوجو

- تبقى جميع التغييرات في مجلد iPad. لا تثبيت ولا نشر. لا يوجد ملف اختصار موقّع أو رابط مشاركة. هذا كود اختبار وتنسيق، ولا يعمل بمفرده داخل اختصارات أبل.
- تستخدم period قواعد الفترة الموجودة في approvedPeriod كما هي. تحتاج ready وtermFrom وlatestDay وpendingDay من حالة الاستيراد الموثوقة. تُراجع أقدم حالة معلقة حتى أمس بتوقيت الرياض، وتتوقف الفترة غير الصالحة أو التي تتجاوز الحد بدل إسقاط الأيام القديمة بصمت.
- تنفّذ collect عمليتي التصدير بالتتابع. يجب أن ينفذ محول الجهاز stage كل إجراء قصير على صفحة Safari الرسمية وأن يوفر wait خارج JavaScript للصفحة. يجب أن يثبت downloaded تطابق مفتاح الطلب والفترة والوقت وملف جديد وحيد. لا تكفي تسمية الملف وحدها. هذه المحولات مُحاكاة حاليًا، ولا يُفترض أن Safari يمنح وصولًا تلقائيًا للتنزيلات.
- لا تمرّر بيانات المعلمين أو خريطة الربط إلى صفحة حضوري. يستخدم syntheticDelivery محرك decoder.js الموجود على ملفين وهميين محليين فقط. تقبل الخريطة معرفات TEST فقط. يختبر test.cjs البيانات بواسطة validate وresolvePair الموجودتين في V5. بصمة السجل ومفتاح الطلب اختباريان، ولا يطابقان سجل Windows المحمي. البصمات مبنية على البيانات المرمّزة الموحّدة، وليست بصمات ملفات Windows. لا تخلط سجلات الاختبار بسجلات المدرسة.
- لا يعلن الاختبار الاستلام إلا إذا أعاد المستلم المجرّب معرّف digest نفسه وحالتي التكرار والمراجعة. المستلم محاكاة في الذاكرة. لم تُختبر كتابة قاعدة حية ولا منع التكرار بين جهازين. لا ترسل هذه الرزم لبيئة التشغيل.
- يلزم قبل التفعيل إثبات استمرار صفحة Safari عبر التنقل، وإتاحة الملفين محليًا بالمسار الرسمي، وربط السجل المحمي وإيصال المنظومة في بيئة معزولة. يوقّع الاختصار أو يُشارك عبر أدوات أبل الرسمية فقط. لا تضع البيانات أو الأسرار في ملف الاختصار.
