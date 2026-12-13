import { allRows, oneRow, run } from '../db.ts';
import { currentTenantId } from '../tenant.ts';
import type { UserRole } from '../utils/security.ts';

export type User = {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  phone: string | null;
  specialty: string | null;
  created_at: string;
};

export type UserWithSecret = User & { password_hash: string };

const PUBLIC_COLUMNS = 'id, username, full_name, role, phone, specialty, created_at';

/** الدخول يحتاج المؤسسة قبل وجود سياق طلب، لذا تُمرَّر صراحةً. */
export function findByUsername(username: string, tenantId: string = currentTenantId()): UserWithSecret | undefined {
  return oneRow<UserWithSecret>(
    `SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE tenant_id = ? AND username = ?`,
    tenantId,
    username.trim(),
  );
}

export function findById(id: number): User | undefined {
  return oneRow<User>(
    `SELECT ${PUBLIC_COLUMNS} FROM users WHERE tenant_id = ? AND id = ?`,
    currentTenantId(),
    id,
  );
}

export function listUsers(): User[] {
  return allRows<User>(
    `SELECT ${PUBLIC_COLUMNS} FROM users WHERE tenant_id = ? ORDER BY role DESC, full_name`,
    currentTenantId(),
  );
}

export function countUsers(): number {
  const row = oneRow<{ total: number }>('SELECT COUNT(*) AS total FROM users WHERE tenant_id = ?', currentTenantId());
  return row?.total ?? 0;
}

export function createUser(data: {
  username: string;
  full_name: string;
  role: UserRole;
  phone?: string | null;
  specialty?: string | null;
  password_hash: string;
}): User {
  const { lastInsertRowid } = run(
    'INSERT INTO users (tenant_id, username, full_name, role, phone, specialty, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
    currentTenantId(),
    data.username.trim(),
    data.full_name.trim(),
    data.role,
    data.phone?.trim() || null,
    data.specialty || null,
    data.password_hash,
  );
  return findById(lastInsertRowid) as User;
}

export function updateUser(
  id: number,
  data: { full_name: string; role: UserRole; phone?: string | null; specialty?: string | null },
): User | undefined {
  run(
    'UPDATE users SET full_name = ?, role = ?, phone = ?, specialty = ? WHERE tenant_id = ? AND id = ?',
    data.full_name.trim(),
    data.role,
    data.phone?.trim() || null,
    data.specialty || null,
    currentTenantId(),
    id,
  );
  return findById(id);
}

export function updatePassword(id: number, password_hash: string): boolean {
  return (
    run(
      'UPDATE users SET password_hash = ? WHERE tenant_id = ? AND id = ?',
      password_hash,
      currentTenantId(),
      id,
    ).changes > 0
  );
}

export function deleteUser(id: number): boolean {
  return run('DELETE FROM users WHERE tenant_id = ? AND id = ?', currentTenantId(), id).changes > 0;
}

/** رقم إصدار جلسات الحساب. الدخول يمرّره صراحةً لأن السياق غير مفتوح بعد. */
export function tokenVersion(id: number, tenantId: string = currentTenantId()): number {
  const row = oneRow<{ token_version: number }>(
    'SELECT token_version FROM users WHERE tenant_id = ? AND id = ?',
    tenantId,
    id,
  );
  return row?.token_version ?? 0;
}

/** زيادة الإصدار تُبطل كل رموز الحساب الحالية (جلسات مسروقة أو خروج شامل). */
export function bumpTokenVersion(id: number): boolean {
  return (
    run(
      'UPDATE users SET token_version = token_version + 1 WHERE tenant_id = ? AND id = ?',
      currentTenantId(),
      id,
    ).changes > 0
  );
}
