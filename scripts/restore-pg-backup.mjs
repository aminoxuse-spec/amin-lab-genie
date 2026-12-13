/**
 * استعادة نسخة SQL إلى PostgreSQL بأمان.
 * الاستخدام: node scripts/restore-pg-backup.mjs <file.sql> --db <name> --yes
 *
 * خطوات الأمان:
 * 1. يتحقق من الملف ويتأكد أن اسم القاعدة يطابق --db.
 * 2. يأخذ نسخة إنقاذ (pg_dump) قبل أي تغيير.
 * 3. يستعيد داخل معاملة واحدة: أي خطأ يلغي كل شيء.
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const file = args[0] && !args[0].startsWith('--') ? args[0] : undefined;
const flag = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};
const databaseUrl = (process.env.DATABASE_URL ?? '').trim();

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

if (!file) fail('Usage: node scripts/restore-pg-backup.mjs <file.sql> --db <name> --yes');
if (!databaseUrl) fail('DATABASE_URL is required');

let target;
try {
  target = new URL(databaseUrl);
} catch {
  fail('DATABASE_URL is not a valid URL');
}
const database = decodeURIComponent(target.pathname.replace(/^\//, ''));
const expectedDb = flag('db');
const confirmed = args.includes('--yes');

if (!existsSync(file)) fail(`File not found: ${file}`);
if (!confirmed) fail('This replaces data. Add --yes to continue.');
if (!expectedDb) fail('Add --db <name> to name the target database.');
if (expectedDb !== database) {
  fail(`Target database is "${database}", not "${expectedDb}". Nothing was changed.`);
}

// أدوات pg مطلوبة: pg_dump لنسخة الإنقاذ وpsql للاستعادة.
for (const tool of ['pg_dump', 'psql']) {
  const probe = spawnSync(tool, ['--version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) fail(`${tool} is not installed or not on PATH.`);
}

const backupDir = resolve(process.env.BACKUP_DIR ?? 'data/backups');
mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const safety = join(backupDir, `pre-restore-${stamp}.sql`);
console.log(`Target: ${target.hostname}:${target.port || 5432}/${database}`);
console.log(`Restoring: ${file}`);
console.log('Taking a safety backup first...');

const env = { ...process.env };
if (target.password) env.PGPASSWORD = decodeURIComponent(target.password);
const dump = spawnSync('pg_dump', ['--no-owner', '--no-privileges', '--format=plain', databaseUrl], {
  encoding: 'utf8',
  maxBuffer: 512 * 1024 * 1024,
  env,
});
if (dump.error || dump.status !== 0) {
  fail(`Safety backup failed, restore cancelled. ${(dump.stderr ?? dump.error?.message ?? '').trim()}`);
}
writeFileSync(safety, dump.stdout);
console.log(`Safety backup: ${safety} (${statSync(safety).size} bytes)`);

const restore = spawnSync(
  'psql',
  [databaseUrl, '--set', 'ON_ERROR_STOP=1', '--single-transaction', '-f', file],
  { encoding: 'utf8', stdio: 'inherit', env },
);
if (restore.error || restore.status !== 0) {
  fail('Restore failed and was rolled back. The database is unchanged.');
}
console.log('Restore finished.');
