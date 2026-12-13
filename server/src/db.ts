import { DATABASE_URL } from './config.ts';
import { logger } from './utils/logger.ts';
import { createPgImpl } from './pg-sync.ts';

export type SqlParam = string | number | null;

/** الحد الأدنى الذي تحتاجه النماذج من مقبض القاعدة (SQLite أو Postgres). */
export type DbHandle = {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: SqlParam[]): unknown[];
    get(...params: SqlParam[]): unknown;
    run(...params: SqlParam[]): { changes: number; lastInsertRowid: number };
  };
  close(): void;
};

type Impl = {
  db: DbHandle;
  allRows<T>(sql: string, ...params: SqlParam[]): T[];
  oneRow<T>(sql: string, ...params: SqlParam[]): T | undefined;
  run(sql: string, ...params: SqlParam[]): { changes: number; lastInsertRowid: number };
  transaction<T>(fn: () => T): T;
};

/**
 * اختيار محرّك القاعدة عند الإقلاع:
 * - DATABASE_URL مضبوط → PostgreSQL (جسر متزامن إلى Worker).
 * - وإلا → SQLite المدمج كما كان.
 */
export const PG_MODE = Boolean(DATABASE_URL);

let impl: Impl;
if (PG_MODE) {
  logger.info('قاعدة البيانات: PostgreSQL');
  try {
    impl = createPgImpl(DATABASE_URL) as Impl;
  } catch (error) {
    logger.error('تعذّر الاتصال بقاعدة البيانات. تحقق من DATABASE_URL ومن تشغيل الخادم.', {
      message: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }
} else {
  impl = (await import('./db-sqlite.ts')) as unknown as Impl;
}

export const db: DbHandle = impl.db;
export const allRows = impl.allRows;
export const oneRow = impl.oneRow;
export const run = impl.run;
export const transaction = impl.transaction;

/** يتحقق من الوصول إلى القاعدة قبل فتح المنفذ. يرمي خطأً برسالة واضحة عند الفشل. */
export function checkDatabase(): void {
  oneRow<{ ok: number }>('SELECT 1 AS ok');
}
