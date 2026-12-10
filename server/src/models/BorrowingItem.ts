import { allRows, oneRow, run } from '../db.ts';
import { currentTenantId } from '../tenant.ts';

export type ItemCondition = 'good' | 'consumed' | 'damaged' | 'missing';

export type BorrowingItem = {
  id: number;
  tenant_id?: string;
  session_id: number;
  inventory_id: number;
  quantity_out: number;
  quantity_returned: number;
  condition_out: ItemCondition;
  condition_in: ItemCondition | null;
  damaged: number;
  notes: string | null;
};

export type BorrowingItemView = BorrowingItem & {
  name: string;
  code: string;
  owner_no: string | null;
  unit: string;
  category: string;
};

export function createItem(data: {
  session_id: number;
  inventory_id: number;
  quantity_out: number;
  condition_out?: ItemCondition;
  notes?: string | null;
}): number {
  const { lastInsertRowid } = run(
    `INSERT INTO borrowing_items (tenant_id, session_id, inventory_id, quantity_out, condition_out, notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    currentTenantId(),
    data.session_id,
    data.inventory_id,
    data.quantity_out,
    data.condition_out ?? 'good',
    data.notes ?? null,
  );
  return lastInsertRowid;
}

export function itemsBySession(sessionId: number): BorrowingItemView[] {
  // Guard: only items of a session that belongs to the current tenant.
  const session = oneRow<{ id: number }>(
    'SELECT id FROM borrowing_sessions WHERE tenant_id = ? AND id = ?',
    currentTenantId(),
    sessionId,
  );
  if (!session) return [];
  return allRows<BorrowingItemView>(
    `SELECT i.*, inv.name, inv.code, inv.owner_no, inv.unit, inv.category
     FROM borrowing_items i JOIN inventory inv ON inv.id = i.inventory_id AND inv.tenant_id = i.tenant_id
     WHERE i.tenant_id = ? AND i.session_id = ? ORDER BY i.id`,
    currentTenantId(),
    sessionId,
  );
}

export function getItem(id: number): BorrowingItem | undefined {
  return oneRow<BorrowingItem>('SELECT * FROM borrowing_items WHERE tenant_id = ? AND id = ?', currentTenantId(), id);
}

export function recordReturn(
  id: number,
  quantityReturned: number,
  conditionIn: ItemCondition,
  damaged: boolean,
): void {
  run(
    `UPDATE borrowing_items SET quantity_returned = ?, condition_in = ?, damaged = ? WHERE tenant_id = ? AND id = ?`,
    quantityReturned,
    conditionIn,
    damaged ? 1 : 0,
    currentTenantId(),
    id,
  );
}

export function deleteItemsBySession(sessionId: number): void {
  run('DELETE FROM borrowing_items WHERE tenant_id = ? AND session_id = ?', currentTenantId(), sessionId);
}

export function allItems(): BorrowingItemView[] {
  return allRows<BorrowingItemView>(
    `SELECT i.*, inv.name, inv.code, inv.owner_no, inv.unit, inv.category
     FROM borrowing_items i JOIN inventory inv ON inv.id = i.inventory_id AND inv.tenant_id = i.tenant_id
     WHERE i.tenant_id = ? ORDER BY i.id`,
    currentTenantId(),
  );
}

export function isConsumed(item: { condition_out: string }): boolean {
  return item.condition_out === 'consumed';
}

export function outstandingOf(item: { condition_out: string; quantity_out: number; quantity_returned: number }): number {
  if (isConsumed(item)) return 0;
  return Math.max(0, item.quantity_out - item.quantity_returned);
}

export function outstandingItems(sinceDate: string): BorrowingItemView[] {
  return allRows<BorrowingItemView>(
    `SELECT i.*, inv.name, inv.code, inv.owner_no, inv.unit, inv.category
     FROM borrowing_items i
     JOIN borrowing_sessions s ON s.id = i.session_id AND s.tenant_id = i.tenant_id
     JOIN inventory inv ON inv.id = i.inventory_id AND inv.tenant_id = i.tenant_id
     WHERE i.tenant_id = ? AND i.condition_out != 'consumed' AND i.quantity_returned < i.quantity_out
       AND s.session_date >= ? AND s.tenant_id = ?
     ORDER BY s.session_date DESC`,
    currentTenantId(),
    sinceDate,
    currentTenantId(),
  );
}