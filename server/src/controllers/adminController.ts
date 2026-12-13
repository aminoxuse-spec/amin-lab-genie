import type { Request, Response } from 'express';
import {
  createInstitution,
  findInstitutionById,
  findInstitutionBySlug,
  listInstitutions,
  setInstitutionDisabled,
} from '../models/Institution.ts';
import { createUser, findByUsername } from '../models/User.ts';
import { logActivity } from '../models/Activity.ts';
import { runWithTenant } from '../tenant.ts';
import { transactionAsync } from '../db-async.ts';
import { hashPassword } from '../utils/security.ts';
import { HttpError } from '../middleware/validation.ts';
import type { AuthedRequest } from '../middleware/auth.ts';

import { platformStats } from '../models/Platform.ts';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

async function institutionId(value: unknown): Promise<string> {
  const id = String(value ?? '').trim();
  if (!(await findInstitutionById(id))) throw new HttpError(404, 'المؤسسة غير موجودة');
  return id;
}

/** قائمة المؤسسات — للمدير العام فقط. */
export async function list(_req: Request, res: Response): Promise<void> {
  res.json({ institutions: await listInstitutions() });
}

/** إحصاءات كل المؤسسات — للقراءة في لوحة المنصة. */
export async function stats(_req: Request, res: Response): Promise<void> {
  res.json({ stats: await platformStats() });
}

/**
 * إنشاء مؤسسة. يمكن إنشاء مديرها الأول في نفس العملية
 * (admin_username + admin_password) لتصبح قابلة للاستعمال فوراً.
 */
export async function create(req: Request, res: Response): Promise<void> {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser) throw new HttpError(401, 'يجب تسجيل الدخول');

  const body = req.body as {
    name: string;
    slug: string;
    plan?: string;
    admin_username?: string;
    admin_password?: string;
  };
  const slug = body.slug.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) throw new HttpError(400, 'معرّف المؤسسة غير صالح');
  if (await findInstitutionBySlug(slug)) throw new HttpError(409, 'معرّف المؤسسة مستعمل مسبقاً');

  const institution = await transactionAsync(async () => {
    const created = await createInstitution({ name: body.name, slug, plan: body.plan });
    if (body.admin_username && body.admin_password) {
      await runWithTenant(created, () => {
        if (findByUsername(body.admin_username as string, created.id)) {
          throw new HttpError(409, 'اسم مستخدم مدير المؤسسة مستعمل مسبقاً');
        }
        createUser({
          username: body.admin_username as string,
          full_name: `مدير ${created.name}`,
          role: 'lab_manager',
          password_hash: hashPassword(body.admin_password as string),
        });
      });
    }
    return created;
  });

  await logActivity(currentUser, 'إنشاء مؤسسة', `${institution.name} (${institution.slug})`);
  res.status(201).json({ institution });
}

async function setDisabled(value: unknown, disabled: boolean): Promise<void> {
  const id = await institutionId(value);
  if (!(await setInstitutionDisabled(id, disabled))) {
    throw new HttpError(409, disabled ? 'المؤسسة معطّلة مسبقاً' : 'المؤسسة مفعّلة مسبقاً');
  }
}

export async function disable(req: Request, res: Response): Promise<void> {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser) throw new HttpError(401, 'يجب تسجيل الدخول');
  await setDisabled(req.params.id, true);
  const institution = await findInstitutionById(String(req.params.id));
  await logActivity(currentUser, 'تعطيل مؤسسة', `${institution?.name ?? req.params.id} (${institution?.slug ?? ''})`);
  res.json({ institution });
}

export async function enable(req: Request, res: Response): Promise<void> {
  const currentUser = (req as AuthedRequest).currentUser;
  if (!currentUser) throw new HttpError(401, 'يجب تسجيل الدخول');
  await setDisabled(req.params.id, false);
  const institution = await findInstitutionById(String(req.params.id));
  await logActivity(currentUser, 'تفعيل مؤسسة', `${institution?.name ?? req.params.id} (${institution?.slug ?? ''})`);
  res.json({ institution });
}
