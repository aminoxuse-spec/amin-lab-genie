import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-tenant-http-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-tenant-http-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'tenant-http.sqlite');
process.env.APP_SECRET = 'tenant-http-secret';
process.env.ADMIN_PASSWORD = 'tenant-a-admin-pass';
process.env.TEACHER_PASSWORD = 'tenant-a-teacher-pass';

const { createApp } = await import('../../server/src/app.ts');
const { seed } = await import('../../server/src/seed.ts');
const { db } = await import('../../server/src/db.ts');
const { createInstitution } = await import('../../server/src/models/Institution.ts');
const { runWithTenant } = await import('../../server/src/tenant.ts');
const { hashPassword } = await import('../../server/src/utils/security.ts');
const { createUser } = await import('../../server/src/models/User.ts');

seed();
const tenantB = await createInstitution({ name: 'مؤسسة B', slug: 'tenant-b-http' });
runWithTenant(tenantB, () => {
  createUser({ username: 'b_admin', full_name: 'مدير B', role: 'lab_manager', password_hash: hashPassword('b-admin-pass') });
  createUser({ username: 'b_teacher', full_name: 'أستاذ B', role: 'teacher', password_hash: hashPassword('b-teacher-pass') });
});

const server = createApp().listen(0, '127.0.0.1');
await new Promise<void>((resolve) => server.once('listening', () => resolve()));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

test.after(() => {
  server.close();
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(vaultDir, { recursive: true, force: true });
});

async function call(path: string, options: { method?: string; body?: unknown; auth?: string } = {}) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.auth) headers.Authorization = `Bearer ${options.auth}`;
  const response = await fetch(base + path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: response.status, data };
}

let tokenA = '';
let tokenB = '';
let teacherIdA = 0;
let teacherIdB = 0;
let roomIdA = 0;
let roomIdB = 0;
let invIdA = 0;
let invIdB = 0;

test('setup: login both tenants and prepare rooms/inventory/teachers', async () => {
  const la = await call('/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'tenant-a-admin-pass' } });
  assert.equal(la.status, 200);
  tokenA = la.data.token;
  const lb = await call('/api/auth/login', { method: 'POST', body: { username: 'b_admin', password: 'b-admin-pass', institution: 'tenant-b-http' } });
  assert.equal(lb.status, 200);
  tokenB = lb.data.token;

  // tenant A room (use first seeded room) + seeded inventory APP-001
  const roomsA = await call('/api/rooms', { auth: tokenA });
  roomIdA = roomsA.data.rooms[0].id;
  const invA = await call('/api/inventory', { auth: tokenA });
  invIdA = invA.data.items[0].id;
  const usersA = await call('/api/auth/users', { auth: tokenA });
  teacherIdA = usersA.data.users.find((u: any) => u.role === 'teacher').id;

  // tenant B: create room + inventory + get teacher id
  const roomB = await call('/api/rooms', { method: 'POST', auth: tokenB, body: { name: 'قاعة B', capacity: 10 } });
  assert.equal(roomB.status, 201);
  roomIdB = roomB.data.room.id;
  const invB = await call('/api/inventory', { method: 'POST', auth: tokenB, body: { code: 'B-HTTP-1', name: 'صنف B', category: 'apparatus', quantity: 3 } });
  assert.equal(invB.status, 201);
  invIdB = invB.data.item.id;
  const usersB = await call('/api/auth/users', { auth: tokenB });
  teacherIdB = usersB.data.users.find((u: any) => u.role === 'teacher').id;
});

// Experiments
let expIdA = 0;
test('experiments: create in A, invisible to B', async () => {
  const created = await call('/api/experiments', { method: 'POST', auth: tokenA, body: { stage: 'middle', level: '1', title: 'تجربة A', subject: 'فيزياء' } });
  assert.equal(created.status, 201);
  expIdA = created.data.experiment.id;
  const listB = await call('/api/experiments', { auth: tokenB });
  assert.ok(!listB.data.experiments.some((e: any) => e.id === expIdA));
  const getB = await call(`/api/experiments/${expIdA}`, { auth: tokenB });
  assert.equal(getB.status, 404);
  const delB = await call(`/api/experiments/${expIdA}`, { method: 'DELETE', auth: tokenB });
  assert.equal(delB.status, 404);
  const still = await call(`/api/experiments/${expIdA}`, { auth: tokenA });
  assert.equal(still.status, 200);
});

// Schedule
let schIdA = 0;
test('schedule: create in A, invisible to B', async () => {
  const created = await call('/api/schedule', { method: 'POST', auth: tokenA, body: { teacher_id: teacherIdA, room_id: roomIdA, class_name: 'قسم A', subject: 'فيزياء', day_of_week: 1, start_time: '08:00', end_time: '10:00' } });
  assert.equal(created.status, 201);
  schIdA = created.data.schedule.id;
  const listB = await call('/api/schedule', { auth: tokenB });
  assert.ok(!listB.data.schedule.some((s: any) => s.id === schIdA));
  const getB = await call(`/api/schedule/${schIdA}`, { auth: tokenB });
  assert.equal(getB.status, 404);
  const delB = await call(`/api/schedule/${schIdA}`, { method: 'DELETE', auth: tokenB });
  assert.equal(delB.status, 404);
});

// QC
let qcIdA = 0;
test('qc: create in A, invisible to B', async () => {
  const created = await call('/api/qc', { method: 'POST', auth: tokenA, body: { inventory_id: invIdA, status: 'ok', quantity_found: 5 } });
  assert.equal(created.status, 201);
  qcIdA = created.data.id;
  const listB = await call('/api/qc', { auth: tokenB });
  assert.ok(!(listB.data.checks || []).some((c: any) => c.id === qcIdA));
  const putB = await call(`/api/qc/${qcIdA}`, { method: 'PUT', auth: tokenB, body: { status: 'low', quantity_found: 1 } });
  assert.equal(putB.status, 404);
});

// Borrowing
let sessIdA = 0;
test('borrowing: create in A, invisible to B', async () => {
  const created = await call('/api/borrowing', { method: 'POST', auth: tokenA, body: { teacher_id: teacherIdA, room_id: roomIdA, class_name: 'قسم A', subject: 'فيزياء', session_date: '2026-01-02', start_time: '08:00', end_time: '10:00', items: [{ inventory_id: invIdA, quantity: 1 }] } });
  assert.equal(created.status, 201);
  sessIdA = created.data.session.id;
  const listB = await call('/api/borrowing', { auth: tokenB });
  assert.ok(!listB.data.sessions.some((s: any) => s.id === sessIdA));
  const getB = await call(`/api/borrowing/${sessIdA}`, { auth: tokenB });
  assert.equal(getB.status, 404);
  const delB = await call(`/api/borrowing/${sessIdA}`, { method: 'DELETE', auth: tokenB });
  assert.equal(delB.status, 404);
});

// Material requests
let reqIdA = 0;
test('requests: create in A, invisible to B', async () => {
  const created = await call('/api/requests', { method: 'POST', auth: tokenA, body: { class_name: 'قسم A', subject: 'فيزياء', session_date: '2026-01-03', start_time: '08:00', end_time: '10:00', items: [{ inventory_id: invIdA, quantity: 1 }] } });
  assert.equal(created.status, 201);
  reqIdA = created.data.request.id;
  const listB = await call('/api/requests', { auth: tokenB });
  assert.ok(!listB.data.requests.some((r: any) => r.id === reqIdA));
  const getB = await call(`/api/requests/${reqIdA}`, { auth: tokenB });
  assert.equal(getB.status, 404);
});