import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';

try {
  process.loadEnvFile();
} catch {
  // The environment file is optional for development installs.
}

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const url = `http://127.0.0.1:${port}/`;
const root = process.cwd();
const healthUrl = `http://127.0.0.1:${port}/api/health`;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`PORT is invalid: ${process.env.PORT ?? port}`);
  process.exit(1);
}

async function checkExistingServer(): Promise<'amin-lab' | 'other' | 'free'> {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1200) });
    if (!response.ok) return 'other';
    const health = (await response.json()) as { app?: string };
    return health.app === 'Amin-Lab -Pro🔬' ? 'amin-lab' : 'other';
  } catch {
    return await new Promise((resolve) => {
      const socket = createConnection({ host: '127.0.0.1', port });
      socket.setTimeout(800);
      socket.once('connect', () => { socket.destroy(); resolve('other'); });
      socket.once('timeout', () => { socket.destroy(); resolve('other'); });
      socket.once('error', () => resolve('free'));
    });
  }
}

function openBrowser(): void {
  if (process.platform !== 'win32') return;
  const browser = spawn('cmd.exe', ['/d', '/s', '/c', `start "" "${url}"`], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  browser.unref();
}

const existing = await checkExistingServer();
if (existing === 'amin-lab') {
  console.log(`Amin-Lab is already running on port ${port}; opening it in your browser.`);
  openBrowser();
  process.exit(0);
}
if (existing === 'other') {
  console.error(`Port ${port} is already in use by another service. Stop it or set PORT in .env.`);
  process.exit(1);
}

const logDir = join(root, 'data', 'logs');
mkdirSync(logDir, { recursive: true });
const log = createWriteStream(join(logDir, 'server.log'), { flags: 'a' });
const server = spawn(process.execPath, ['server/dist/index.js'], {
  cwd: root,
  env: { ...process.env, HOST: host, PORT: String(port) },
  detached: true,
  stdio: ['ignore', log, log],
  windowsHide: true,
});
let serverExited = false;
server.once('exit', () => { serverExited = true; });
server.unref();

let ready = false;
for (let attempt = 0; attempt < 60; attempt += 1) {
  if (serverExited) break;
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1000) });
    if (response.ok) {
      const health = (await response.json()) as { app?: string };
      if (health.app === 'Amin-Lab -Pro🔬') {
        ready = true;
        break;
      }
    }
  } catch {
    // The listener is not ready yet.
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}

if (!ready) {
  console.error(`Amin-Lab did not become ready on port ${port}. Check ${join(logDir, 'server.log')}.`);
  process.exit(1);
}
console.log(`Amin-Lab is ready at ${url}`);
openBrowser();
