/** ينسخ ملفات لا يعالجها tsc إلى مجلد البناء. */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const out = join('server', 'dist');
mkdirSync(out, { recursive: true });
for (const name of ['pg-worker.mjs', 'schema.postgres.sql']) {
  const from = join('server', 'src', name);
  if (!existsSync(from)) continue;
  copyFileSync(from, join(out, name));
  console.log(`copied ${name}`);
}
