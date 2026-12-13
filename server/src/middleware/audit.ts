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
export const auditMutations: RequestHandler = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    if (!req.originalUrl.startsWith('/api/')) return;
    const payload = verifyToken(extractToken(req));
    if (!payload) return;
    const tenant = findInstitutionById(payload.tenant);
    if (!tenant) return;
    runWithTenant(tenant, () => {
      logActivity(
        { id: payload.sub, username: payload.username },
        `${req.method} ${req.originalUrl.split('?')[0]}`,
        `HTTP ${res.statusCode}`,
      );
    });
  });

  next();
};
