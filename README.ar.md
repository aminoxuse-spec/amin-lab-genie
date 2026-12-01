# Amin-Lab -Pro🔬 🧪

**English:** [README.md](README.md)

نظام متكامل لإدارة مختبر العلوم في المدرسة: الجرد، الإعارة المتعددة الأصناف، استعمال الزمن، فحص الجودة (QC)، والتقارير اليومية والأسبوعية مع طباعة احترافية.

> **الحالة:** v1.5.4 — يعمل محلياً على Node.js 22+ (تم اختباره على Node 26) بقاعدة بيانات SQLite مدمجة (`node:sqlite`) بدون أي تبعيات أصلية.

---

## ✨ المميزات

| القسم | الوصف |
|------|--------|
| **الجرد** | أجهزة / زجاجيات / مواد كيميائية، الكمية المتاحة، الحد الأدنى، تاريخ الصلاحية، بحث وتصفية، و**سلة محذوفات** لاسترجاع أي صنف محذوف أو حذفه نهائياً |
| **الإعارة** | عملية واحدة تجمع العتاد + المواد الكيميائية (الكمية، الحالة: صالح/مستهلك، ملاحظات)، اسم الأستاذ والمستوى والقسم، خصم تلقائي، إرجاع كلي/جزئي، تسجيل التالف والمفقود، و**وصل إعارة قابل للطباعة** |
| **استعمال الزمن** | جدول أسبوعي تفاعلي (08:00–18:00) مع **كشف تعارض القاعة** تلقائياً |
| **فحص الجودة** | تسجيل نتائج الفحص (سليم/منخفض/تالف/منتهي) ومزامنة الكميات مع الجرد |
| **التقارير والإحصائيات** | يومي، أسبوعي، الأساتذة، العتاد، المواد الكيميائية، والتأخر — مع مؤشرات تلقائية، اختيار الفترة، تصدير **Excel/CSV**، وطباعة **PDF** |
| **الحسابات** | مدير المختبر (كل الصلاحيات) وأستاذ (يرى بياناته فقط) |
| **PWA** | قابل للتثبيت على الحاسوب/الهاتف مع Service Worker |

---

## 🧭 الأقسام وشريط الأدوات

الشريط الجانبي يضم: **الرئيسية · التجارب · استعمال الزمن الأساتذة · الإعارة · المواد الكيميائية · الزجاجيات · العتاد · التقارير والإحصائيات · الإعدادات**.

كل قسم يحتوي شريط أدوات موحّداً:

| الزر | الوظيفة |
|---|---|
| ⬆️ استيراد | استيراد بيانات من ملف CSV مع تقرير بالنتائج لكل سطر |
| 🖨️ طباعة | طباعة الصفحة الحالية أو حفظها PDF |
| ➕ إضافة | إضافة سجل جديد (صنف، إعارة، حصة، فحص، مستخدم…) |
| ✏️ تعديل | تعديل السجل المحدد في الجدول (أو الحصة بالنقر عليها) |

صيغ الاستيراد: الجرد `code,name,category,quantity,unit,min_quantity,location,expiry_date` · الفحوصات `code,status,quantity_found,check_date,notes` · استعمال الزمن `day,start,end,class,subject,room` · الإعارة `date,start,end,class,subject,code,quantity,condition,notes` · المستخدمون `username,full_name,password,role`.

## 🚀 البدء السريع

```bash
# 1) المتطلبات: Node.js 22.18+ (يتضمن node:sqlite)
node -v

# 2) تثبيت التبعيات (الوحيدة: express)
npm install

# 3) البناء (إلزامي: npm start يشغّل server/dist)
npm run build

# 4) التشغيل
npm start
# → http://localhost:3000

# للتطوير (بدون بناء):
# npm run dev
```

**الحسابات الأولى** (تُنشأ عند أول تشغيل على قاعدة فارغة):

| المستخدم | الصلاحية | كلمة المرور |
|----------|----------|-------------|
| `admin` | مدير المختبر | من `ADMIN_PASSWORD` أو مولّدة قوية |
| `teacher` | أستاذ | من `TEACHER_PASSWORD` أو مولّدة قوية |

إذا لم تضبط كلمتي المرور، يولّد الخادم كلمتين قويتين ويكتبهما في
`data/first-run-credentials.txt` بصلاحيات `600` (لا تُطبع في السجل).
لتغيير كلمة مرور لاحقاً دون كتابتها في الطرفية: `npm run set-password -- admin`
(النتيجة في `data/credentials.txt`).

