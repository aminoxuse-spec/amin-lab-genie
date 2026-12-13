import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-super-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-super-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'super.sqlite');
process.env.APP_SECRET = 'super-secret';
process.env.ADMIN_PASSWORD = 'super-admin-pass';
process.env.TEACHER_PASSWORD = 'super-teacher-pass';

const { createApp } = await import('../../server/src/app.ts');
const { seed } = await import('../../server/src/seed.ts');
const { db } = await import('../../server/src/db.ts');
const { createUser } = await import('../../server/src/models/User.ts');
const { hashPassword } = await import('../../server/src/utils/security.ts');

seed();
createUser({
  username: 'platform',
  full_name: 'مدير المنصة',
  role: 'super_admin',
  password_hash: hashPassword('platform-pass'),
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

let platformToken = '';
let managerToken = '';

test('setup: login platform super_admin and lab_manager', async () => {
  const platform = await call('/api/auth/login', { method: 'POST', body: { username: 'platform', password: 'platform-pass' } });
  assert.equal(platform.status, 200);
  assert.equal(platform.data.user.role, 'super_admin');
  platformToken = platform.data.token;

  const manager = await call('/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'super-admin-pass' } });
  assert.equal(manager.status, 200);
  managerToken = manager.data.token;
});

test('super_admin ينشئ مؤسسة مع مديرها الأول', async () => {
  const created = await call('/api/admin/institutions', {
    method: 'POST',
    auth: platformToken,
    body: {
      name: 'مؤسسة سحابية',
      slug: 'cloud-school',
      plan: 'trial',
      admin_username: 'cloud_admin',
      admin_password: 'cloud-admin-pass',
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.institution.slug, 'cloud-school');

  const list = await call('/api/admin/institutions', { auth: platformToken });
  assert.equal(list.status, 200);
  assert.ok(list.data.institutions.some((row: any) => row.slug === 'cloud-school'));

  const login = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'cloud_admin', password: 'cloud-admin-pass', institution: 'cloud-school' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.role, 'lab_manager');
});

test('lab_manager لا يدخل مسارات إشراف المنصة', async () => {
  const response = await call('/api/admin/institutions', { auth: managerToken });
  assert.equal(response.status, 403);
});

test('lab_manager لا يمنح دور super_admin ولا يعدّل حسابه', async () => {
  const create = await call('/api/auth/users', {
    method: 'POST',
    auth: managerToken,
    body: { username: 'sneaky', full_name: 'حساب مخفي', role: 'super_admin', password: 'sneaky-pass-12' },
  });
  assert.equal(create.status, 403);

  const update = await call('/api/auth/users/3', {
    method: 'PUT',
    auth: managerToken,
    body: { full_name: 'مدير المنصة', role: 'teacher' },
  });
  assert.equal(update.status, 403);
});

test('تعطيل المؤسسة يمنع الدخول إليها', async () => {
  const list = await call('/api/admin/institutions', { auth: platformToken });
  const target = list.data.institutions.find((row: any) => row.slug === 'cloud-school');
  const disabled = await call(`/api/admin/institutions/${target.id}/disable`, { method: 'POST', auth: platformToken });
  assert.equal(disabled.status, 200);

  const login = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'cloud_admin', password: 'cloud-admin-pass', institution: 'cloud-school' },
  });
  assert.equal(login.status, 401);
});
