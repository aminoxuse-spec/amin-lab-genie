import type { Request, Response } from 'express';
import { bumpTokenVersion, createUser, deleteUser, findByUsername, findById, listUsers, tokenVersion, updatePassword, updateUser } from '../models/User.ts';
import { countRecentFailures, logActivity } from '../models/Activity.ts';
import { findInstitutionById, findInstitutionBySlug } from '../models/Institution.ts';
import { hashPassword, signToken, verifyPassword } from '../utils/security.ts';
import type { AuthedRequest } from '../middleware/auth.ts';
import type { UserRole } from '../utils/security.ts';
import { logger } from '../utils/logger.ts';
import { forgetInitialPassword } from '../utils/firstRunCredentials.ts';
import { DEFAULT_TENANT_ID, runWithTenant } from '../tenant.ts';
import { HttpError } from '../middleware/validation.ts';

/** المدير العام وحده يمنح دور super_admin أو يعدّل حساباً به. */
function guardSuperAdmin(currentRole: UserRole | undefined, targetRole?: UserRole): void {
  if ((targetRole === 'super_admin' || currentRole === 'super_admin') && currentRole !== 'super_admin') {
    throw new HttpError(403, 'دور المدير العام يُدار من إشراف المنصة فقط');
  }
}

export function login(req: Request, res: Response): void {
  const { username, password, institution } = req.body as {
    username?: string;
    password?: string;
    institution?: string;
  };

  // المؤسسة تُحدَّد صراحةً (slug) أو تكون الافتراضية. لا تُقبل من رمز غير موقّع.
  const slug = String(institution ?? '').trim().toLowerCase();
  const tenant = slug ? findInstitutionBySlug(slug) : findInstitutionById(DEFAULT_TENANT_ID);
  if (!tenant || tenant.disabled_at) {
    logger.warn('محاولة دخول لمؤسسة غير متاحة', { username, institution: slug || 'default' });
    // سجل التدقيق في المؤسسة المعطّلة نفسها إن وُجدت.
    if (tenant) {
      runWithTenant(tenant, () =>
        logActivity(undefined, 'دخول فاشل', `مؤسسة معطّلة أو غير متاحة: ${slug || 'default'}، المستخدم: ${String(username ?? '').slice(0, 40)}`),
      );
    }
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    return;
  }

  // قفل مؤقت بعد ٥ محاولات فاشلة خلال ١٥ دقيقة، معتمداً على سجل التدقيق.
  const failures = username ? countRecentFailures(username, 15, tenant.id) : 0;
  if (failures >= 5) {
    runWithTenant(tenant, () =>
      logActivity(undefined, 'دخول مقفل مؤقتاً', `المستخدم: ${String(username ?? '').slice(0, 40)}`),
    );
    res.status(429).json({ error: 'محاولات دخول كثيرة على هذا الحساب. أعد المحاولة بعد ١٥ دقيقة.' });
    return;
  }

  const account = username ? findByUsername(username, tenant.id) : undefined;

  if (!account || !verifyPassword(String(password ?? ''), account.password_hash)) {
    logger.warn('محاولة دخول فاشلة', { username, tenant: tenant.id });
    runWithTenant(tenant, () =>
      logActivity(undefined, 'دخول فاشل', `المستخدم: ${String(username ?? '').slice(0, 40)}`),
    );
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    return;
  }

  const token = signToken({
    id: account.id,
    username: account.username,
    role: account.role,
    tenant: tenant.id,
    ver: tokenVersion(account.id, tenant.id),
  });
  logger.info('دخول ناجح', { username: account.username, role: account.role, tenant: tenant.id });
  runWithTenant(tenant, () =>
    logActivity({ id: account.id, username: account.username }, 'دخول ناجح', `الدور: ${account.role}`),
  );
  res.json({
    token,
    user: {
      id: account.id,
      username: account.username,
      full_name: account.full_name,
      role: account.role,
      specialty: account.specialty,
    },
    institution: { id: tenant.id, name: tenant.name, slug: tenant.slug },
  });
}

