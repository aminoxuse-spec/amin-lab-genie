# PostgreSQL Migration (Phase 4)

Status: **schema + migration script delivered; app still runs on SQLite.** Switching the runtime to Postgres requires an async database adapter (Phase 4b) because `pg` is asynchronous whereas the current `db.ts` exports are synchronous.

## What is delivered

- `server/src/schema.postgres.sql` — full Postgres DDL mirroring the SQLite schema, with `tenant_id UUID` on every data table, composite unique keys, FKs, indexes, and Row-Level Security policies keyed on `current_setting('app.tenant_id')`.
- `scripts/migrate-sqlite-to-postgres.mjs` — one-shot data copy from a SQLite file to Postgres (`npm run db:migrate:pg`), FK-safe table order, idempotent (`ON CONFLICT DO NOTHING`).
- `pg` dependency added to `package.json`.

## Environment

- `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres` للنسخة المحلية الجديدة.
- `DATABASE_URL=postgresql://aminlab:aminlab_dev_only@127.0.0.1:5433/aminlab_dev` عند استخدام `docker-compose.dev.yml`.
- `DB_PATH` still points at the SQLite file used as the migration source.

## Steps (no Docker needed)

1. Start Postgres: `npm run db:dev:local` — يشغّل PGlite (PostgreSQL داخل WASM) على `127.0.0.1:5433` مع تخزين في `data/dev/pg`. لا يحتاج Docker أو psql أو صلاحيات مدير.
   - البديل عند توفر Docker: `npm run db:dev:up`.
2. Apply schema: `DATABASE_URL=... npm run db:schema:pg` (أو `psql "$DATABASE_URL" -f server/src/schema.postgres.sql`).
3. Migrate data: `DB_PATH=./data/dev/amin-lab-dev.sqlite DATABASE_URL=... npm run db:migrate:pg` — السكربت يعيد ضبط تسلسلات SERIAL بعد الإدخال بمعرّفات صريحة.
4. Verify row counts per table and run the test suite against Postgres.

## Verified locally (2026-12-10)

- Schema applied on PGlite 0.6.3 (PostgreSQL 19 WASM), including RLS policies.
- All 15 tables copied from the dev SQLite file; row counts match exactly.
- First new insert after the copy received id 15, so the `inventory_id_seq` reset works.
- PGlite is for development only: one process, WASM, and no background workers. Production stays on a managed Postgres (Neon).

## Remaining (Phase 4b) — not done

- Replace `server/src/db.ts` (sync `node:sqlite`) with an async adapter over `pg` exposing the same `allRows`/`oneRow`/`run`/`transaction` helpers. This touches every model and controller because they call these helpers synchronously; either (a) make all model functions `async` and `await` at call sites, or (b) use a sync Postgres driver. Option (a) is the recommended path.
- Per-request tenant context must issue `SET app.tenant_id = '<uuid>'` on the pooled connection (or use RLS via a transaction wrapper) so the policies in `schema.postgres.sql` enforce isolation at the DB layer.
- SQLite-specific pragmas/migrations (`ensureColumn`, table rebuilds) are no longer needed; Postgres uses the schema file + versioned migrations.
- Update `tests/integration/*` to point at Postgres when `DATABASE_URL` is set (keep SQLite as the default for the unit/integration suite).

## Blocker

Docker and psql are not installed on the office computer. The local PGlite runner closes that gap for development; a managed Postgres (Neon EU) is still required to validate before cutover.