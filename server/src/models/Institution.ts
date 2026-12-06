import { randomUUID } from 'node:crypto';
import { allRows, oneRow, run } from '../db.ts';
import type { Tenant } from '../tenant.ts';

const COLUMNS = 'id, name, slug, plan, disabled_at';

export function findInstitutionById(id: string): Tenant | undefined {
  return oneRow<Tenant>(`SELECT ${COLUMNS} FROM institutions WHERE id = ?`, id);
}

export function findInstitutionBySlug(slug: string): Tenant | undefined {
  return oneRow<Tenant>(`SELECT ${COLUMNS} FROM institutions WHERE slug = ?`, slug.trim().toLowerCase());
}

export function listInstitutions(): Tenant[] {
  return allRows<Tenant>(`SELECT ${COLUMNS} FROM institutions ORDER BY created_at, name`);
}

/**
 * إنشاء مؤسسة جديدة. لا يوجد مسار HTTP يستدعيها في المرحلة 2: إنشاء المؤسسات
 * يُفتح مع أدوار المنصة في المرحلة 3، حتى لا توجد مؤسسة ثانية قبل أن تكتمل
 * إحاطة العزل بكل الجداول (انظر docs/TENANCY.md).
 */
export function createInstitution(input: { name: string; slug: string; plan?: string }): Tenant {
  const slug = input.slug.trim().toLowerCase();
  // المعرّف يُولَّد صراحةً: مفتاح TEXT في SQLite قد يقبل NULL إن لم يُمرَّر.
  const id = randomUUID();
  run(
    'INSERT INTO institutions (id, name, slug, plan) VALUES (?, ?, ?, ?)',
    id,
    input.name.trim(),
    slug,
    input.plan ?? 'trial',
  );
  const created = findInstitutionById(id);
  if (!created) throw new Error('تعذّر إنشاء المؤسسة');
  return created;
}

export function setInstitutionDisabled(id: string, disabled: boolean): boolean {
  return (
    run(
      disabled
        ? "UPDATE institutions SET disabled_at = datetime('now') WHERE id = ? AND disabled_at IS NULL"
        : 'UPDATE institutions SET disabled_at = NULL WHERE id = ? AND disabled_at IS NOT NULL',
      id,
    ).changes > 0
  );
}