/** إبطال جلسات مستخدم آخر (مدير المستخدمين): كل رموزه الحالية تتوقف. */
export function revokeSessions(req: Request, res: Response): void {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرّف غير صالح' });
    return;
  }
  const target = findById(id);
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود' });
    return;
  }
  const current = (req as AuthedRequest).currentUser;
  if (target.role === 'super_admin' && current?.role !== 'super_admin') {
    res.status(403).json({ error: 'جلسات المدير العام تُدار من إشراف المنصة فقط' });
    return;
  }
  bumpTokenVersion(id);
  logActivity(current, 'إبطال جلسات مستخدم', target.username);
  res.json({ ok: true });
}

/** إبطال كل جلسات الحساب الحالي: كل رمز صادر قبل الآن يتوقف. */
export function logoutAll(req: Request, res: Response): void {
  const current = (req as AuthedRequest).currentUser;
  if (!current) {
    res.status(401).json({ error: 'يجب تسجيل الدخول' });
    return;
  }
  bumpTokenVersion(current.id);
  logActivity(current, 'إبطال الجلسات', 'أُبطلت كل جلسات الحساب');
  res.json({ ok: true });
}

export function me(req: Request, res: Response): void {
  res.json({ user: (req as AuthedRequest).currentUser });
}

export function index(_req: Request, res: Response): void {
  res.json({ users: listUsers() });
}

/** تغيير كلمة مرور المستخدم الحالي. */
export function changePassword(req: Request, res: Response): void {
  const current = (req as AuthedRequest).currentUser;
  if (!current) {
    res.status(401).json({ error: 'يجب تسجيل الدخول' });
    return;
  }
  const body = req.body as { current_password: string; new_password: string };
  const account = findByUsername(current.username);
  if (!account || !verifyPassword(body.current_password, account.password_hash)) {
    res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    return;
  }
  updatePassword(current.id, hashPassword(body.new_password));
  forgetInitialPassword(current.username);
  logger.info('تغيير كلمة المرور', { userId: current.id });
  res.json({ ok: true });
}

/** تعديل مستخدم (admin): الاسم الكامل، الدور، وكلمة مرور جديدة اختيارية. */
export function update(req: Request, res: Response): void {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرّف غير صالح' });
    return;
  }
  const target = findById(id);
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود' });
    return;
  }
  const current = (req as AuthedRequest).currentUser;
  guardSuperAdmin(current?.role, target.role === 'super_admin' ? 'super_admin' : undefined);
  const body = req.body as { full_name: string; role: UserRole; phone?: string; specialty?: string; password?: string };
  guardSuperAdmin(current?.role, body.role);
  if (body.password) {
    updatePassword(id, hashPassword(body.password));
    forgetInitialPassword(target.username);
  }
  const user = updateUser(id, {
    full_name: body.full_name,
    role: body.role,
    phone: body.phone ?? null,
    specialty: body.specialty ?? null,
  });
  logger.info('تعديل مستخدم', { id });
  res.json({ user });
}

/** حذف مستخدم (admin) — يُرفض إن كانت له إعارات أو حصص مرتبطة. */
export function remove(req: Request, res: Response): void {
  const id = Number(req.params.id);
  const current = (req as AuthedRequest).currentUser;
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'معرّف غير صالح' });
    return;
  }
  if (current?.id === id) {
    res.status(409).json({ error: 'لا يمكنك حذف حسابك الحالي' });
    return;
  }
  const target = findById(id);
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود' });
    return;
  }
  guardSuperAdmin(current?.role, target.role === 'super_admin' ? 'super_admin' : undefined);
  try {
    deleteUser(id);
  } catch (error) {
    res.status(409).json({ error: 'لا يمكن حذف المستخدم: لديه إعارات أو حصص مرتبطة' });
    return;
  }
  logger.info('حذف مستخدم', { id });
  res.json({ ok: true });
}

export function create(req: Request, res: Response): void {
  const current = (req as AuthedRequest).currentUser;
  const body = req.body as {
    username?: string;
    full_name?: string;
    role?: UserRole;
    phone?: string;
    specialty?: string;
    password?: string;
  };
  guardSuperAdmin(current?.role, body.role);
  if (findByUsername(body.username ?? '')) {
    res.status(409).json({ error: 'اسم المستخدم مستعمل مسبقاً' });
    return;
  }
  const user = createUser({
    username: body.username as string,
    full_name: body.full_name as string,
    role: body.role ?? 'teacher',
    phone: body.phone ?? null,
    specialty: body.specialty ?? null,
    password_hash: hashPassword(body.password as string),
  });
  res.status(201).json({ user });
}
