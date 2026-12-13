import { allRows, oneRow, run } from '../db.ts';
import { currentTenantId } from '../tenant.ts';

export type ActivityRow = {
  id: number;
  user_id: number | null;
  username: string | null;
  action: string;
  details: string | null;
  created_at: string;
};

export function logActivity(user: { id?: number; username?: string } | undefined, action: string, details?: string): void {
  try {
    run(
      'INSERT INTO activity_log (tenant_id, user_id, username, action, details) VALUES (?, ?, ?, ?, ?)',
      currentTenantId(),
      user?.id ?? null,
      user?.username ?? null,
      action,
      details ?? null,
    );
  } catch {
    // سجل النشاط لا يجب أن يفشل العملية الأصلية
  }
}

export function listActivity(limit = 100): ActivityRow[] {
  return allRows<ActivityRow>(
    `SELECT id, user_id, username, action, details, created_at FROM activity_log
     WHERE tenant_id = ? ORDER BY id DESC LIMIT ?`,
    currentTenantId(),
    limit,
  );
}

/** عدد محاولات الدخول الفاشلة لهذا الاسم خلال آخر دقائق. */
export function countRecentFailures(username: string, minutes: number, tenantId: string = currentTenantId()): number {
  const row = oneRow<{ total: number }>(
    `SELECT COUNT(*) AS total FROM activity_log
     WHERE tenant_id = ? AND action = 'دخول فاشل' AND details LIKE ?
       AND created_at >= datetime('now', ?)`,
    tenantId,
    `%المستخدم: ${username}%`,
    `-${minutes} minutes`,
  );
  return row?.total ?? 0;
}

export function clearActivity(): void {
  run('DELETE FROM activity_log WHERE tenant_id = ?', currentTenantId());
}
