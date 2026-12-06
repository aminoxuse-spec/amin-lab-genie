import { allRows, oneRow, run, transaction } from '../db.ts';
import { currentTenantId } from '../tenant.ts';

export type LabRoom = {
  id: number;
  name: string;
  capacity: number;
  location: string | null;
};

export function listRooms(): LabRoom[] {
  return allRows<LabRoom>('SELECT * FROM lab_rooms WHERE tenant_id = ? ORDER BY name', currentTenantId());
}

export function getRoom(id: number): LabRoom | undefined {
  return oneRow<LabRoom>('SELECT * FROM lab_rooms WHERE tenant_id = ? AND id = ?', currentTenantId(), id);
}

export function createRoom(data: { name: string; capacity?: number; location?: string | null }): LabRoom {
  const { lastInsertRowid } = run(
    'INSERT INTO lab_rooms (tenant_id, name, capacity, location) VALUES (?, ?, ?, ?)',
    currentTenantId(),
    data.name.trim(),
    data.capacity ?? 24,
    data.location ?? null,
  );
  return getRoom(lastInsertRowid) as LabRoom;
}

export function updateRoom(
  id: number,
  data: { name: string; capacity?: number; location?: string | null },
): LabRoom | undefined {
  const { changes } = run(
    'UPDATE lab_rooms SET name = ?, capacity = ?, location = ? WHERE tenant_id = ? AND id = ?',
    data.name.trim(),
    data.capacity ?? 24,
    data.location ?? null,
    currentTenantId(),
    id,
  );
  return changes > 0 ? getRoom(id) : undefined;
}

export function deleteRoom(id: number): boolean {
  const tenant = currentTenantId();
  return transaction(() => {
    // القاعة قد تكون مستعملة في حصص أو إعارات: نفصل المراجع ثم نحذف القاعة.
    run('UPDATE schedules SET room_id = NULL WHERE tenant_id = ? AND room_id = ?', tenant, id);
    run('UPDATE borrowing_sessions SET room_id = NULL WHERE tenant_id = ? AND room_id = ?', tenant, id);
    return run('DELETE FROM lab_rooms WHERE tenant_id = ? AND id = ?', tenant, id).changes > 0;
  });
}

export function countRooms(): number {
  const row = oneRow<{ total: number }>(
    'SELECT COUNT(*) AS total FROM lab_rooms WHERE tenant_id = ?',
    currentTenantId(),
  );
  return row?.total ?? 0;
}
