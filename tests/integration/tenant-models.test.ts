import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-tenantmodels-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-tenantmodels-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'tenantmodels.sqlite');
process.env.APP_SECRET = 'tenant-models-secret';
process.env.ADMIN_PASSWORD = 'tenant-a-admin-pass';
process.env.TEACHER_PASSWORD = 'tenant-a-teacher-pass';

const { seed } = await import('../../server/src/seed.ts');
const { db } = await import('../../server/src/db.ts');
const { createInstitution } = await import('../../server/src/models/Institution.ts');
const { runWithTenant } = await import('../../server/src/tenant.ts');
const { hashPassword } = await import('../../server/src/utils/security.ts');
const { createUser } = await import('../../server/src/models/User.ts');
const { createInventory } = await import('../../server/src/models/Inventory.ts');
const { createRoom, listRooms } = await import('../../server/src/models/LabRoom.ts');
const { createExperiment, getExperiment, listExperiments, deleteExperiment } = await import('../../server/src/models/Experiment.ts');
const { createCheck, getCheck, listChecks } = await import('../../server/src/models/QCCheck.ts');
const { createSchedule, getSchedule, listSchedule, deleteSchedule } = await import('../../server/src/models/Schedule.ts');
const { createRequest, getRequest, listRequests } = await import('../../server/src/models/MaterialRequest.ts');
const { createSession, getSession, listSessions } = await import('../../server/src/models/BorrowingSession.ts');
const { createItem, itemsBySession, getItem } = await import('../../server/src/models/BorrowingItem.ts');

seed();

const tenantB = await createInstitution({ name: 'مؤسسة B', slug: 'tenant-b-models' });

const teacherAUser = createUser({ username: 't_a', full_name: 'أستاذ A', role: 'teacher', password_hash: hashPassword('x') });

const bTeacherId = runWithTenant(tenantB, () => {
  const u = createUser({ username: 't_b', full_name: 'أستاذ B', role: 'teacher', password_hash: hashPassword('x') });
  return u.id;
});
const bRoomId = runWithTenant(tenantB, () => createRoom({ name: 'قاعة B', capacity: 10, location: 'B' }).id);
const aRoomId = listRooms()[0].id;

const aInvId = createInventory({ code: 'A-INV-1', name: 'صنف A', category: 'apparatus', quantity: 5, unit: 'قطعة' }).id;
const bInvId = runWithTenant(tenantB, () => createInventory({ code: 'B-INV-1', name: 'صنف B', category: 'apparatus', quantity: 5, unit: 'قطعة' }).id);

// ---- Experiment ----
const expA = createExperiment({ stage: 'middle', level: '1', subject: 'فيزياء', title: 'تجربة A', objective: null, materials: null, duration_minutes: 30, notes: null });
const expB = runWithTenant(tenantB, () => createExperiment({ stage: 'middle', level: '1', subject: 'فيزياء', title: 'تجربة B', objective: null, materials: null, duration_minutes: 30, notes: null }));

test('Experiment: cross-tenant isolation', () => {
  // in default (A) context
  assert.ok(getExperiment(expA));
  assert.equal(getExperiment(expB), undefined);
  assert.ok(listExperiments().some((e) => e.id === expA));
  assert.ok(!listExperiments().some((e) => e.id === expB));
  // in B context
  runWithTenant(tenantB, () => {
    assert.equal(getExperiment(expA), undefined);
    assert.ok(getExperiment(expB));
    assert.ok(!listExperiments().some((e) => e.id === expA));
    assert.ok(listExperiments().some((e) => e.id === expB));
  });
  // delete cross-tenant no-op
  const deleted = runWithTenant(tenantB, () => deleteExperiment(expA));
  assert.equal(deleted, false);
  assert.ok(getExperiment(expA));
});

// ---- QCCheck ----
const qcA = createCheck({ inventory_id: aInvId, status: 'ok', quantity_found: 5, notes: null });
const qcB = runWithTenant(tenantB, () => createCheck({ inventory_id: bInvId, status: 'ok', quantity_found: 5, notes: null }));

test('QCCheck: cross-tenant isolation', () => {
  assert.ok(getCheck(qcA));
  assert.equal(getCheck(qcB), undefined);
  assert.ok(listChecks({}).some((c) => c.id === qcA));
  assert.ok(!listChecks({}).some((c) => c.id === qcB));
  runWithTenant(tenantB, () => {
    assert.equal(getCheck(qcA), undefined);
    assert.ok(getCheck(qcB));
    assert.ok(!listChecks({}).some((c) => c.id === qcA));
    assert.ok(listChecks({}).some((c) => c.id === qcB));
  });
});

