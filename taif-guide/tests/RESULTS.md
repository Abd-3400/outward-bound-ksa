# نتائج الاختبارات الفعلية

ناتج `npx vitest run --reporter=verbose` كما طُبع في 31 ديسمبر 2026:

```
RUN  v5.1.2

 ✓ tests/planner.test.ts > الميزانية > الإجمالي = الدخول × الأشخاص + التنقل 2ms
 ✓ tests/planner.test.ts > الميزانية > يبلّغ عن التجاوز بالمبلغ الصحيح 0ms
 ✓ tests/planner.test.ts > الميزانية > لا تتجاوز أي خطة الميزانية أو الوقت أو ساعات العمل عبر شروط متنوعة 931ms
 ✓ tests/planner.test.ts > الميزانية > عند ضيق الميزانية يشرح السبب ويقترح تعديلًا يكفي فعلًا 2ms
 ✓ tests/planner.test.ts > الميزانية > عند ضيق الوقت يقترح مدة تكفي فعلًا 18ms
 ✓ tests/planner.test.ts > الإغلاق > يرفض زيارة لا تنتهي قبل الإغلاق 0ms
 ✓ tests/planner.test.ts > الإغلاق > ينتظر الافتتاح القريب فقط 0ms
 ✓ tests/planner.test.ts > الإغلاق > يتعامل مع الإغلاق عند منتصف الليل وما بعده 0ms
 ✓ tests/planner.test.ts > الإغلاق > لا يختار المخطط مكانًا أُبلغ عن إغلاقه 3ms
 ✓ tests/planner.test.ts > الإغلاق > الجدول يعلّم المحطة المغلقة 0ms
 ✓ tests/planner.test.ts > البديل > «المكان مغلق؟» يستبدل كل محطة ببديل صالح ولا يعيد المغلق 4ms
 ✓ tests/planner.test.ts > البديل > كل البدائل المعروضة ضمن القيود 1ms
 ✓ tests/planner.test.ts > البديل > يحذف المحطة بوضوح إذا لم يوجد بديل 2ms
 ✓ tests/planner.test.ts > حراسة مخرجات الذكاء الاصطناعي > يتجاهل المعرّفات المختلقة ويعود للقواعد 1ms
 ✓ tests/planner.test.ts > حراسة مخرجات الذكاء الاصطناعي > لا يقبل خطة تتجاوز الميزانية 0ms
 ✓ tests/planner.test.ts > حراسة مخرجات الذكاء الاصطناعي > يستبدل أي سبب يحوي أرقامًا 2ms
 ✓ tests/planner.test.ts > حراسة مخرجات الذكاء الاصطناعي > ينظف المدخلات غير الصالحة 1ms
 ✓ tests/planner.test.ts > المحادثة بالقواعد > تحذف المحطة الثانية 1ms
 ✓ tests/planner.test.ts > المحادثة بالقواعد > تفهم الأرقام العربية في الميزانية 0ms
 ✓ tests/planner.test.ts > المحادثة بالقواعد > تستبدل وتعلن الإغلاق 1ms
 ✓ tests/planner.test.ts > المحادثة بالقواعد > لا تدّعي تنفيذ ما لا تفهمه 0ms
 ✓ tests/planner.test.ts > المحادثة بالقواعد > «أبغى أرخص» تخفض التكلفة فعلًا 3ms
 ✓ tests/planner.test.ts > المحادثة بالقواعد > لا يكسر أي تعديل القيود 2ms
 ✓ tests/planner.test.ts > الطلب غير المتوفر > ينبّه إلى المقهى في الخطة بالقواعد وبالذكاء الاصطناعي 4ms
 ✓ tests/planner.test.ts > الطلب غير المتوفر > لا ينبّه إلى المتوفر أو المرفوض 0ms
 ✓ tests/planner.test.ts > الطلب غير المتوفر > لا يقبل من النموذج إلا ما كتبه الزائر 0ms
 ✓ tests/planner.test.ts > الطلب غير المتوفر > يبقى التنبيه بعد تعديل الخطة 2ms
 ✓ tests/planner.test.ts > البيانات والقصص > 15 وجهة و3 معالم للكاميرا، وكل قصة لها مصدر 0ms
 ✓ tests/planner.test.ts > البيانات والقصص > كل وجهة قابلة للوصول وحدها في وقت ما 0ms
 ✓ tests/planner.test.ts > البيانات والقصص > التسجيل الصوتي يطابق النص المعروض 0ms
 ✓ tests/planner.test.ts > البيانات والقصص > نسخة النطق بلا أرقام، وكلماتها هي كلمات النص المعروض 2ms
 ✓ tests/planner.test.ts > البيانات والقصص > يجيب من النص، وإلا قائمة فارغة 0ms
 ✓ tests/planner.test.ts > البيانات والقصص > رمز QR لا يقبل إلا صفحات الأماكن 0ms

 Test Files  1 passed (1)
      Tests  33 passed (33)
   Start at  15:22:21
   Duration  1.15s (tests 93%, transform 5%, import 2%)
```
