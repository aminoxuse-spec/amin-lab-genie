import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'amin-lab-indexes-'));
process.env.DATA_DIR = dataDir;
process.env.DB_PATH = join(dataDir, 'indexes.sqlite');
process.env.APP_SECRET = 'indexes-secret';

const { db } = await import('../../server/src/db.ts');

test.after(() => {
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
});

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

test('كل فهرس على جدول بيانات يبدأ بـtenant_id', () => {
  for (const table of TENANT_TABLES) {
    const indexes = db.prepare(`PRAGMA index_list(${table})`).all() as { name: string }[];
    for (const index of indexes) {
      const columns = db.prepare(`PRAGMA index_info(${index.name})`).all() as { name: string }[];
      assert.equal(columns[0]?.name, 'tenant_id', `${table}.${index.name} يجب أن يبدأ بـtenant_id`);
    }
  }
});

test('المفتاح الفريد لمرادفات الوسائل مركّب مع المؤسسة', () => {
  const columns = db.prepare('PRAGMA index_info(idx_aliases_item)').all() as { name: string }[];
  assert.deepEqual(columns.map((column) => column.name), ['tenant_id', 'inventory_id']);
});
