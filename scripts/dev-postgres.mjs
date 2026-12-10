/**
 * Postgres تطوير محلي بلا Docker أو psql.
 * يشغّل PGlite (محرك PostgreSQL داخل WASM) ويقدّم بروتوكول Postgres على TCP،
 * فيتصل به `pg` وأي أداة عادية عبر DATABASE_URL.
 *
 *   npm run db:dev:local
 *   postgresql://postgres:postgres@127.0.0.1:5433/postgres
 */
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const dataDir = process.env.PG_DATA_DIR || 'data/dev/pg';
const host = process.env.PG_HOST || '127.0.0.1';
const port = Number(process.env.PG_PORT || 5433);

mkdirSync(dataDir, { recursive: true });

const db = await PGlite.create({ dataDir, extensions: { pgcrypto } });
const server = new PGLiteSocketServer({ db, port, host, maxConnections: 10 });
await server.start();

console.log(`dev Postgres جاهز: postgresql://postgres:postgres@${host}:${port}/postgres`);
console.log(`البيانات: ${dataDir}`);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('إيقاف dev Postgres…');
  await server.stop().catch(() => {});
  await db.close().catch(() => {});
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
