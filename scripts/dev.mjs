#!/usr/bin/env node
/**
 * بيئة تطوير معزولة عن بيانات المكتب.
 *
 * - قاعدة بيانات ومجلد بيانات مستقلان: data/dev (خارج أي مسار إنتاج).
 * - سر جلسات مستقل يُولَّد في data/dev/.session-secret، ولا يُستخدم APP_SECRET الإنتاج.
 * - يستمع على 127.0.0.1:3100 فقط، فلا يُصل إليه من الشبكة.
 * - يحذف من البيئة أي DATA_DIR/DB_PATH/APP_SECRET موروثة قبل الضبط،
 *   حتى لو كان .env في المستودع يشير إلى بيانات المكتب.
 *
 * الاستعمال:
 *   node scripts/dev.mjs            تشغيل الخادم مع المراقبة
 *   node scripts/dev.mjs --no-watch تشغيل بلا مراقبة (خلفية/اختبار)
 *   node scripts/dev.mjs --setup    تجهيز المجلد فقط ثم الخروج
 *   node scripts/dev.mjs --reset --yes  حذف data/dev وإعادة التهيئة
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DEV_DATA = resolve(ROOT, 'data', 'dev');
const DEV_DB = join(DEV_DATA, 'amin-lab-dev.sqlite');
const PORT = '3100';
const HOST = '127.0.0.1';
const args = new Set(process.argv.slice(2));

if (args.has('--reset')) {
  const rel = relative(resolve(ROOT, 'data'), DEV_DATA).replaceAll('\\', '/');
  if (rel !== 'dev') {
    console.error(`رفض الحذف: المسار غير متوقع (${DEV_DATA}).`);
    process.exit(1);
  }
  if (!args.has('--yes')) {
    console.error('لحذف بيانات التطوير استعمل: node scripts/dev.mjs --reset --yes');
    process.exit(1);
  }
  rmSync(DEV_DATA, { recursive: true, force: true });
  console.log('حُذفت بيانات التطوير: data/dev');
}

mkdirSync(join(DEV_DATA, 'backups'), { recursive: true });

const env = { ...process.env };
for (const key of [
  'APP_SECRET',
  'SESSION_SECRET',
  'PUBLIC_URL',
  'DATA_DIR',
  'DB_PATH',
  'BACKUP_DIR',
  'CLIENT_OVERLAY_DIR',
]) {
  delete env[key];
}

Object.assign(env, {
  NODE_ENV: 'development',
  HOST,
  PORT,
  DATA_DIR: DEV_DATA,
  DB_PATH: DEV_DB,
  BACKUP_DIR: join(DEV_DATA, 'backups'),
  CLIENT_OVERLAY_DIR: join(DEV_DATA, 'client'),
  // بيئة تطوير: لا نريد بوابة الترخيص أن توقف العمل بعد 30 يوماً.
  TRIAL_DAYS: '3650',
  ADMIN_PASSWORD: process.env.DEV_ADMIN_PASSWORD || 'dev-admin',
  TEACHER_PASSWORD: process.env.DEV_TEACHER_PASSWORD || 'dev-teacher',
});

console.log('');
console.log('  بيئة تطوير معزولة — Amin-Lab');
console.log(`  العنوان:  http://${HOST}:${PORT}`);
console.log(`  البيانات: ${DEV_DATA}`);
console.log('  لا تتصل ببيانات المكتب المثبّت ولا بسر الجلسات الإنتاجي.');
console.log('  أول تشغيل: admin / dev-admin — teacher / dev-teacher');
console.log('  (أو DEV_ADMIN_PASSWORD وDEV_TEACHER_PASSWORD)');
console.log('');

if (args.has('--setup')) {
  console.log('تم تجهيز المجلد. شغّل: npm run dev');
  process.exit(0);
}

const nodeArgs = ['server/src/index.ts'];
if (!args.has('--no-watch')) nodeArgs.unshift('--watch');

const child = spawn(process.execPath, nodeArgs, { cwd: ROOT, env, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
