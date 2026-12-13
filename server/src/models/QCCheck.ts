import { allRows, oneRow, run } from '../db.ts';
import { currentTenantId } from '../tenant.ts';

export type QCStatus = 'ok' | 'low' | 'expired' | 'damaged';

export type QCCheck = {
  id: number;
  tenant_id?: string;
  inventory_id: number;
  check_date: string;
  status: QCStatus;
  quantity_found: number;
  notes: string | null;
  created_at: string;
};

export type QCCheckView = QCCheck & { name: string; code: string; category: string };

export function createCheck(data: {
  inventory_id: number;
  check_date?: string;
  status: QCStatus;
  quantity_found: number;
  notes?: string | null;
}): number {
  const { lastInsertRowid } = run(
    `INSERT INTO qc_checks (tenant_id, inventory_id, check_date, status, quantity_found, notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    currentTenantId(),
    data.inventory_id,
    data.check_date ?? new Date().toISOString().slice(0, 10),
    data.status,
    data.quantity_found,
    data.notes ?? null,
  );
  return lastInsertRowid;
}

export function getCheck(id: number): QCCheck | undefined {
  return oneRow<QCCheck>('SELECT * FROM qc_checks WHERE tenant_id = ? AND id = ?', currentTenantId(), id);
}

export function updateCheck(
  id: number,
  data: { status: QCStatus; quantity_found: number; check_date?: string; notes?: string | null },
): QCCheckView | undefined {
  run(
    `UPDATE qc_checks SET status = ?, quantity_found = ?, notes = ?,
       check_date = COALESCE(?, check_date) WHERE tenant_id = ? AND id = ?`,
    data.status,
    data.quantity_found,
    data.notes ?? null,
    data.check_date ?? null,
    currentTenantId(),
    id,
  );
  const rows = listChecks({});
  return rows.find((row) => row.id === id);
}

export function listChecks(filters: { inventory_id?: number; from?: string; to?: string } = {}): QCCheckView[] {
  const where: string[] = ['q.tenant_id = ?'];
  const params: (string | number)[] = [currentTenantId()];
  if (filters.inventory_id) {
    where.push('q.inventory_id = ?');
    params.push(filters.inventory_id);
  }
  if (filters.from) {
    where.push('q.check_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('q.check_date <= ?');
    params.push(filters.to);
  }
  return allRows<QCCheckView>(
    `SELECT q.*, inv.name, inv.code, inv.category
     FROM qc_checks q JOIN inventory inv ON inv.id = q.inventory_id AND inv.tenant_id = q.tenant_id
     WHERE ${where.join(' AND ')}
     ORDER BY q.check_date DESC, q.id DESC LIMIT 200`,
    ...params,
  );
}

export function statusBreakdown(): { status: QCStatus; total: number }[] {
  return allRows<{ status: QCStatus; total: number }>(
    'SELECT status, COUNT(*) AS total FROM qc_checks WHERE tenant_id = ? GROUP BY status',
    currentTenantId(),
  );
}

export function trend(days = 14): { check_date: string; ok: number; issues: number }[] {
  return allRows<{ check_date: string; ok: number; issues: number }>(
    `SELECT check_date,
       SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok,
       SUM(CASE WHEN status != 'ok' THEN 1 ELSE 0 END) AS issues
     FROM qc_checks
     WHERE tenant_id = ? AND check_date >= ?
     GROUP BY check_date ORDER BY check_date`,
    currentTenantId(),
    new Date(Date.now() - days * 86400000).toISOString().slice(0, 10),
  );
}

export function countChecksToday(): number {
  const row = oneRow<{ total: number }>(
    'SELECT COUNT(*) AS total FROM qc_checks WHERE tenant_id = ? AND check_date = ?',
    currentTenantId(),
    new Date().toISOString().slice(0, 10),
  );
  return row?.total ?? 0;
}