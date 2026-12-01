import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from '../config.ts';
import { logger } from './logger.ts';

const FIRST_RUN_FILE = join(DATA_DIR, 'first-run-credentials.txt');

/**
 * يحذف كلمة المرور الأولية لحساب بعد تغييرها.
 * `scripts/set-password.mjs` كان يقوم بذلك؛ هذا يجعل تغيير الكلمة من داخل
 * التطبيق (أو من شاشة إدارة المستخدمين) يزيل السطر نفسه أيضاً، ويُحذف الملف
 * كاملاً عندما لا يبقى أي حساب بكلمة مرور أولية.
 */
export function forgetInitialPassword(username: string): void {
  try {
    if (!existsSync(FIRST_RUN_FILE)) return;
    const kept = readFileSync(FIRST_RUN_FILE, 'utf8')
      .split(/\r?\n/)
      .filter((line) => {
        const trimmed = line.trim();
        if (!trimmed) return false;
        if (trimmed.startsWith('#')) return true;
        return trimmed.split('\t')[0].trim() !== username;
      });
    if (!kept.some((line) => !line.startsWith('#'))) {
      rmSync(FIRST_RUN_FILE, { force: true });
      return;
    }
    writeFileSync(FIRST_RUN_FILE, `${kept.join('\n')}\n`, { mode: 0o600 });
  } catch (error) {
    logger.warn('تعذّر تحديث ملف كلمات المرور الأولية', { error: (error as Error).message });
  }
}
