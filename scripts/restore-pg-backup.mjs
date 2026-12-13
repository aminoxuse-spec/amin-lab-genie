/**
 * استعادة نسخة SQL من PostgreSQL.
 * الاستخدام: node scripts/restore-pg-backup.mjs <file.sql> --yes
 */
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const file = process.argv[2];
const confirmed = process.argv.includes('--yes');
const databaseUrl = (process.env.DATABASE_URL ?? '').trim();

if (!file) {
  console.error('Usage: node scripts/restore-pg-backup.mjs <file.sql> --yes');
  process.exit(1);
}
if (!databaseUrl) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
if (!existsSync(file)) {
  console.error(`File not found: ${file}`);
  process.exit(1);
}
if (!confirmed) {
  console.error('This replaces data in the target database. Add --yes to continue.');
  process.exit(1);
}

const result = spawnSync('psql', [databaseUrl, '--set', 'ON_ERROR_STOP=1', '-f', file], {
  encoding: 'utf8',
  stdio: 'inherit',
});
if (result.error || result.status !== 0) {
  console.error('Restore failed:', result.error?.message || `exit ${result.status}`);
  process.exit(1);
}
console.log('Restore finished.');
