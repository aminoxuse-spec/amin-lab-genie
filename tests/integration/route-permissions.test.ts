import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-perms-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-perms-vault-'));
process.env.DATA_DIR = dataDir;
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.DB_PATH = join(dataDir, 'perms.sqlite');
process.env.APP_SECRET = 'route-permissions-secret';
process.env.ADMIN_PASSWORD = 'perms-admin-pass';
process.env.TEACHER_PASSWORD = 'perms-teacher-pass';

const { createApp } = await import('../../server/src/app.ts');
const { seed } = await import('../../server/src/seed.ts');
const { db } = await import('../../server/src/db.ts');
const { rolePermissions } = await import('../../server/src/utils/security.ts');

seed();
const server = createApp().listen(0, '127.0.0.1');
await new Promise<void>((resolve) => server.once('listening', () => resolve()));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

test.after(() => {
  server.close();
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(vaultDir, { recursive: true, force: true });
});

const BASE_PATHS: Record<string, string> = {
  auth: '/api/auth',
  admin: '/api/admin',
  appUpdate: '/api/app',
  import: '/api/import',
  borrowing: '/api/borrowing',
  experiments: '/api/experiments',
  settings: '/api/settings',
  requests: '/api/requests',
  qc: '/api/qc',
  schedule: '/api/schedule',
  inventory: '/api/inventory',
};

type Route = {
  file: string;
  method: string;
  path: string;
  permissions: string[];
  roles: string[];
};

/** يقرأ ملفات المسارات ويستخرج كل مسار يغيّر البيانات مع حرّاسه. */
function collectRoutes(): Route[] {
  const dir = 'server/src/routes';
  const routes: Route[] = [];
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.ts'))) {
    const file = name.replace(/\.ts$/, '');
    const basePath = BASE_PATHS[file];
    if (!basePath) continue;
    const source = readFileSync(join(dir, name), 'utf8');
    const pattern = /router\.(post|put|delete|patch)\(\s*'([^']*)'/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source))) {
      const rest = source.slice(match.index + match[0].length);
      const next = rest.search(/router\.(get|post|put|delete|patch|use)\(/);
      const chunk = next === -1 ? rest : rest.slice(0, next);
      const permissions = [...chunk.matchAll(/requirePermission\(\s*'([^']+)'/g)].map((row) => row[1]);
      const roles = [...chunk.matchAll(/requireRole\(\s*([^)]+)\)/g)].flatMap((row) =>
        [...row[1].matchAll(/'([^']+)'/g)].map((role) => role[1]),
      );
      routes.push({
        file,
        method: match[1].toUpperCase(),
        path: basePath + match[2],
        permissions: [...new Set(permissions)],
        roles: [...new Set(roles)],
      });
    }
  }
  return routes;
}

test('كل مسار يغيّر البيانات ويمنع دور الأستاذ يرجع 403', async () => {
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'teacher', password: 'perms-teacher-pass' }),
  });
  assert.equal(login.status, 200);
  const token = ((await login.json()) as { token: string }).token;

  const teacherPerms = new Set(rolePermissions('teacher'));
  const routes = collectRoutes();
  assert.ok(routes.length >= 20, `عدد المسارات المكتشفة قليل: ${routes.length}`);

  const mustDeny = routes.filter((route) => {
    if (route.path === '/api/auth/logout-all') return false;
    if (route.permissions.length && route.permissions.some((permission) => !teacherPerms.has(permission as never))) {
      return true;
    }
    return route.roles.length > 0 && !route.roles.includes('teacher');
  });
  assert.ok(mustDeny.length >= 10, `عدد المسارات المحمية قليل: ${mustDeny.length}`);

  const failures: string[] = [];
  for (const route of mustDeny) {
    const path = route.path.replace(/:[A-Za-z_]+/g, '1');
    const response = await fetch(base + path, {
      method: route.method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: route.method === 'GET' ? undefined : '{}',
    });
    if (response.status !== 403) failures.push(`${route.method} ${route.path} → ${response.status}`);
  }

  assert.deepEqual(failures, [], `مسارات لم تُمنع: ${failures.join('، ')}`);
});
