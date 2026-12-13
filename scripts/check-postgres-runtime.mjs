import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const dir = mkdtempSync(join(tmpdir(), 'amin-pg-runtime-'));
const port = await new Promise((resolve) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});

// مع DATABASE_URL نختبر خادم Postgres حقيقياً (مثل خدمة CI). وإلا نبدأ PGlite محلياً.
let pg = null;
let pgServer = null;
let databaseUrl = (process.env.DATABASE_URL ?? '').trim();
if (databaseUrl) {
  console.log('using external Postgres');
} else {
  pg = await PGlite.create({ dataDir: join(dir, 'pg'), extensions: { pgcrypto } });
  pgServer = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port, maxConnections: 5 });
  await pgServer.start();
  console.log('pglite ready on', port);
  databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
}
const appPort = 3107;
const child = spawn(process.execPath, ['server/dist/index.js'], {
  env: {
    ...process.env,
    DATABASE_URL: databaseUrl,
    PORT: String(appPort),
    HOST: '127.0.0.1',
    NODE_ENV: 'test',
    DATA_DIR: dir,
    BACKUP_DIR: join(dir, 'backups'),
    AMIN_LAB_VAULT_DIR: join(dir, 'vault'),
    APP_SECRET: 'runtime-check-secret-0123456789abcdef',
    ADMIN_PASSWORD: 'AdminPass123!',
    TEACHER_PASSWORD: 'TeacherPass123!',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let appLog = '';
child.stdout.on('data', (d) => (appLog += d));
child.stderr.on('data', (d) => (appLog += d));

const base = `http://127.0.0.1:${appPort}`;
async function waitHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function call(path, options = {}) {
  const headers = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(base + path, {
    method: options.method || 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

const results = [];
function check(name, ok, extra) {
  results.push({ name, ok, extra });
  console.log(ok ? 'PASS' : 'FAIL', name, extra ?? '');
}

try {
  const healthy = await waitHealth();
  check('app boots on PostgreSQL', healthy, healthy ? '' : appLog.slice(-800));

  const login = await call('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'AdminPass123!' },
  });
  check('login', login.status === 200, login.status === 200 ? login.data.user.role : JSON.stringify(login.data));
  const token = login.data.token;

  const inv = await call('/api/inventory', { token });
  check('inventory seeded', inv.status === 200 && Array.isArray(inv.data.items) && inv.data.items.length >= 1,
    inv.status === 200 ? `items=${inv.data.items.length}` : JSON.stringify(inv.data));

  const created = await call('/api/inventory', {
    method: 'POST',
    token,
    body: { code: 'PG-1', name: 'صنف تجريبي', category: 'apparatus', quantity: 5, unit: 'قطعة' },
  });
  check('create item', created.status === 200 || created.status === 201, created.status);

  const borrowed = await call('/api/borrowing', {
    method: 'POST',
    token,
    body: {
      teacher_id: login.data.user.id,
      class_name: '3م4',
      subject: 'علوم فيزيائية',
      session_date: new Date().toISOString().slice(0, 10),
      start_time: '09:00',
      end_time: '10:00',
      items: [{ inventory_id: inv.data.items[0].id, quantity: 1 }],
    },
  });
  check('create borrowing', borrowed.status === 200 || borrowed.status === 201, borrowed.status + ' ' + JSON.stringify(borrowed.data).slice(0, 200));

  const qc = await call('/api/qc/analysis', { token });
  check('qc analysis', qc.status === 200, qc.status);

  const today = new Date().toISOString().slice(0, 10);
  const daily = await call(`/api/reports/daily?date=${today}`, { token });
  check('reports daily', daily.status === 200, daily.status);

  const activity = await call('/api/settings/activity', { token });
  check('audit has rows', activity.status === 200 && JSON.stringify(activity.data).includes('POST /api/inventory'), activity.status);

  const logoutAll = await call('/api/auth/logout-all', { method: 'POST', token });
  const stale = await call('/api/auth/me', { token });
  check('revoke sessions', logoutAll.status === 200 && stale.status === 401, `${logoutAll.status}/${stale.status}`);
} catch (error) {
  console.log('ERROR', error);
} finally {
  child.kill();
  if (pgServer) await pgServer.stop().catch(() => {});
  if (pg) await pg.close().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `FAILED ${failed.length}/${results.length}` : `ALL ${results.length} PASSED`);
if (failed.length) console.log(appLog.slice(-2000));
process.exit(failed.length ? 1 : 0);
