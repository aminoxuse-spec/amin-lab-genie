import { randomUUID } from 'node:crypto';
import { allRowsAsync, oneRowAsync, runAsync } from '../db-async.ts';
import type { Tenant } from '../tenant.ts';

const COLUMNS = 'id, name, slug, plan, disabled_at';

export async function findInstitutionById(id: string): Promise<Tenant | undefined> {
  return oneRowAsync<Tenant>(`SELECT ${COLUMNS} FROM institutions WHERE id = ?`, id);
}

export async function findInstitutionBySlug(slug: string): Promise<Tenant | undefined> {
  return oneRowAsync<Tenant>(`SELECT ${COLUMNS} FROM institutions WHERE slug = ?`, slug.trim().toLowerCase());
}

export async function listInstitutions(): Promise<Tenant[]> {
  return allRowsAsync<Tenant>(`SELECT ${COLUMNS} FROM institutions ORDER BY created_at, name`);
}

/**
 * إنشاء مؤسسة جديدة. لا يوجد مسار HTTP يستدعيها في المرحلة 2: إنشاء المؤسسات
 * يُفتح مع أدوار المنصة في المرحلة 3، حتى لا توجد مؤسسة ثانية قبل أن تكتمل
 * إحاطة العزل بكل الجداول (انظر docs/TENANCY.md).
 */
export async function createInstitution(input: { name: string; slug: string; plan?: string }): Promise<Tenant> {
  const slug = input.slug.trim().toLowerCase();
  // المعرّف يُولَّد صراحةً: مفتاح TEXT في SQLite قد يقبل NULL إن لم يُمرَّر.
  const id = randomUUID();
  await runAsync(
    'INSERT INTO institutions (id, name, slug, plan) VALUES (?, ?, ?, ?)',
    id,
    input.name.trim(),
    slug,
    input.plan ?? 'trial',
  );
  const created = await findInstitutionById(id);
  if (!created) throw new Error('تعذّر إنشاء المؤسسة');
  return created;
}

export async function setInstitutionDisabled(id: string, disabled: boolean): Promise<boolean> {
  const result = await runAsync(
    disabled
      ? "UPDATE institutions SET disabled_at = datetime('now') WHERE id = ? AND disabled_at IS NULL"
      : 'UPDATE institutions SET disabled_at = NULL WHERE id = ? AND disabled_at IS NOT NULL',
    id,
  );
  return result.changes > 0;
}
