import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-genie-roles-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-genie-roles-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'roles.sqlite');
process.env.APP_SECRET = 'test-secret';
process.env.ADMIN_PASSWORD = 'test-admin-pass';
process.env.TEACHER_PASSWORD = 'test-teacher-pass';

const { createApp } = await import('../../server/src/app.ts');
const { seed } = await import('../../server/src/seed.ts');
const { db } = await import('../../server/src/db.ts');
seed();
const { createUser } = await import('../../server/src/models/User.ts');
const { hashPassword } = await import('../../server/src/utils/security.ts');
createUser({ username: 'super_role', full_name: 'مدير منصة', role: 'super_admin', password_hash: hashPassword('pass1234') });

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

async function login(username: string, password: string): Promise<string> {
  const res = await call('/api/auth/login', { method: 'POST', auth: '', body: { username, password } });
  assert.equal(res.status, 200, `login failed for ${username}: ${res.data?.error}`);
  return res.data.token as string;
}

let adminToken = '';
let teacherToken = '';
let administrationToken = '';
let superAdminToken = '';

test('setup: login admin and create role users', async () => {
  adminToken = await login('admin', 'test-admin-pass');

  const t = await call('/api/auth/users', {
    method: 'POST', auth: adminToken,
    body: { username: 'teacher_role', full_name: 'أستاذ اختبار', role: 'teacher', password: 'pass1234' },
  });
  assert.equal(t.status, 201);

  const a = await call('/api/auth/users', {
    method: 'POST', auth: adminToken,
    body: { username: 'admin_role', full_name: 'إدارة اختبار', role: 'administration', password: 'pass1234' },
  });
  assert.equal(a.status, 201);

  // super_admin يُنشأ على مستوى المنصة، ولا يمكن لملحق المخبر إنشاؤه.
  const s = await call('/api/auth/users', {
    method: 'POST', auth: adminToken,
    body: { username: 'should_fail', full_name: 'حساب مخفي', role: 'super_admin', password: 'pass1234' },
  });
  assert.equal(s.status, 403);

  teacherToken = await login('teacher_role', 'pass1234');
  administrationToken = await login('admin_role', 'pass1234');
  superAdminToken = await login('super_role', 'pass1234');
});

test('teacher: read inventory allowed, write denied', async () => {
  assert.equal((await call('/api/inventory', { auth: teacherToken })).status, 200);
  const denied = await call('/api/inventory', { method: 'POST', auth: teacherToken, body: { code: 'X', name: 'ن', category: 'apparatus', quantity: 1 } });
  assert.equal(denied.status, 403);
});

test('teacher: audit read denied', async () => {
  assert.equal((await call('/api/settings/activity', { auth: teacherToken })).status, 403);
});

test('teacher: reports export allowed', async () => {
  const res = await call('/api/reports/late', { auth: teacherToken });
  assert.equal(res.status, 200);
});

test('administration: audit read allowed, inventory write denied', async () => {
  assert.equal((await call('/api/settings/activity', { auth: administrationToken })).status, 200);
  const denied = await call('/api/inventory', { method: 'POST', auth: administrationToken, body: { code: 'Y', name: 'ن', category: 'apparatus', quantity: 1 } });
  assert.equal(denied.status, 403);
});

test('administration: reports export allowed', async () => {
  assert.equal((await call('/api/reports/late', { auth: administrationToken })).status, 200);
});

test('lab_manager (admin): inventory write allowed', async () => {
  const res = await call('/api/inventory', { method: 'POST', auth: adminToken, body: { code: 'LM-001', name: 'صنف مدير', category: 'apparatus', quantity: 1 } });
  assert.equal(res.status, 201);
});

test('super_admin: settings write allowed', async () => {
  const res = await call('/api/settings/institution', { method: 'PUT', auth: superAdminToken, body: { name: 'مؤسسة سوبر' } });
  assert.equal(res.status, 200);
});

test('unauthenticated: 401 on protected write', async () => {
  const res = await call('/api/inventory', { method: 'POST', auth: '', body: { code: 'Z', name: 'ن', category: 'apparatus', quantity: 1 } });
  assert.equal(res.status, 401);
});
