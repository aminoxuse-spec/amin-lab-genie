import type { Request, RequestHandler } from 'express';
import { verifyToken, type TokenPayload } from '../utils/security.ts';
import { findById, type User } from '../models/User.ts';
import { allSettings } from '../models/Setting.ts';

export type AuthedRequest = Request & { auth?: TokenPayload; currentUser?: User };

function extractToken(req: Request): string {
  const header = req.header('authorization') ?? '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return (req.header('x-session-token') ?? '').trim();
}

/** كلمة مرور المدير الأولى إلزامية التغيير قبل أي استخدام للنظام. */
function mustChangePassword(user: User): boolean {
  return user.role === 'admin' && allSettings()['auth.admin_password_change_required'] === '1';
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const payload = verifyToken(extractToken(req));
  if (!payload) {
    res.status(401).json({ error: 'الجلسة غير صالحة أو منتهية. يرجى تسجيل الدخول من جديد.' });
    return;
  }
  const user = findById(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'الحساب غير موجود' });
    return;
  }
  const authed = req as AuthedRequest;
  authed.auth = payload;
  authed.currentUser = user;
  if (mustChangePassword(user)) {
    const path = req.originalUrl.split('?')[0];
    if (path !== '/api/auth/password' && path !== '/api/auth/me') {
      res.status(403).json({
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'يجب تغيير كلمة مرور المدير قبل استخدام النظام.',
      });
      return;
    }
  }
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  const currentUser = (req as AuthedRequest).currentUser;
  if (currentUser?.role !== 'admin') {
    res.status(403).json({ error: 'هذه العملية تتطلب صلاحيات مدير المختبر' });
    return;
  }
  next();
};

/** teacher يرى بياناته فقط، أما admin فيرى الكل. */
export function canAccessTeacher(req: Request, teacherId: number): boolean {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser) return false;
  return currentUser.role === 'admin' || currentUser.id === teacherId;
}
