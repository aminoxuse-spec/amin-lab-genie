#!/usr/bin/env node
/**
 * توليد SHA256SUMS-<version>.txt لمثبّتات Windows المبنية.
 *   node scripts/write-checksums.mjs [installer/output]
 * يُستدعى تلقائياً في installer/build-setup.cmd، ويمكن تشغيله يدوياً.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const root = process.cwd();
const target = resolve(root, process.argv[2] ?? 'installer/output');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const installers = readdirSync(target)
  .filter((name) => /\.exe$/i.test(name) && name.includes(`-${version}.exe`))
  .sort((a, b) => a.localeCompare(b));

if (installers.length === 0) {
  console.error(`✗ لا توجد ملفات .exe في ${target}`);
  process.exit(1);
}

const lines = installers.map((name) => {
  const digest = createHash('sha256').update(readFileSync(join(target, name))).digest('hex');
  return `${digest} *${basename(name)}`;
});
const output = join(target, `SHA256SUMS-${version}.txt`);
writeFileSync(output, `${lines.join('\n')}\n`, 'utf8');
console.log(`✓ ${output}`);
for (const line of lines) console.log(`  ${line}`);