> ⚠️ لا توجد كلمات مرور افتراضية معروفة. راجع `docs/SECURITY.md` و`docs/DEPLOYMENT.md` قبل النشر على الإنترنت.

**حماية الأسرار قبل الإيداع (`pre-commit`) — تلقائية بعد `npm install`:**

`npm install` يشغّل `prepare` → `scripts/setup-hooks.mjs` فيضبط `core.hooksPath`
تلقائياً. للتفعيل أو التحقق يدوياً:

```bash
# التفعيل: يجعل Git يستخدم hooks المستودع بدل .git/hooks
git config core.hooksPath .githooks

# التحقق من التفعيل
git config --get core.hooksPath   # يجب أن يطبع: .githooks
```

يرفض الـ hook الإيداع إذا ضمّ: `keys/`، `.env` وأي `.env.local|production|staging|…`،
`.npmrc`، `.git-credentials`، `keystore.properties`، `credentials.txt`، أو ملفات
`*.pfx`/`*.p12`/`*.jks`/`*.p8`/`*.key`/`*.pem`/`*.kdbx`/`*.ovpn`، أو `id_rsa`.
المفاتيح **العامة** (`*-public.key`) وملفات القوالب (`.env.example`) مسموحة.

> `core.hooksPath` إعداد محلي لا يُدفع مع الفرع، ولهذا يفعّله `npm install` في كل نسخة
> (ولن يُفشل التثبيت إن لم يوجد Git). الاختبار السريع: `git add installer/.env.production`
> ثم `git commit` — يجب أن ينتهي بالرمز 1 ورسالة «رُفض الإيداع»، وبعدها
> `git restore --staged installer/.env.production`.

---

## 📁 هيكل المشروع

```
amin-lab-genie/
├─ server/src/
│  ├─ index.ts              نقطة الدخول (seed + listen + نسخ احتياطي يومي)
│  ├─ app.ts                بناء تطبيق Express وربط المسارات
│  ├─ db.ts                 اتصال SQLite + المخطط + أدوات الاستعلام
│  ├─ config.ts             الإعدادات (PORT, DB_PATH, APP_SECRET…)
│  ├─ seed.ts               البيانات الأولية
│  ├─ models/               User, Inventory, BorrowingSession, BorrowingItem,
│  │                        Schedule, LabRoom, QCCheck, associations
│  ├─ controllers/          auth, inventory, borrowing, schedule, qc, report
│  ├─ routes/               auth, inventory, borrowing, schedule, qc, reports
│  ├─ middleware/           auth.ts (JWT/HMAC)، validation.ts
│  └─ utils/                security.ts، logger.ts، backup.ts
├─ client/src/              واجهة PWA (HTML/CSS/JS بدون إطار عمل)
│  ├─ index.html            تسجيل الدخول
│  ├─ dashboard.html        لوحة التحكم
│  ├─ inventory/ borrowing/ schedule/ qc/ reports/
│  ├─ assets/icons/         أيقونات 192/512 + favicon
│  ├─ manifest.json  sw.js  PWA
│  └─ style.css  app.js     التصميم والمنطق المشترك
├─ installer/               Inno Setup + سكربتات Windows
├─ packaging/winget/        ملفات تعريف winget وخطوات الإرسال
├─ docs/                    API، النشر، الأمن، سجل التغييرات
├─ tests/                   unit/ + integration/ (node:test)
├─ scripts/                 make-icons.mjs، create-package.mjs
└─ release/                 الحزم الجاهزة للتحميل (ZIP)
```

---

## 🧰 الأوامر

| الأمر | الوظيفة |
|------|---------|
| `npm start` | تشغيل الخادم مباشرة من TypeScript (Node 22.18+ مع type stripping) |
| `npm run dev` | تشغيل مع إعادة التحميل التلقائي |
| `npm run build` | تحويل TypeScript إلى `server/dist` |
| `npm run serve:dist` | تشغيل نسخة JavaScript المبنية |
| `npm run typecheck` | فحص الأنواع دون توليد ملفات |
| `npm test` | 53 اختباراً (وحدة + تكامل) — تُشغَّل تلقائياً قبل بناء المثبت |
| `npm run icons` | إعادة توليد أيقونات PWA |
| `npm run package` | إنشاء ملف ZIP للتوزيع في `release/` |
| `npm run backup` | نسخة احتياطية لقاعدة البيانات |

