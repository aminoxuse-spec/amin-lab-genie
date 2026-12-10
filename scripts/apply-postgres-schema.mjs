/**
 * يطبّق server/src/schema.postgres.sql على قاعدة Postgres.
 *   DATABASE_URL=postgresql://... npm run db:schema:pg
 * آمن لإعادة التشغيل (كل الجداول والفهارس IF NOT EXISTS).
 */
import { readFileSync } from 'node:fs';
import process from 'node:process';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is required (e.g. postgresql://postgres:postgres@127.0.0.1:5433/postgres)');
  process.exit(1);
}

const { default: pg } = await import('pg');
const client = new pg.Client({ connectionString: databaseUrl });

try {
  await client.connect();
  const sql = readFileSync('server/src/schema.postgres.sql', 'utf8');
  await client.query(sql);
  console.log('Postgres schema applied.');
} catch (error) {
  console.error('Schema failed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
