import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-tenancy-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-tenancy-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'tenancy.sqlite');
process.env.APP_SECRET = 'tenancy-test-secret';
process.env.ADMIN_PASSWORD = 'tenant-a-admin-pass';
process.env.TEACHER_PASSWORD = 'tenant-a-teacher-pass';

const { createApp } = await import('../../server/src/app.ts');
const { seed } = await import('../../server/src/seed.ts');
const { db } = await import('../../server/src/db.ts');
const { createInstitution } = await import('../../server/src/models/Institution.ts');
const { runWithTenant } = await import('../../server/src/tenant.ts');
const { createUser, listUsers } = await import('../../server/src/models/User.ts');
const { hashPassword } = await import('../../server/src/utils/security.ts');
const { setSettings } = await import('../../server/src/models/Setting.ts');

seed();

const tenantB = await createInstitution({ name: 'مؤسسة الاختبار ب', slug: 'tenant-b' });
const tenantBUsers = runWithTenant(tenantB, () => {
  createUser({
    username: 'b_admin',
    full_name: 'مدير المؤسسة ب',
    role: 'lab_manager',
    password_hash: hashPassword('b-admin-pass'),
  });
  createUser({
    username: 'b_teacher',
    full_name: 'أستاذ المؤسسة ب',
    role: 'teacher',
    password_hash: hashPassword('b-teacher-pass'),
  });
  setSettings({
    'license.trial_started_at': new Date().toISOString(),
    'institution.name': 'مؤسسة الاختبار ب',
  });
  return listUsers();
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
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: response.status, data };
}

test('مؤسستان: لا يرى أحدهما بيانات الآخر ولا يدير مستخدميه', async () => {
  const loginA = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'tenant-a-admin-pass' },
  });
  assert.equal(loginA.status, 200);
  assert.equal(loginA.data.institution.slug, 'default');
  const tokenA = loginA.data.token as string;

  const loginB = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'b_admin', password: 'b-admin-pass', institution: 'tenant-b' },
  });
  assert.equal(loginB.status, 200);
  assert.equal(loginB.data.institution.id, tenantB.id);
  const tokenB = loginB.data.token as string;

  // 1) الجرد: صنف في A لا يظهر في B والعكس، والمعرّف المباشر يُرجع 404.
  const createdA = await call('/api/inventory', {
    method: 'POST',
    auth: tokenA,
    body: { code: 'TEN-A-001', name: 'صنف المؤسسة أ', category: 'apparatus', quantity: 4 },
  });
  assert.equal(createdA.status, 201);
  const itemA = createdA.data.item as { id: number };

  const listB = await call('/api/inventory', { auth: tokenB });
  assert.equal(listB.status, 200);
  assert.ok(
    !listB.data.items.some((item: { id: number }) => item.id === itemA.id),
    'جرد B يجب ألا يحتوي صنف A',
  );

  const readCross = await call(`/api/inventory/${itemA.id}`, { auth: tokenB });
  assert.equal(readCross.status, 404);

  const updateCross = await call(`/api/inventory/${itemA.id}`, {
    method: 'PUT',
    auth: tokenB,
    body: { code: 'TEN-A-001', name: 'محاولة تعديل', category: 'apparatus', quantity: 1 },
  });
  assert.equal(updateCross.status, 404);

  const deleteCross = await call(`/api/inventory/${itemA.id}`, { method: 'DELETE', auth: tokenB });
  assert.equal(deleteCross.status, 404);

  const createdB = await call('/api/inventory', {
    method: 'POST',
    auth: tokenB,
    body: { code: 'TEN-B-001', name: 'صنف المؤسسة ب', category: 'glassware', quantity: 2 },
  });
  assert.equal(createdB.status, 201);
  const itemB = createdB.data.item as { id: number };

  const listA = await call('/api/inventory', { auth: tokenA });
  assert.ok(
    !listA.data.items.some((item: { id: number }) => item.id === itemB.id),
    'جرد A يجب ألا يحتوي صنف B',
  );

  // 2) المستخدمون: كل مؤسسة ترى حساباتها فقط، وتعديل حساب الآخر 404.
  const usersA = await call('/api/auth/users', { auth: tokenA });
  const usersB = await call('/api/auth/users', { auth: tokenB });
  assert.equal(usersA.status, 200);
  assert.equal(usersB.status, 200);
  assert.ok(!usersA.data.users.some((user: { username: string }) => user.username === 'b_admin'));
  assert.deepEqual(
    usersB.data.users.map((user: { username: string }) => user.username).sort(),
    ['b_admin', 'b_teacher'],
  );

  const bAdmin = tenantBUsers.find((user) => user.username === 'b_admin');
  assert.ok(bAdmin);
  const editCross = await call(`/api/auth/users/${bAdmin.id}`, {
    method: 'PUT',
    auth: tokenA,
    body: { full_name: 'محاولة تعديل', role: 'teacher' },
  });
  assert.equal(editCross.status, 404);

  // 3) الإعدادات والهوية: لكل مؤسسة إعداداتها.
  const settingsA = await call('/api/settings', { auth: tokenA });
  const settingsB = await call('/api/settings', { auth: tokenB });
  assert.equal(settingsB.data.institution.name, 'مؤسسة الاختبار ب');
  assert.notEqual(settingsA.data.institution.name, 'مؤسسة الاختبار ب');

  // 4) رمز مؤسسة أخرى لا يفتح جلسة: معرّف مستخدم A مع مؤسسة B.
  const tokenForged = await call('/api/inventory', {
    auth: tokenB.replace(/.$/, tokenB.endsWith('a') ? 'b' : 'a'),
  });
  assert.equal(tokenForged.status, 401);
});
