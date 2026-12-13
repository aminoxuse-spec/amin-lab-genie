import { oneRow } from '../db.ts';

export type PlatformStats = {
  institutions: { total: number; active: number; disabled: number; trial: number; paid: number };
  users: { total: number; teachers: number; lab_managers: number; administration: number; super_admins: number };
  borrowing: { total: number; open: number };
  requests: { total: number; pending: number };
  audit_entries: number;
};

/**
 * إحصاءات المنصة كلها (كل المؤسسات). لا تُستدعى إلا من مسار المدير العام،
 * لذا لا تمرّ بسياق مؤسسة واحدة.
 */
export function platformStats(): PlatformStats {
  const institutions = oneRow<{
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

  const users = oneRow<{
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

  const borrowing = oneRow<{ total: number; open: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status <> 'returned' THEN 1 ELSE 0 END), 0) AS open
     FROM borrowing_sessions`,
  );

  const requests = oneRow<{ total: number; pending: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending
     FROM material_requests`,
  );

  const audit = oneRow<{ total: number }>('SELECT COUNT(*) AS total FROM activity_log');

  return {
    institutions: institutions ?? { total: 0, active: 0, disabled: 0, trial: 0, paid: 0 },
    users: users ?? { total: 0, teachers: 0, lab_managers: 0, administration: 0, super_admins: 0 },
    borrowing: borrowing ?? { total: 0, open: 0 },
    requests: requests ?? { total: 0, pending: 0 },
    audit_entries: audit?.total ?? 0,
  };
}