---

## 🔳 رموز QR والملصقات

- **لكل وسيلة رمز QR**: زر «🔳 QR» في سطر الجرد يعرض البطاقة، مع تنزيل الرمز صورة PNG أو طباعة ملصق.
- **ملصقات A4**: صفحة [labels.html](client/src/labels.html) تطبع **10 أو 21 أو 40 ملصقاً في الصفحة**
  على ورق A4 (QR + الرمز + الاسم + اسم المؤسسة)، مع فلترة بالفئة والبحث.
- **مسح QR**: زر «🔳 مسح QR» في الشريط العلوي يعمل بالكاميرا أو قارئ USB أو صورة أو كتابة رقم الجرد،
  ويفتح بطاقة الوسيلة للتعديل أو تسجيل حركة. عند تشابه الرمز يعرض الماسح كل المطابقات لتختار.
- **الترخيص**: عبارة «نسخة تجريبية» الحمراء على الملصقات تختفي بعد التفعيل من **الإعدادات ← الترخيص**.

النظام يعمل **تجربةً مجانية 30 يوماً** تبدأ من أول تشغيل. بعد انتهائها تُقفل واجهات العمل
(الجرد، الإعارة، الزمن، الفحوصات، التجارب، التقارير) بشاشة قفل، وتبقى صفحة الإعدادات مفتوحة
حتى يُدخل المدير مفتاحاً صالحاً؛ البيانات لا تُمسّ.

```bash
npm run license   # يطبع مفتاحاً دائماً مشتقاً من APP_SECRET
```

> **إلزامي:** اضبط `APP_SECRET` قبل التوزيع (يُشتق منه المفتاح الدائم ويُوقّع به الدخول).
> بدون ضبطه لا تُقبل المفاتيح المشتقة إطلاقاً، وتبقى المفاتيح المولّدة من «الإعدادات ← الترخيص» صالحة.
> راجع [.env.example](.env.example).

## 🏫 الشعار والإمضاءات

من **الإعدادات ← عام**:

- **اسم المؤسسة** بالعربية وبالفرنسية.
- **شعار المؤسسة**: أي صورة (PNG/JPG/SVG) — تُصغَّر تلقائياً إلى 512 بكسل كحد أقصى قبل الحفظ.
- **إظهار الشعار في الطباعة**: أزل العلامة لإخفائه من الوثائق المطبوعة فقط.
- **الإمضاءات الثلاث**: الملحق الرئيسي بالمخبر، مستشار(ة) التربية، مدير(ة) المؤسسة
  (الاسم بالعربية وبالفرنسية لكل منهم) + ختم دائري باسم المؤسسة.

يظهر الشعار في صفحة الدخول والقائمة والصفحة الرئيسية وفي **رأس كل وثيقة مطبوعة**،
وتظهر الإمضاءات الثلاث في أسفلها (وصل الإعارة، التقارير، الجرد، الإعارة، استعمال الزمن، التجارب).

## 🖼️ الشعار

ضع شعار المدرسة/المختبر في المسار التالي وسيظهر تلقائياً في صفحة الدخول والشريط الجانبي:

```
client/src/assets/icons/logo.png
```

- يُستحسن مربّع (1024×1024 أو 512×512) بخلفية شفّافة أو داكنة.
- إن لم يوجد الملف يبقى الشعار النصّي الاحتياطي «AL» بدون أي خطأ.
- لتحديث أيقونات PWA بنفس الشعار: استبدل `icon-192.png` و`icon-512.png` بنسختين من الشعار بالحجمين المذكورين ثم `npm run package`.

## ⚙️ متغيّرات البيئة

| المتغيّر | الافتراضي | الوصف |
|---------|-----------|--------|
| `PORT` | `3000` | منفذ الخادم |
| `HOST` | `0.0.0.0` | عنوان الاستماع |
| `DB_PATH` | `data/amin-lab-genie.sqlite` | ملف قاعدة البيانات |
| `DATA_DIR` | `data` | مجلد البيانات والنسخ الاحتياطية |
| `CLIENT_DIR` | `client/src` | مجلد الواجهة |
| `APP_SECRET` | (قيمة تطوير) | مفتاح توقيع الجلسات واشتقاق الترخيص — **إلزامي في الإنتاج** |
| `SESSION_TTL` | `28800` | مدة الجلسة بالثواني (8 ساعات) |
| `BACKUP_RETENTION` | `14` | عدد النسخ الاحتياطية المحفوظة |
| `TRIAL_DAYS` | `30` | مدة الفترة التجريبية بالأيام |
| `ADMIN_PASSWORD` | (مولّدة) | كلمة مرور المدير عند أول تشغيل فقط |
| `TEACHER_PASSWORD` | (مولّدة) | كلمة مرور الأستاذ عند أول تشغيل فقط |

