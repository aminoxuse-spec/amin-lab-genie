import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { BACKUP_DIR, BACKUP_RETENTION, DATABASE_URL, DB_PATH } from '../config.ts';
import { db, PG_MODE } from '../db.ts';
import { logger } from './logger.ts';

export type BackupInfo = { file: string; size: number; createdAt: string };

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

/** نسخة احتياطية من قاعدة البيانات في data/backups */
/** نسخة SQL نصية من PostgreSQL عبر pg_dump. */
function pgDump(): BackupInfo {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const target = join(BACKUP_DIR, `amin-lab-genie-${stamp()}.sql`);
  const result = spawnSync(
    'pg_dump',
    ['--no-owner', '--no-privileges', '--format=plain', DATABASE_URL],
    { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 },
  );
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || (result.stderr ?? '').trim() || `exit ${result.status}`;
    throw new Error(`فشل pg_dump. تأكد من تثبيت أدوات PostgreSQL ومن صلاحية DATABASE_URL. (${detail})`);
  }
  writeFileSync(target, result.stdout);
  const info = { file: target, size: statSync(target).size, createdAt: new Date().toISOString() };
  pruneBackups();
  logger.info('تم إنشاء نسخة احتياطية Postgres', { file: target, size: info.size });
  return info;
}

/** استعادة نسخة SQL إلى PostgreSQL عبر psql. تُستدعى من سطر الأوامر فقط. */
export function restorePgBackup(file: string): void {
  if (!PG_MODE) throw new Error('الاستعادة عبر psql متاحة في وضع PostgreSQL فقط');
  if (!existsSync(file)) throw new Error(`الملف غير موجود: ${file}`);
  const result = spawnSync('psql', [DATABASE_URL, '--set', 'ON_ERROR_STOP=1', '-f', file], {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || (result.stderr ?? '').trim() || `exit ${result.status}`;
    throw new Error(`فشل psql أثناء الاستعادة. (${detail})`);
  }
  logger.info('تمت استعادة نسخة Postgres', { file });
}

export function createBackup(): BackupInfo {
  if (PG_MODE) return pgDump();
  if (!existsSync(DB_PATH)) throw new Error(`قاعدة البيانات غير موجودة: ${DB_PATH}`);
  // تفريغ WAL إلى الملف الرئيسي قبل النسخ (وإلا تُفقد البيانات غير المُRSaved)
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch { /* ignore */ }
  mkdirSync(BACKUP_DIR, { recursive: true });
  const target = join(BACKUP_DIR, `amin-lab-genie-${stamp()}.sqlite`);
  copyFileSync(DB_PATH, target);
  const info = { file: target, size: statSync(target).size, createdAt: new Date().toISOString() };
  pruneBackups();
  logger.info('تم إنشاء نسخة احتياطية', { file: target, size: info.size });
  return info;
}

export function listBackups(): BackupInfo[] {
  if (!existsSync(BACKUP_DIR)) return [];
  const extension = PG_MODE ? '.sql' : '.sqlite';
  return readdirSync(BACKUP_DIR)
    .filter((name) => name.endsWith(extension))
    .map((name) => {
      const file = join(BACKUP_DIR, name);
      const stat = statSync(file);
      return { file, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** يحتفظ فقط بأحدث BACKUP_RETENTION نسخة */
export function pruneBackups(keep: number = BACKUP_RETENTION): number {
  const backups = listBackups();
  const stale = backups.slice(keep);
  for (const backup of stale) unlinkSync(backup.file);
  return stale.length;
}
