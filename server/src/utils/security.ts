import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { SECRET, SESSION_TTL_SECONDS } from '../config.ts';

// الأدوار الأربعة (المرحلة 3). تم إزالة 'admin' (alias → lab_manager) في الترحيل.
export type UserRole = 'super_admin' | 'lab_manager' | 'teacher' | 'administration';

/** مصفوفة الصلاحيات (القسم 6.3). */
export type Permission =
  | 'institutions.manage'
  | 'users.manage'
  | 'inventory.write'
  | 'inventory.read'
  | 'borrowing.write'
  | 'borrowing.read'
  | 'requests.decide'
  | 'requests.create'
  | 'reports.export'
  | 'settings.write'
  | 'audit.read';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  super_admin: ['institutions.manage', 'users.manage', 'inventory.write', 'inventory.read', 'borrowing.write', 'borrowing.read', 'requests.decide', 'requests.create', 'reports.export', 'audit.read', 'settings.write'],
  lab_manager: ['users.manage', 'inventory.write', 'inventory.read', 'borrowing.write', 'borrowing.read', 'requests.decide', 'requests.create', 'reports.export', 'settings.write', 'audit.read'],
  teacher: ['inventory.read', 'borrowing.read', 'borrowing.write', 'requests.create', 'reports.export'],
  administration: ['inventory.read', 'borrowing.read', 'requests.create', 'reports.export', 'audit.read'],
};

export function rolePermissions(role: UserRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'lab_manager' || role === 'super_admin';
}

export type TokenPayload = {
  sub: number;
  username: string;
  role: UserRole;
  /** معرّف المؤسسة — يُستخرج منه سياق العزل، ولا يُقرأ من الطلب. */
  tenant: string;
  /** رقم إصدار الجلسات: تغييره يُبطل كل الرموز القديمة للحساب. */
  ver: number;
  exp: number;
};

/** تجزئة كلمة المرور باستخدام scrypt (بدون أي مكتبة خارجية). */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = String(stored ?? '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const candidate = scryptSync(password, salt, expected.length);
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function sign(data: string): string {
  return createHmac('sha256', SECRET).update(data).digest('base64url');
}

/** توقيع رمز جلسة بسيط (HMAC-SHA256) — قابل للتحقق بدون قاعدة بيانات. */
export function signToken(
  user: { id: number; username: string; role: UserRole; tenant: string; ver?: number },
  ttlSeconds: number = SESSION_TTL_SECONDS,
): string {
  const payload: TokenPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
    tenant: user.tenant,
    ver: user.ver ?? 0,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = base64url(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function verifyToken(token: string | undefined | null): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload || typeof payload.sub !== 'number' || typeof payload.exp !== 'number') return null;
    if (payload.exp * 1000 < Date.now()) return null;
    if (!['super_admin', 'lab_manager', 'teacher', 'administration'].includes(payload.role)) return null;
    if (typeof payload.tenant !== 'string' || payload.tenant.length === 0) return null;
    if (payload.ver !== undefined && typeof payload.ver !== 'number') return null;
    return { ...payload, ver: payload.ver ?? 0 };
  } catch {
    return null;
  }
}
