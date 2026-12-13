/**
 * خادم الاستعلامات المتزامن: يعمل في Worker ويستقبل طلباً واحداً في كل مرة
 * عبر SharedArrayBuffer. السبب أن طبقة النماذج الحالية متزامنة.
 */
import { workerData } from 'node:worker_threads';
import pg from 'pg';

const { Client } = pg;
// COUNT/SUM ترجع int8/numeric كنصوص؛ نحوّلها إلى أرقام حتى يعمل الكود الحالي.
pg.types.setTypeParser(20, (value) => Number(value));
pg.types.setTypeParser(1700, (value) => Number(value));
// الأعمدة DATE تُعيد نص YYYY-MM-DD كما في SQLite (لا كائن Date).
pg.types.setTypeParser(1082, (value) => value);

const { connectionString, buffer, header } = workerData;
const flags = new Int32Array(header);
const bytes = new Uint8Array(buffer);
const decoder = new TextDecoder();
const encoder = new TextEncoder();

const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
// فشل الاتصال يُبلَّغ فوراً بدل انتظار مهلة الاستعلام.
try {
  await client.connect();
} catch (error) {
  reply({ ok: false, error: 'connect failed: ' + (error instanceof Error ? error.message : String(error)) });
  process.exit(1);
}

function reply(payload) {
  const out = encoder.encode(JSON.stringify(payload));
  if (out.length > bytes.length - 12) {
    const tooBig = encoder.encode(JSON.stringify({ ok: false, error: 'response too large for the shared buffer' }));
    bytes.set(tooBig, 12);
    Atomics.store(flags, 2, tooBig.length);
  } else {
    bytes.set(out, 12);
    Atomics.store(flags, 2, out.length);
  }
  Atomics.store(flags, 0, 2);
  Atomics.notify(flags, 0);
}

for (;;) {
  // ننتظر الطلب التالي: الحالة 1.
  while (Atomics.load(flags, 0) !== 1) {
    Atomics.wait(flags, 0, 0, 300000);
    if (Atomics.load(flags, 0) === 2) Atomics.wait(flags, 0, 2, 300000);
  }
  const requestLength = Atomics.load(flags, 1);
  let request;
  try {
    request = JSON.parse(decoder.decode(bytes.subarray(12, 12 + requestLength)));
  } catch (error) {
    reply({ ok: false, error: 'bad request: ' + String(error) });
    continue;
  }

  try {
    if (request.exec) {
      await client.query(request.sql);
      reply({ ok: true, rows: [], rowCount: 0 });
    } else {
      const result = await client.query(request.sql, request.params || []);
      reply({ ok: true, rows: result.rows || [], rowCount: result.rowCount ?? 0 });
    }
  } catch (error) {
    reply({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}
