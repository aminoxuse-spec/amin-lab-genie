import type { RequestHandler } from 'express';
import { extractToken } from './auth.ts';
import { verifyToken } from '../utils/security.ts';
import { findInstitutionById } from '../models/Institution.ts';
import { logActivity } from '../models/Activity.ts';
import { runWithTenant } from '../tenant.ts';

/**
 * سجل تدقيق شامل: كل طلب يغيّر البيانات (غير GET) وينجح (‏< 400) يُسجَّل
 * مع المستخدم والمؤسسة والمسار. لا يُسجَّل أي جسم طلب حتى لا تُخزَّن كلمات المرور.
 */
/**
 * مسارات تكتب المتحكمات لها سجلاً عربياً واضحاً بنفسها؛ نتجاوزها هنا
 * حتى لا يظهر الحدث مرتين (سطر عربي + سطر HTTP).
 */
const EXPLICITLY_LOGGED = [
  /^\/api\/admin\/institutions(?:\/|$)/,
  /^\/api\/auth\/logout-all$/,
  /^\/api\/auth\/users\/\d+\/revoke$/,
  /^\/api\/settings\/license$/,
  /^\/api\/settings\/institution$/,
  /^\/api\/settings\/activity$/,
  /^\/api\/settings\/reset-demo$/,
  /^\/api\/settings\/wipe$/,
  /^\/api\/settings\/backups$/,
  /^\/api\/settings\/licenses(?:\/|$)/,
  /^\/api\/schedule\/clear$/,
];

export const auditMutations: RequestHandler = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const path = req.originalUrl.split('?')[0];
  if (EXPLICITLY_LOGGED.some((pattern) => pattern.test(path))) {
    next();
    return;
  }

  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    if (!req.originalUrl.startsWith('/api/')) return;
    const payload = verifyToken(extractToken(req));
    if (!payload) return;
    void (async () => {
      const tenant = await findInstitutionById(payload.tenant);
      if (!tenant) return;
      await runWithTenant(tenant, () =>
        logActivity(
          { id: payload.sub, username: payload.username },
          `${req.method} ${req.originalUrl.split('?')[0]}`,
          `HTTP ${res.statusCode}`,
        ),
      );
    })().catch(() => {});
  });

  next();
};
