import { DATABASE_URL } from './config.ts';
import { PG_MODE, allRows, oneRow } from './db.ts';
import { toPostgresDialect, toPostgresSql } from './postgres.ts';

export type SqlParam = string | number | null;

/**
 * واجهة غير متزامنة لقاعدة البيانات. في وضع Postgres تستخدم مجمع اتصالات
 * حقيقياً فلا تحجب الخيط الرئيسي، وفي وضع SQLite تغلّف الدوال المتزامنة.
 * المسارات الجديدة تُفضّلها؛ الطبقة القديمة ما زالت متزامنة.
 */
let poolPromise: Promise<import('pg').Pool> | null = null;

async function pool(): Promise<import('pg').Pool> {
  if (!poolPromise) {
    poolPromise = import('pg').then((module) => {
      const Pool = (module as unknown as {
        Pool: new (options: { connectionString: string; max?: number }) => import('pg').Pool;
      }).Pool;
      return new Pool({ connectionString: DATABASE_URL, max: 10 });
    });
  }
  return poolPromise;
}

export async function transactionAsync<T>(fn: () => Promise<T>): Promise<T> {
  if (!PG_MODE) {
    // SQLite متزامن: نفتح المعاملة مباشرة، والدوال غير المتزامنة تنتهي فوراً.
    const { db } = await import('./db.ts');
    db.exec('BEGIN');
    try {
      const value = await fn();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const client = await pool();
  await client.query('BEGIN');
  try {
    const value = await fn();
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function query<T>(sql: string, params: SqlParam[]): Promise<{ rows: T[]; rowCount: number }> {
  const client = await pool();
  const result = await client.query(toPostgresSql(toPostgresDialect(sql)), params);
  return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
}

export async function allRowsAsync<T>(sql: string, ...params: SqlParam[]): Promise<T[]> {
  if (!PG_MODE) return allRows<T>(sql, ...params);
  return (await query<T>(sql, params)).rows;
}

export async function oneRowAsync<T>(sql: string, ...params: SqlParam[]): Promise<T | undefined> {
  if (!PG_MODE) return oneRow<T>(sql, ...params);
  return (await query<T>(sql, params)).rows[0];
}

export async function runAsync(sql: string, ...params: SqlParam[]): Promise<{ changes: number; lastInsertRowid: number }> {
  if (!PG_MODE) {
    // نستعمل الدوال المتزامنة كما هي في وضع SQLite.
    const { run } = await import('./db.ts');
    return run(sql, ...params);
  }
  let text = toPostgresDialect(sql);
  const isInsert = /^\s*INSERT\s/i.test(text);
  const hasIdColumn = !/INSERT\s+INTO\s+(app_settings|schema_migrations)\b/i.test(text);
  if (isInsert && hasIdColumn && !/RETURNING\s/i.test(text)) text += ' RETURNING id';
  const result = await query<{ id?: number | string }>(text, params);
  return { changes: result.rowCount, lastInsertRowid: result.rows[0]?.id !== undefined ? Number(result.rows[0].id) : 0 };
}
