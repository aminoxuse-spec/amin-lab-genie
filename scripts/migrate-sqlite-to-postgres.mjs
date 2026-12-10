import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import process from 'node:process';

const sqlitePath = process.argv[2] || process.env.DB_PATH || './data/dev/amin-lab-dev.sqlite';
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('DATABASE_URL is required (e.g. postgresql://user:pass@host:5432/db)');
  process.exit(1);
}
if (!existsSync(sqlitePath)) {
  console.error(`SQLite file not found: ${sqlitePath}`);
  process.exit(1);
}

let pg;
try {
  pg = await import('pg');
} catch {
  console.error('Missing dependency "pg". Run: npm install pg');
  process.exit(1);
}

const { Pool } = pg.default || pg;
const pool = new Pool({ connectionString: databaseUrl });
const sqlite = new DatabaseSync(sqlitePath);

const tables = [
  'institutions',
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

function rowsOf(table) {
  try {
    return sqlite.prepare(`SELECT * FROM ${table}`).all();
  } catch (err) {
    console.warn(`skip ${table}: ${err.message}`);
    return [];
  }
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const table of tables) {
      const rows = rowsOf(table);
      if (!rows.length) {
        console.log(`${table}: 0 rows`);
        continue;
      }
      const columns = Object.keys(rows[0]);
      const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
      const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
      let n = 0;
      for (const row of rows) {
        const values = columns.map((c) => row[c]);
        await client.query(sql, values);
        n++;
      }
      // نُعيد تسلسل SERIAL بعد إدخال معرّفات صريحة، وإلا فشلت أول إضافة جديدة.
      // (institutions مفتاحها UUID فلا تسلسل لها.)
      const sequence = columns.includes('id')
        ? await client.query('SELECT pg_get_serial_sequence($1, \'id\') AS seq', [table])
        : { rows: [{ seq: null }] };
      if (sequence.rows[0]?.seq) {
        await client.query(
          `SELECT setval($1::text, GREATEST((SELECT COALESCE(MAX(id), 1) FROM ${table}), 1))`,
          [sequence.rows[0].seq],
        );
      }
      console.log(`${table}: ${n} rows`);
    }
    await client.query('COMMIT');
    console.log('Migration complete.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
    sqlite.close();
  }
}

main();