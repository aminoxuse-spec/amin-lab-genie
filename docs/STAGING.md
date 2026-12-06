# بيئة التطوير وStaging — المرحلة 1

هذه الوثيقة تنفّذ المرحلة 1 من المواصفات المعتمدة: **نسخة تطوير مستقلة** لا تلمس
بيانات المكتب، جاهزة لاستقبال المراحل 2–8.

## 1) الضمانات

| الضمان | كيف يتحقق |
|---|---|
| لا اتصال ببيانات المكتب | `scripts/dev.mjs` يفرض `DATA_DIR=data/dev` و`DB_PATH=data/dev/amin-lab-dev.sqlite`، ويحذف أي `DATA_DIR`/`DB_PATH` موروثة قبل التشغيل |
| سر جلسات مستقل | يحذف `APP_SECRET` و`SESSION_SECRET` من البيئة، فيولّد الخادم سراً جديداً في `data/dev/.session-secret` |
| لا وصول من الشبكة | يستمع على `127.0.0.1:3100` فقط، لا `0.0.0.0` |
| لا نشر عام للواجهة | `PUBLIC_URL` يُحذف، فلا يظهر رابط Funnel أو نطاق في نسخة التطوير |
| لا بيانات حقيقية | التعبئة الأولية (`seed`) تُنشئ حسابات وقاعات وجرداً تجريبياً فقط |
| حذف آمن | `npm run dev:reset` يرفض أي مسار غير `data/dev` ويتطلب التأكيد الصريح |

> **قاعدة:** لا تُشغّل `npm run dev:raw` على حاسوب المكتب إلا إذا كنت تقصد قاعدة
> `data/` الحقيقية. الأمر الافتراضي `npm run dev` معزول دائماً.

## 2) التشغيل

```bash
npm ci
npm run dev:setup     # ينشئ data/dev ويطبع العنوان والحسابات
npm run dev           # http://127.0.0.1:3100
```

الحسابات الأولى (تُطبَّق مرة واحدة على قاعدة فارغة):

| الحساب | كلمة المرور | الدور |
|---|---|---|
| `admin` | `dev-admin` | مدير (سيصبح `lab_manager` في المرحلة 3) |
| `teacher` | `dev-teacher` | أستاذ |

لتغييرها: `DEV_ADMIN_PASSWORD` و`DEV_TEACHER_PASSWORD` قبل أول تشغيل.
لإعادة البناء من الصفر: `npm run dev:reset` ثم `npm run dev`.

## 3) قاعدة البيانات

- **الآن:** SQLite في `data/dev` (نفس محرك الإنتاج الحالي، بلا خطر على المكتب).
- **هدف المرحلة 4:** PostgreSQL. الخدمة المحلية جاهزة:

```bash
npm run db:dev:up     # postgres:16 على 127.0.0.1:5433
npm run db:dev:down
```

سلسلة الاتصال: `postgresql://aminlab:aminlab_dev_only@127.0.0.1:5433/aminlab_dev`
(كلمة المرور للتطوير المحلي فقط؛ لا تُستخدم في staging أو الإنتاج).

## 4) Staging على Render

`render.yaml` يعرّف خدمة `amin-lab-staging`:

- Render ← **New** ← **Blueprint** ← اختر المستودع ← Apply.
- الخطة `starter` (‎$7/شهر) والمنطقة `frankfurt`، وقرص 5 GB على `/var/data`.
- `APP_SECRET` يُولَّد تلقائياً، و`ADMIN_PASSWORD`/`TEACHER_PASSWORD` تُدخل من اللوحة
  (تُطلب مرة واحدة عند الإنشاء). لا تُكتب في Git.
- **Auto-Deploy** مفعّل على `main`: كل دفع إلى `main` يُحدّث staging.
- الرابط: `https://amin-lab-staging.onrender.com` — تحقق من `/api/health`.

قبل أول نشر: `npm run typecheck && npm test && npm run build`، وسير عمل `CI` يشغّلها
تلقائياً على كل دفعة وطلب سحب.

> Staging بيئة **عامة على الإنترنت** بعد النشر. لا تُدخل فيها بيانات مكتب حقيقية؛
> استعمل بيانات تجريبية فقط حتى تكتمل المراحل 2–3 (العزل والصلاحيات).

## 5) ما ليس في هذه المرحلة

- لا `tenant_id` ولا جداول مؤسسات (المرحلة 2).
- لا أدوار `super_admin`/`administration` (المرحلة 3).
- لا ترحيل SQLite→Postgres (المرحلة 4) — الخادم ما زال على SQLite.
- لا مزامنة فورية ولا Offline (المرحلتان 5 و7).

## 6) التحقق

```bash
curl -s http://127.0.0.1:3100/api/health
# {"ok":true,...}

ls data/dev
# amin-lab-dev.sqlite  backups/  .session-secret
```

- سجّل الدخول بـ`admin/dev-admin` وأنشئ طلباً تجريبياً.
- تأكد أن `data/amin-lab-genie.sqlite` (قاعدة المكتب) لم يتغيّر تاريخ تعديله.
