import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-admin-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-admin-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'admin.sqlite');
process.env.APP_SECRET = 'admin-dash-secret';
process.env.ADMIN_PASSWORD = 'admin-dash-pass';
process.env.TEACHER_PASSWORD = 'admin-dash-teacher-pass';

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
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: response.status, data };
}

let platformToken = '';
let managerToken = '';

test('setup: دخول مدير المنصة ومدير المختبر', async () => {
  const platform = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'platform', password: 'platform-pass' },
  });
  assert.equal(platform.status, 200);
  platformToken = platform.data.token;

  const manager = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin-dash-pass' },
  });
  assert.equal(manager.status, 200);
  managerToken = manager.data.token;
});

test('إحصاءات المنصة متاحة للمدير العام فقط', async () => {
  const stats = await call('/api/admin/stats', { auth: platformToken });
  assert.equal(stats.status, 200);
  assert.ok(stats.data.stats.institutions.total >= 1);
  assert.ok(stats.data.stats.users.teachers >= 1);
  assert.equal(typeof stats.data.stats.borrowing.total, 'number');
  assert.equal(typeof stats.data.stats.requests.total, 'number');

  const denied = await call('/api/admin/stats', { auth: managerToken });
  assert.equal(denied.status, 403);
});

test('إنشاء مؤسسة يزيد العدد في الإحصاءات', async () => {
  const before = await call('/api/admin/stats', { auth: platformToken });
  const created = await call('/api/admin/institutions', {
    method: 'POST',
    auth: platformToken,
    body: { name: 'مؤسسة لوحة', slug: 'dash-school', plan: 'pro' },
  });
  assert.equal(created.status, 201);

  const after = await call('/api/admin/stats', { auth: platformToken });
  assert.equal(after.data.stats.institutions.total, before.data.stats.institutions.total + 1);
  assert.equal(after.data.stats.institutions.paid, before.data.stats.institutions.paid + 1);
});

test('سجل التدقيق يسجل إنشاء مؤسسة مرة واحدة', async () => {
  const activity = await call('/api/settings/activity', { auth: managerToken });
  assert.equal(activity.status, 200);
  const rows = activity.data.activity || activity.data.entries || [];
  const actions = rows.map((row: any) => row.action);
  // السطر العربي من المتحكم، بلا سطر HTTP مكرر من الميدلوير.
  assert.equal(actions.filter((action: string) => action === 'إنشاء مؤسسة').length, 1);
  assert.equal(actions.filter((action: string) => action === 'POST /api/admin/institutions').length, 0);
});

test('محاولة دخول فاشلة تُسجَّل في سجل التدقيق', async () => {
  const failed = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'wrong-password' },
  });
  assert.equal(failed.status, 401);

  const activity = await call('/api/settings/activity', { auth: managerToken });
  assert.equal(activity.status, 200);
  const rows = activity.data.activity || activity.data.entries || [];
  const entry = rows.find((row: any) => row.action === 'دخول فاشل');
  assert.ok(entry, 'لا يوجد سجل لدخول فاشل');
  assert.match(String(entry.details), /admin/);
});

test('المدير يبطل جلسات مستخدم آخر', async () => {
  const created = await call('/api/auth/users', {
    method: 'POST',
    auth: managerToken,
    body: { username: 'revoke_target', full_name: 'حساب للإبطال', role: 'teacher', password: 'target-pass-12' },
  });
  assert.ok(created.status === 200 || created.status === 201);

  const login = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'revoke_target', password: 'target-pass-12' },
  });
  assert.equal(login.status, 200);
  const targetToken = login.data.token;

  const revoked = await call(`/api/auth/users/${created.data.user.id}/revoke`, {
    method: 'POST',
    auth: managerToken,
  });
  assert.equal(revoked.status, 200);

  const stale = await call('/api/auth/me', { auth: targetToken });
  assert.equal(stale.status, 401);
});

test('خمس محاولات فاشلة تقفل الحساب مؤقتاً', async () => {
  const created = await call('/api/auth/users', {
    method: 'POST',
    auth: managerToken,
    body: { username: 'lockme', full_name: 'حساب القفل', role: 'teacher', password: 'lock-pass-12' },
  });
  assert.ok(created.status === 200 || created.status === 201);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const failed = await call('/api/auth/login', {
      method: 'POST',
      body: { username: 'lockme', password: 'wrong-pass' },
    });
    assert.equal(failed.status, 401);
  }

  const locked = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'lockme', password: 'lock-pass-12' },
  });
  assert.equal(locked.status, 429);
});

test('إبطال الجلسات يوقف الرمز القديم ويسمح بدخول جديد', async () => {
  const me = await call('/api/auth/me', { auth: managerToken });
  assert.equal(me.status, 200);

  const revoked = await call('/api/auth/logout-all', { method: 'POST', auth: managerToken });
  assert.equal(revoked.status, 200);

  const stale = await call('/api/auth/me', { auth: managerToken });
  assert.equal(stale.status, 401);

  const again = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin-dash-pass' },
  });
  assert.equal(again.status, 200);
  assert.notEqual(again.data.token, managerToken);
  const fresh = await call('/api/auth/me', { auth: again.data.token });
  assert.equal(fresh.status, 200);
});
