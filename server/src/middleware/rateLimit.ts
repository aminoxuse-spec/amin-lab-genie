import type { RequestHandler } from 'express';

type Bucket = { count: number; resetAt: number };

const WINDOW_MS = 10 * 60 * 1000;
/** محاولات فاشلة لكل (عنوان الشبكة + اسم المستخدم). */
const MAX_ATTEMPTS = 8;
/** سقف عام لكل عنوان شبكة مهما تعدّدت أسماء المستخدمين (ضد تخمين أسماء متعددة). */
const MAX_ATTEMPTS_PER_IP = 40;
const MAX_KEYS = 5000;

const buckets = new Map<string, Bucket>();
const ipBuckets = new Map<string, Bucket>();

function prune(map: Map<string, Bucket>, now: number): void {
  if (map.size < MAX_KEYS) return;
  for (const [key, bucket] of map) {
    if (bucket.resetAt <= now) map.delete(key);
  }
}

function bump(map: Map<string, Bucket>, key: string, now: number): void {
  const current = map.get(key);
  if (!current || current.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    current.count += 1;
  }
  prune(map, now);
}

function exceeded(bucket: Bucket | undefined, now: number, max: number): Bucket | null {
  return bucket && bucket.resetAt > now && bucket.count >= max ? bucket : null;
}

/**
 * حدّ محاولات الدخول الفاشلة لكل (عنوان الشبكة + اسم المستخدم) مع سقف عام
 * لكل عنوان شبكة. يحمي من تخمين كلمات المرور بالقوة الغاشمة ويعيد 429 مع
 * Retry-After. خلف Tailscale Funnel يُقرأ عنوان العميل من X-Forwarded-For
 * لأن الاتصال يصل من 127.0.0.1 (انظر trust proxy في app.ts).
 */
export function loginRateLimit(): RequestHandler {
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const body = req.body as { username?: unknown } | undefined;
    const username = String(body?.username ?? '')
      .toLowerCase()
      .slice(0, 40);
    const key = `${ip}|${username}`;

    const limited =
      exceeded(buckets.get(key), now, MAX_ATTEMPTS) ?? exceeded(ipBuckets.get(ip), now, MAX_ATTEMPTS_PER_IP);
    if (limited) {
      const retryAfter = Math.max(1, Math.ceil((limited.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: `محاولات دخول كثيرة. أعد المحاولة بعد ${Math.ceil(retryAfter / 60)} دقيقة.`,
      });
      return;
    }

    res.on('finish', () => {
      if (res.statusCode === 200) {
        buckets.delete(key);
        return;
      }
      const at = Date.now();
      bump(buckets, key, at);
      bump(ipBuckets, ip, at);
    });

    next();
  };
}