انسخ [.env.example](.env.example) إلى `.env` واضبط قيمه قبل التوزيع.

---

## 📦 التوزيع والتثبيت على Windows

1. **حزمة ZIP:** `npm run package` → `release/Amin-Lab-Genie-v1.5.4.zip` (+ ملف `.sha256`).
2. **فك الضغط** ثم `npm install && npm start` (أو `installer\check-environment.cmd` للتحقق).
3. **بناء مثبت Windows:** `installer\build-setup.cmd` (يتطلب [Inno Setup 6](https://jrsoftware.org/isdl.php) وNode.js 22+) → `installer\output\Amin-Lab-Genie-Setup-1.5.4.exe`.
4. بديل على Windows: `.\create-complete-package.ps1 -IncludeTests`.
5. **winget:** ملفات التعريف في [packaging/winget](packaging/winget). التثبيت من نسخة مستودع:
   `winget install --manifest packaging\winget\AminLab.AminLabGenie.singleton.yaml`
   (مُتحقَّق منه محلياً بـ `winget validate`)، وخطوات الإرسال إلى `microsoft/winget-pkgs`
   في [packaging/winget/README.md](packaging/winget/README.md).

**رقم الإصدار والتوقيع:** `build-setup.cmd` يقرأ الإصدار من `package.json` ويمرّره إلى ISCC
بـ `/DMyAppVersion=…` (لا تكرار له في `.iss`، وبناؤهما مباشرة بدون `/D` يفشل برسالة صريحة).
لتوقيع المثبتين ضع الشهادة في `keys\code-signing.pfx` واضبط `AMIN_SIGN_PASSWORD`
(أو `AMIN_SIGN_PASSWORD_FILE` بملف أول سطره كلمة المرور)، ويمكن تغيير المسار بـ `AMIN_SIGN_PFX`
وأداة التوقيع بـ `AMIN_SIGNTOOL`. السكربت يوقّع مثبتَي الإصدار الحالي فقط ثم يتحقق منهما
بـ `signtool verify /pa`. بدون شهادة يتخطّى التوقيع برسالة، ومع `AMIN_REQUIRE_SIGN=1`
يفشل البناء بدل التخطي (ومسار خاطئ في `AMIN_SIGN_PFX` يفشل دائماً).

> سكربتات `.cmd` و`.iss` و`.ps1` خاصة بـ Windows ولا يمكن تشغيلها على Linux؛ الحزم تُنشأ على أي نظام عبر `npm run package`.

---

## 🧪 التحقق

```bash
npm run typecheck   # ✅ 0 أخطاء
npm test            # ✅ 53/53
npm run build       # ✅ server/dist
```

تغطي الاختبارات: تجزئة كلمات المرور والرموز، التحقق من صحة الطلبات، المصادقة، الجرد، الإعارة الكاملة والجزئية (بما فيها رفض الكميات الزائدة)، مزامنة المخزون، QC، تعارض استعمال الزمن، والتقارير وCSV.

---

## 📚 الوثائق

- [docs/API.md](docs/API.md) — واجهات REST كاملة
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — النشر والتثبيت والتحديث
- [docs/SECURITY.md](docs/SECURITY.md) — الأمن والصلاحيات والنسخ الاحتياطي
- [docs/CHANGELOG.md](docs/CHANGELOG.md) — سجل الإصدارات
- [LICENSE.txt](LICENSE.txt) — اتفاقية الترخيص

---

## ⚠️ ملاحظات صريحة

- النظام مصمّم لشبكة محلية/حاسوب واحد؛ لا يوجد نظام أدوار متعدد المدارس ولا مزامنة سحابية.
- HTTPS غير مضمّن: ضع الخادم خلف وكيل عكسي (Nginx/IIS) عند النشر على الشبكة.
- الأيقونات موليدة برمجياً (دورق مخبري بسيط)؛ يمكن استبدالها من `client/src/assets/icons/`.
