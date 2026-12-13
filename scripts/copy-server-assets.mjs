/** ينسخ ملفات لا يعالجها tsc إلى مجلد البناء. */
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = join('server', 'dist');
mkdirSync(dist, { recursive: true });

for (const name of ['pg-worker.mjs', 'schema.postgres.sql']) {
  const from = join('server', 'src', name);
  if (!existsSync(from)) continue;
  copyFileSync(from, join(dist, name));
  console.log(`copied ${name}`);
}

const migrationsFrom = join('server', 'src', 'migrations');
const migrationsTo = join(dist, 'migrations');
if (existsSync(migrationsFrom)) {
  mkdirSync(migrationsTo, { recursive: true });
  for (const name of readdirSync(migrationsFrom).filter((file) => file.endsWith('.sql'))) {
    copyFileSync(join(migrationsFrom, name), join(migrationsTo, name));
    console.log(`copied migrations/${name}`);
  }
}
