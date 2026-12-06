import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

// تحميل .env إن وُجد (Node 22.18+) قبل قراءة أي متغير.
try {
  process.loadEnvFile();
} catch {
  /* لا يوجد .env — نعتمد على متغيرات البيئة مباشرة */
}

/** اسم التطبيق النهائي */
export const APP_NAME = 'Amin-Lab -Pro🔬';
export const APP_VERSION = '1.5.5';

export const PORT = Number(process.env.PORT ?? 3000);
export const HOST = process.env.HOST ?? '0.0.0.0';

/**
 * رابط عام لتطبيق الأساتذة (Tailscale Funnel أو نطاق) يظهر في الإعدادات مع QR.
 * يُكتب الأصل فقط بلا مسار: https://desktop-xxxx.tailnet.ts.net
 */
export const PUBLIC_URL = (process.env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '');

export const DATA_DIR = resolve(process.env.DATA_DIR ?? 'data');
export const DB_PATH = resolve(process.env.DB_PATH ?? `${DATA_DIR}/amin-lab-genie.sqlite`);
export const BACKUP_DIR = resolve(process.env.BACKUP_DIR ?? `${DATA_DIR}/backups`);
export const CLIENT_DIR = resolve(process.env.CLIENT_DIR ?? 'client/src');

/**
 * طبقة تحديث الواجهة: مجلد داخل بيانات التطبيق (قابل للكتابة بدون صلاحيات مدير).
 * إن وُجدت ملفات فيه فإنها تُقدَّم قبل النسخة المثبّتة، ما يسمح بتحديث الواجهة دون إعادة تثبيت.
 */
export const CLIENT_OVERLAY_DIR = resolve(process.env.CLIENT_OVERLAY_DIR ?? `${DATA_DIR}/client`);

/** مدة صلاحية جلسة الدخول (ثوانٍ) */
export const SESSION_TTL_SECONDS = Number(process.env.SESSION_TTL ?? 8 * 60 * 60);

export const DEFAULT_SECRET = 'amin-lab-genie-dev-secret-change-me';

/**
 * سر توقيع الجلسات (SESSION). يُؤخذ من SESSION_SECRET أو APP_SECRET (للتوافق)،
 * وإن لم يُضبط يُولَّد تلقائياً لكل تثبيت ويُحفظ في data/.session-secret —
 * فلا يُستخدم أبداً السر الافتراضي (الضعيف) في الإنتاج، ولا يُضمَّن سر مشترك
 * في المثبت (مما كان يُعرّض نظام الترخيص للخطر).
 */
function resolveSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET ?? process.env.APP_SECRET ?? '').trim();
  if (fromEnv) return fromEnv;
  const file = resolve(DATA_DIR, '.session-secret');
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    /* لا يوجد ملف — سنولّده */
  }
  mkdirSync(DATA_DIR, { recursive: true });
  const generated = randomBytes(32).toString('base64url');
  try {
    writeFileSync(file, generated, { mode: 0o600 });
  } catch {
    /* نستمر بالذاكرة إن فشل الحفظ */
  }
  return generated;
}

export const SECRET = resolveSessionSecret();

/**
 * سر الترخيص (vendor-only): يُستخدم لاشتقاق مفاتيح الترخيص (installKeyFor/licenseKey)
 * وللتحقق من التوقيع (Ed25519). في النسخ المُباعة (shipped) لا يُضبط، لذا
 * المفاتيح المشتقة (HMAC) مُعطَّلة there — التراخيص الموقّعة Ed25519 فقط.
 * احتفظ بـ APP_SECRET (أو LICENSE_PRIVATE_KEY) على حاسوب البائع فقط.
 */
export const LICENSE_SECRET = (process.env.APP_SECRET ?? '').trim() || DEFAULT_SECRET;

export const BACKUP_RETENTION = Number(process.env.BACKUP_RETENTION ?? 14);

/** ساعة النسخ الاحتياطي التلقائي (0-23)، الافتراضي 02:00. */
export const BACKUP_HOUR = Math.min(23, Math.max(0, Number(process.env.BACKUP_HOUR ?? 2)));

/**
 * السماح باستيراد تراخيص без توقيع Ed25519 (للتطوير/التوافق). الافتراضي false (production-safe):
 * رفض unsigned إلا إذا LICENSE_ALLOW_UNSIGNED=true.
 */
export const LICENSE_ALLOW_UNSIGNED = process.env.LICENSE_ALLOW_UNSIGNED === 'true';

/** مدة الفترة التجريبية بالأيام (تبدأ عند أول تشغيل). */
export const TRIAL_DAYS = Number(process.env.TRIAL_DAYS ?? 30);
