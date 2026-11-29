import { randomBytes, scryptSync } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

try { process.loadEnvFile(); } catch { /* .env is optional */ }

const username = (process.argv[2] ?? 'admin').trim();
if (!/^[A-Za-z0-9_.-]{1,40}$/.test(username)) {
  console.error('Invalid username.');
  process.exit(1);
}
const dataDir = resolve(process.env.DATA_DIR ?? 'data');
const dbPath = resolve(process.env.DB_PATH ?? join(dataDir, 'amin-lab-genie.sqlite'));
if (!existsSync(dbPath)) {
  console.error(`Database not found: ${dbPath}`);
  process.exit(1);
}
const password = (process.env.NEW_PASSWORD ?? '').trim() || randomBytes(18).toString('base64url');
const salt = randomBytes(16).toString('hex');
const hash = `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
const db = new DatabaseSync(dbPath);
let result;
try {
  result = db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(hash, username);
} finally {
  db.close();
}
if (result.changes === 0) {
  console.error(`Account not found: ${username}`);
  process.exit(1);
}
mkdirSync(dataDir, { recursive: true });
const credentials = join(dataDir, 'credentials.txt');
appendFileSync(credentials, `${new Date().toISOString()}\t${username}\t${password}\n`, { mode: 0o600 });
try { chmodSync(credentials, 0o600); } catch { /* Windows ACLs are managed by the user. */ }
const firstRun = join(dataDir, 'first-run-credentials.txt');
if (existsSync(firstRun)) {
  const kept = readFileSync(firstRun, 'utf8').split(/\r?\n/)
    .filter((line) => line.trim() && (line.startsWith('#') || line.split('\t')[0].trim() !== username));
  if (!kept.some((line) => !line.startsWith('#'))) rmSync(firstRun, { force: true });
  else writeFileSync(firstRun, `${kept.join('\n')}\n`, { mode: 0o600 });
}
console.log(`Password reset for ${username}. The temporary credential is in ${credentials}; secure it, then delete the file.`);
