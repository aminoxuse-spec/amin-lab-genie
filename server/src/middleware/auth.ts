import type { Request, RequestHandler } from 'express';
import { verifyToken, type TokenPayload, type UserRole, isAdminRole, hasPermission, type Permission } from '../utils/security.ts';
import { findById, tokenVersion, type User } from '../models/User.ts';
import { findInstitutionById } from '../models/Institution.ts';
import { runWithTenant, type Tenant } from '../tenant.ts';

export type AuthedRequest = Request & {
  auth?: TokenPayload;
  currentUser?: User;
  currentTenant?: Tenant;
};

export function extractToken(req: Request): string {
  const header = req.header('authorization') ?? '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return (req.header('x-session-token') ?? '').trim();
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const payload = verifyToken(extractToken(req));
  if (!payload) {
    res.status(401).json({ error: 'الجلسة غير صالحة أو منتهية. يرجى تسجيل الدخول من جديد.' });
    return;
  }

  // المؤسسة تُقرأ من الرمز الموقّع فقط. مؤسسة معطّلة تُبطل كل جلساتها.
  const tenant = await findInstitutionById(payload.tenant);
  if (!tenant || tenant.disabled_at) {
    res.status(401).json({ error: 'المؤسسة غير متاحة. يرجى التواصل مع إدارة المنصة.' });
    return;
  }

  // فتح سياق المؤسسة قبل أي استعلام: كل النماذج تقرأ المعرّف من هنا.
  runWithTenant(tenant, () => {
    const user = findById(payload.sub);
    if (!user) {
      res.status(401).json({ error: 'الحساب غير موجود' });
      return;
    }
    // إصدار الجلسة يجب أن يطابق المخزّن، وإلا فهي جلسة أُبطلت.
    if ((payload.ver ?? 0) !== tokenVersion(user.id, tenant.id)) {
      res.status(401).json({ error: 'انتهت الجلسة. يرجى تسجيل الدخول من جديد.' });
      return;
    }
    const authed = req as AuthedRequest;
    authed.auth = payload;
    authed.currentUser = user;
    authed.currentTenant = tenant;
    next();
  });
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser || !isAdminRole(currentUser.role as UserRole)) {
    res.status(403).json({ error: 'هذه العملية تتطلب صلاحيات مدير المختبر' });
    return;
  }
  next();
};

export const requireRole = (...roles: UserRole[]): RequestHandler => (req, res, next) => {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser || !roles.includes(currentUser.role as UserRole)) {
    res.status(403).json({ error: 'صلاحيات غير كافية' });
    return;
  }
  next();
};

export const requirePermission = (...perms: Permission[]): RequestHandler => (req, res, next) => {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser) {
    res.status(401).json({ error: 'يجب تسجيل الدخول' });
    return;
  }
  if (!perms.every((p) => hasPermission(currentUser.role as UserRole, p))) {
    res.status(403).json({ error: 'صلاحيات غير كافية' });
    return;
  }
  next();
};

/** teacher يرى بياناته فقط، أما admin فيرى الكل داخل مؤسسته. */
export function canAccessTeacher(req: Request, teacherId: number): boolean {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser) return false;
  return isAdminRole(currentUser.role as UserRole) || currentUser.id === teacherId;
}
