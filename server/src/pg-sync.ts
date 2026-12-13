import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { toPostgresSql, toPostgresDialect } from './postgres.ts';

export type SqlParam = string | number | null;

type Request = { id: number; sql: string; params: SqlParam[]; exec?: boolean };
type Response = { ok: boolean; rows?: Record<string, unknown>[]; rowCount?: number; error?: string };

const BUFFER_BYTES = 4 * 1024 * 1024;
// مهلة قصيرة: فشل القاعدة يجب أن يظهر بسرعة بدل تجميد الطلب.
const TIMEOUT_MS = 10000;

/**
 * جسر متزامن إلى Postgres: يرسل الاستعلام إلى Worker وينتظر النتيجة بـAtomics.
 * المتصفح… أقصد الخادم ينفّذ طلباته واحداً بعد الآخر، والاتصال واحد، لذا
 * تبقى المعاملات (BEGIN/COMMIT) على نفس الجلسة.
 */
export function createPgImpl(connectionString: string) {
  const shared = new SharedArrayBuffer(BUFFER_BYTES + 12);
  const headerBuffer = new SharedArrayBuffer(12);
  const flags = new Int32Array(headerBuffer);
  const bytes = new Uint8Array(shared);
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  const worker = new Worker(new URL('./pg-worker.mjs', import.meta.url), {
    workerData: { connectionString, buffer: shared, header: headerBuffer },
  });
  worker.unref();
  worker.on('error', (error) => {
    // فشل العامل يعني توقّف القاعدة؛ الخطأ يظهر في السجل بدل انتظار صامت.
    console.error('[pg-worker]', error);
  });

  let nextId = 1;

  /** يرسل طلباً واحداً وينتظر الجواب؛ الاستدعاءات متتابعة بحكم الخيط الواحد. */
  function exchange(request: Omit<Request, 'id'>): Response {
    const encoded = encoder.encode(JSON.stringify({ ...request, id: nextId++ }));
    if (encoded.length > BUFFER_BYTES) throw new Error('SQL too large for the shared buffer');
    bytes.set(encoded, 12);
    Atomics.store(flags, 1, encoded.length);
    Atomics.store(flags, 0, 1);
    Atomics.notify(flags, 0);

    const waited = Atomics.wait(flags, 0, 1, TIMEOUT_MS);
    if (waited === 'timed-out') {
      Atomics.store(flags, 0, 0);
      throw new Error('Postgres query timed out');
    }
    const responseLength = Atomics.load(flags, 2);
    const response = JSON.parse(decoder.decode(bytes.subarray(12, 12 + responseLength))) as Response;
    Atomics.store(flags, 0, 0);
    if (!response.ok) throw new Error(response.error || 'Postgres query failed');
    return response;
  }

  function call(request: Omit<Request, 'id'>): Record<string, unknown>[] {
    return exchange(request).rows || [];
  }

  function callWithCount(request: Omit<Request, 'id'>): { rows: Record<string, unknown>[]; rowCount: number } {
    const response = exchange(request);
    return { rows: response.rows || [], rowCount: response.rowCount ?? 0 };
  }

  function select(sql: string, params: SqlParam[]): Record<string, unknown>[] {
    return call({ sql: toPostgresSql(toPostgresDialect(sql)), params });
  }

  const db = {
    exec(sql: string): void {
      // ملف المخطط يحتوي عدة جمل: يُنفَّذ دفعة واحدة.
      call({ sql: toPostgresDialect(sql), params: [], exec: true });
    },
    prepare(sql: string) {
      return {
        all: (...params: SqlParam[]) => select(sql, params),
        get: (...params: SqlParam[]) => select(sql, params)[0],
        run: (...params: SqlParam[]) => runSql(sql, params),
      };
    },
    close(): void {
      worker.terminate();
    },
  };

  function runSql(sql: string, params: SqlParam[]): { changes: number; lastInsertRowid: number } {
    const text = toPostgresDialect(sql);
    const isInsert = /^\s*INSERT\s/i.test(text);
    // جداول بلا عمود id: app_settings مفتاحه مركّب، وschema_migrations مفتاحه نصي.
    const hasIdColumn = !/INSERT\s+INTO\s+(app_settings|schema_migrations)\b/i.test(text);
    const wantsId = isInsert && hasIdColumn && !/RETURNING\s/i.test(text);
    const result = wantsId
      ? callWithCount({ sql: toPostgresSql(text + ' RETURNING id'), params })
      : callWithCount({ sql: toPostgresSql(text), params });
    const row = result.rows[0] as { id?: number | string } | undefined;
    return { changes: result.rowCount, lastInsertRowid: row && row.id !== undefined ? Number(row.id) : 0 };
  }

  function allRows<T>(sql: string, ...params: SqlParam[]): T[] {
    return select(sql, params) as T[];
  }

  function oneRow<T>(sql: string, ...params: SqlParam[]): T | undefined {
    return select(sql, params)[0] as T | undefined;
  }

  function run(sql: string, ...params: SqlParam[]): { changes: number; lastInsertRowid: number } {
    return runSql(sql, params);
  }

  function transaction<T>(fn: () => T): T {
    call({ sql: 'BEGIN', params: [], exec: true });
    try {
      const result = fn();
      call({ sql: 'COMMIT', params: [], exec: true });
      return result;
    } catch (error) {
      try {
        call({ sql: 'ROLLBACK', params: [], exec: true });
      } catch {
        // تجاهل: فشل التراجع لا يجب أن يخفي الخطأ الأصلي
      }
      throw error;
    }
  }

  /**
   * ترحيلات مرقّمة: الجدول الأساسي يُطبّق مرة واحدة ويُسجّل، ثم كل ملف في
   * migrations/ يُطبّق مرة واحدة داخل معاملة. لا نعتمد على IF NOT EXISTS وحده.
   */
  function migrate(): void {
    db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    const applied = new Set(select('SELECT id FROM schema_migrations', []).map((row) => String(row.id)));

    if (!applied.has('000_base_schema')) {
      const schema = readFileSync(new URL('./schema.postgres.sql', import.meta.url), 'utf8');
      transaction(() => {
        db.exec(schema);
        run('INSERT INTO schema_migrations (id) VALUES (?)', '000_base_schema');
      });
    }

    const dir = new URL('./migrations/', import.meta.url);
    if (!existsSync(dir)) return;
    const files = readdirSync(dir)
      .filter((name) => name.endsWith('.sql'))
      .sort();
    for (const name of files) {
      if (applied.has(name)) continue;
      const sql = readFileSync(new URL(name, dir), 'utf8');
      transaction(() => {
        db.exec(sql);
        run('INSERT INTO schema_migrations (id) VALUES (?)', name);
      });
    }
  }

  migrate();

  return { db, allRows, oneRow, run, transaction };
}
