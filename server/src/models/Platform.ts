import { oneRowAsync, allRowsAsync } from '../db-async.ts';

export type ErrorRow = { action: string; details: string | null; created_at: string };

export type PlatformStats = {
  institutions: { total: number; active: number; disabled: number; trial: number; paid: number };
  users: { total: number; teachers: number; lab_managers: number; administration: number; super_admins: number };
  borrowing: { total: number; open: number };
  requests: { total: number; pending: number };
  audit_entries: number;
  activity: { date: string; count: number }[];
  recent_errors: ErrorRow[];
};

/**
 * إحصاءات المنصة كلها (كل المؤسسات). لا تُستدعى إلا من مسار المدير العام،
 * لذا لا تمرّ بسياق مؤسسة واحدة. غير متزامنة: لا تحجب بقية الطلبات.
 */
export async function platformStats(): Promise<PlatformStats> {
  const institutions = await oneRowAsync<{
    total: number;
    active: number;
    disabled: number;
    trial: number;
    paid: number;
  }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN disabled_at IS NULL THEN 1 ELSE 0 END), 0) AS active,
            COALESCE(SUM(CASE WHEN disabled_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS disabled,
            COALESCE(SUM(CASE WHEN plan = 'trial' THEN 1 ELSE 0 END), 0) AS trial,
            COALESCE(SUM(CASE WHEN plan <> 'trial' THEN 1 ELSE 0 END), 0) AS paid
     FROM institutions`,
  );

  const users = await oneRowAsync<{
    total: number;
    teachers: number;
    lab_managers: number;
    administration: number;
    super_admins: number;
  }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN role = 'teacher' THEN 1 ELSE 0 END), 0) AS teachers,
            COALESCE(SUM(CASE WHEN role = 'lab_manager' THEN 1 ELSE 0 END), 0) AS lab_managers,
            COALESCE(SUM(CASE WHEN role = 'administration' THEN 1 ELSE 0 END), 0) AS administration,
            COALESCE(SUM(CASE WHEN role = 'super_admin' THEN 1 ELSE 0 END), 0) AS super_admins
     FROM users`,
  );

  const borrowing = await oneRowAsync<{ total: number; open: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status <> 'returned' THEN 1 ELSE 0 END), 0) AS open
     FROM borrowing_sessions`,
  );

  const requests = await oneRowAsync<{ total: number; pending: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending
     FROM material_requests`,
  );

  const audit = await oneRowAsync<{ total: number }>('SELECT COUNT(*) AS total FROM activity_log');

  // الرسم: الأحداث اليومية لآخر ١٤ يوماً، والعدّ في JS حتى يعمل المحرّكان.
  const created = await allRowsAsync<{ created_at: string }>(
    `SELECT created_at FROM activity_log WHERE created_at >= datetime('now', ?)`,
    '-13 days',
  );
  const buckets = new Map<string, number>();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date(Date.now() - offset * 86400000);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    buckets.set(key, 0);
  }
  for (const row of created) {
    const date = new Date(String(row.created_at).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) continue;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  const recentErrors = await allRowsAsync<ErrorRow>(
    `SELECT action, details, created_at FROM activity_log
     WHERE action IN ('خطأ خادم', 'دخول فاشل') ORDER BY id DESC LIMIT 5`,
  );

  return {
    institutions: institutions ?? { total: 0, active: 0, disabled: 0, trial: 0, paid: 0 },
    users: users ?? { total: 0, teachers: 0, lab_managers: 0, administration: 0, super_admins: 0 },
    borrowing: borrowing ?? { total: 0, open: 0 },
    requests: requests ?? { total: 0, pending: 0 },
    audit_entries: audit?.total ?? 0,
    activity: [...buckets.entries()].map(([date, count]) => ({ date, count })),
    recent_errors: recentErrors,
  };
}
