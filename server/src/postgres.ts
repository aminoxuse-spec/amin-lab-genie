import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { Pool as PgPool } from 'pg';

export type PgParam = string | number | boolean | null | Date | Buffer;

/**
 * يحوّل علامات `?` إلى `$1..$n` لـPostgres.
 * يتجاهل العلامات داخل النصوص والمعرّفات المزدوجة والتعليقات.
 */
export function toPostgresSql(sql: string): string {
  let out = '';
  let index = 0;
  let number = 0;
  let quote = '';

  while (index < sql.length) {
    const char = sql[index];

    if (quote) {
      out += char;
      if (char === quote) {
        if (sql[index + 1] === quote) {
          out += sql[index + 1];
          index += 2;
          continue;
        }
        quote = '';
      }
      index += 1;
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      out += char;
      index += 1;
      continue;
    }

    if (char === '-' && sql[index + 1] === '-') {
      const end = sql.indexOf('\n', index);
      if (end === -1) {
        out += sql.slice(index);
        break;
      }
      out += sql.slice(index, end + 1);
      index = end + 1;
      continue;
    }

    if (char === '?') {
      number += 1;
      out += `$${number}`;
      index += 1;
      continue;
    }

    out += char;
    index += 1;
  }

  return out;
}

type Runner = Pick<Pool | PoolClient, 'query'>;

type Helpers = {
  all<T>(sql: string, params?: PgParam[]): Promise<T[]>;
  one<T>(sql: string, params?: PgParam[]): Promise<T | undefined>;
  run(sql: string, params?: PgParam[]): Promise<{ changes: number }>;
};

function helpers(runner: Runner): Helpers {
  return {
    async all<T>(sql: string, params: PgParam[] = []): Promise<T[]> {
      const result = await runner.query<QueryResultRow>(toPostgresSql(sql), params);
      return result.rows as T[];
    },
    async one<T>(sql: string, params: PgParam[] = []): Promise<T | undefined> {
      const result = await runner.query<QueryResultRow>(toPostgresSql(sql), params);
      return result.rows[0] as T | undefined;
    },
    async run(sql: string, params: PgParam[] = []) {
      const result = await runner.query(toPostgresSql(sql), params);
      return { changes: result.rowCount ?? 0 };
    },
  };
}

export type PostgresAdapter = Helpers & {
  /**
   * معاملة واحدة. عند تمرير `tenantId` تُضبط `app.tenant_id` محلياً
   * فتعمل سياسات RLS داخل المعاملة.
   */
  transaction<T>(tenantId: string | null, fn: (tx: Helpers) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

/** طبقة الوصول غير المتزامنة فوق pg — بداية المرحلة 4b. */
export function createPostgresAdapter(options: { connectionString?: string; pool?: Pool } = {}): PostgresAdapter {
  const pool = options.pool ?? new PgPool({ connectionString: options.connectionString, max: 10 });
  const ownPool = !options.pool;

  return {
    ...helpers(pool),
    async transaction<T>(tenantId: string | null, fn: (tx: Helpers) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (tenantId) await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
        const result = await fn(helpers(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      if (ownPool) await pool.end();
    },
  };
}
