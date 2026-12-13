/**
 * فحص Postgres داخل CI: ينشئ SQLite ببيانات البذور، يطبّق مخطط Postgres على PGlite،
 * يشغّل سكربت الترحيل، ثم يقارن أعداد الصفوف ويتحقق من فهارس tenant-first.
 *
 *   npm run check:pg
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-pg-check-'));
const vaultDir = mkdtempSync(join(tmpdir(), 'amin-lab-pg-vault-'));

process.env.DATA_DIR = dataDir;
process.env.DB_PATH = join(dataDir, 'seed.sqlite');
process.env.BACKUP_DIR = join(dataDir, 'backups');
process.env.AMIN_LAB_VAULT_DIR = vaultDir;
process.env.APP_SECRET = 'ci-pg-check-secret';
process.env.ADMIN_PASSWORD = 'ci-admin-pass';
process.env.TEACHER_PASSWORD = 'ci-teacher-pass';

const TENANT_TABLES = [
  'users',
  'lab_rooms',
  'inventory',
  'borrowing_sessions',
  'borrowing_items',
  'material_requests',
  'material_request_items',
  'schedules',
  'qc_checks',
  'experiments',
  'stock_movements',
  'activity_log',
  'item_aliases',
  'app_settings',
];
const TABLES = ['institutions', ...TENANT_TABLES];

function fail(message) {
  console.error(`✗ ${message}`);
  process.exitCode = 1;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

const { seed } = await import('../server/src/seed.ts');
const { allRows, db } = await import('../server/src/db.ts');

seed();

const pg = await PGlite.create({ dataDir: join(dataDir, 'pg'), extensions: { pgcrypto } });
await pg.exec(readFileSync('server/src/schema.postgres.sql', 'utf8'));

const port = await freePort();
const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port, maxConnections: 5 });
await server.start();
const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;

try {
  const migration = spawnSync(process.execPath, ['scripts/migrate-sqlite-to-postgres.mjs'], {
    env: { ...process.env, DATABASE_URL: databaseUrl, DB_PATH: process.env.DB_PATH },
    encoding: 'utf8',
  });
  if (migration.status !== 0) {
    fail(`ترحيل SQLite→Postgres فشل:\n${migration.stdout}\n${migration.stderr}`);
  } else {
    console.log('✓ الترحيل اكتمل');
  }

  for (const table of TABLES) {
    const sqliteCount = Number(allRows(`SELECT COUNT(*) AS n FROM ${table}`)[0].n);
    const result = await pg.query(`SELECT COUNT(*)::int AS n FROM ${table}`);
    const pgCount = Number(result.rows[0].n);
    if (sqliteCount !== pgCount) fail(`${table}: SQLite=${sqliteCount} Postgres=${pgCount}`);
  }
  if (!process.exitCode) console.log(`✓ أعداد الصفوف مطابقة في ${TABLES.length} جدولاً`);

  const indexes = await pg.query(
    "SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'",
  );
  let badIndexes = 0;
  for (const row of indexes.rows) {
    if (!TENANT_TABLES.includes(row.tablename) || row.indexname.endsWith('_pkey')) continue;
    const columns = row.indexdef
      .slice(row.indexdef.indexOf('(') + 1, row.indexdef.lastIndexOf(')'))
      .split(',')
      .map((column) => column.trim());
    if (columns[0] !== 'tenant_id') {
      badIndexes += 1;
      fail(`الفهرس ${row.tablename}.${row.indexname} لا يبدأ بـtenant_id`);
    }
  }
  if (badIndexes === 0) console.log('✓ كل فهارس البيانات تبدأ بـtenant_id');

  const inserted = await pg.query(
    `INSERT INTO inventory (tenant_id, code, name, category, quantity, available_quantity)
     VALUES ('00000000-0000-0000-0000-000000000001', 'CI-SEQ', 'x', 'apparatus', 1, 1) RETURNING id`,
  );
  if (Number(inserted.rows[0].id) <= 0) fail('تسلسل SERIAL لم يُضبط بعد الترحيل');
  await pg.exec('DELETE FROM inventory WHERE code = \'CI-SEQ\'');
} finally {
  await server.stop().catch(() => {});
  await pg.close().catch(() => {});
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(vaultDir, { recursive: true, force: true });
}

if (!process.exitCode) console.log('✓ فحص Postgres نجح');