// ---- Schedule ----
const schA = createSchedule({ teacher_id: teacherAUser.id, room_id: aRoomId, class_name: 'A', subject: 'فيزياء', day_of_week: 1, start_time: '08:00', end_time: '10:00' });
const schB = runWithTenant(tenantB, () => createSchedule({ teacher_id: bTeacherId, room_id: bRoomId, class_name: 'B', subject: 'فيزياء', day_of_week: 1, start_time: '08:00', end_time: '10:00' }));

test('Schedule: cross-tenant isolation', () => {
  assert.ok(getSchedule(schA));
  assert.equal(getSchedule(schB), undefined);
  assert.ok(listSchedule().some((s) => s.id === schA));
  assert.ok(!listSchedule().some((s) => s.id === schB));
  runWithTenant(tenantB, () => {
    assert.equal(getSchedule(schA), undefined);
    assert.ok(getSchedule(schB));
    assert.ok(!listSchedule().some((s) => s.id === schA));
    assert.ok(listSchedule().some((s) => s.id === schB));
  });
  const del = runWithTenant(tenantB, () => deleteSchedule(schA));
  assert.equal(del, false);
  assert.ok(getSchedule(schA));
});

// ---- MaterialRequest ----
const reqA = createRequest({ teacher_id: teacherAUser.id, session_date: '2026-01-01', start_time: '08:00', end_time: '10:00', class_name: 'A', subject: 'فيزياء', notes: null }, [{ inventory_id: aInvId, quantity: 1 }]);
const reqB = runWithTenant(tenantB, () => createRequest({ teacher_id: bTeacherId, session_date: '2026-01-01', start_time: '08:00', end_time: '10:00', class_name: 'B', subject: 'فيزياء', notes: null }, [{ inventory_id: bInvId, quantity: 1 }]));

test('MaterialRequest: cross-tenant isolation', () => {
  assert.ok(getRequest(reqA));
  assert.equal(getRequest(reqB), undefined);
  assert.ok(listRequests({}).some((r) => r.id === reqA));
  assert.ok(!listRequests({}).some((r) => r.id === reqB));
  runWithTenant(tenantB, () => {
    assert.equal(getRequest(reqA), undefined);
    assert.ok(getRequest(reqB));
    assert.ok(!listRequests({}).some((r) => r.id === reqA));
    assert.ok(listRequests({}).some((r) => r.id === reqB));
  });
});

// ---- BorrowingSession + BorrowingItem ----
const sessA = createSession({ teacher_id: teacherAUser.id, room_id: aRoomId, level: '1', class_name: 'A', subject: 'فيزياء', session_date: '2026-01-02', start_time: '08:00', end_time: '10:00', notes: null });
const itemA = createItem({ session_id: sessA, inventory_id: aInvId, quantity_out: 2, condition_out: 'good', notes: null });
const sessB = runWithTenant(tenantB, () => createSession({ teacher_id: bTeacherId, room_id: bRoomId, level: '1', class_name: 'B', subject: 'فيزياء', session_date: '2026-01-02', start_time: '08:00', end_time: '10:00', notes: null }));
const itemB = runWithTenant(tenantB, () => createItem({ session_id: sessB, inventory_id: bInvId, quantity_out: 2, condition_out: 'good', notes: null }));

test('BorrowingSession: cross-tenant isolation', () => {
  assert.ok(getSession(sessA));
  assert.equal(getSession(sessB), undefined);
  assert.ok(listSessions({}).some((s) => s.id === sessA));
  assert.ok(!listSessions({}).some((s) => s.id === sessB));
  runWithTenant(tenantB, () => {
    assert.equal(getSession(sessA), undefined);
    assert.ok(getSession(sessB));
    assert.ok(!listSessions({}).some((s) => s.id === sessA));
    assert.ok(listSessions({}).some((s) => s.id === sessB));
  });
});

test('BorrowingItem: cross-tenant isolation', () => {
  assert.ok(getItem(itemA));
  assert.equal(getItem(itemB), undefined);
  assert.ok(itemsBySession(sessA).some((i) => i.id === itemA));
  assert.ok(!itemsBySession(sessA).some((i) => i.id === itemB));
  // cross-tenant session id returns nothing
  assert.deepEqual(itemsBySession(sessB), []);
  runWithTenant(tenantB, () => {
    assert.equal(getItem(itemA), undefined);
    assert.ok(getItem(itemB));
    assert.ok(itemsBySession(sessB).some((i) => i.id === itemB));
    assert.deepEqual(itemsBySession(sessA), []);
  });
});

test.after(() => {
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(vaultDir, { recursive: true, force: true });
});