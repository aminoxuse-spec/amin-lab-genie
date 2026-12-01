#!/usr/bin/env node
/**
 * فحص حزم التسليم: يرفض أي `.env` أو مفتاح خاص أو ملف اعتماد داخل
 * `deliveries/` أو داخل ملفات ZIP. يُستدعى تلقائياً بعد make-deliveries،
 * ويمكن تشغيله يدوياً: node scripts/check-deliveries.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const ALLOWED_PUBLIC_KEYS = /public\.key$/i;

/** أسماء الملفات التي لا يجوز أن تصل إلى أي حزمة تسليم. */
export function isForbiddenName(name) {
  if (ALLOWED_PUBLIC_KEYS.test(name)) return false;
  return (
    /^\.env(?:$|\.)/i.test(name) ||
    /\.(?:pfx|p12|jks|keystore|pem|p8|key)$/i.test(name) ||
    /^(?:keystore\.properties|credentials\.txt|first-run-credentials\.txt|license-private\.key|\.git-credentials|id_rsa)$/i.test(name)
  );
}

function walk(dir, visit) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else if (entry.isFile()) visit(full);
  }
}

/** أسماء الملفات داخل ZIP من فهرس central directory (بدون فك الضغط). */
export function zipEntryNames(file) {
  const buf = readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return [];
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const names = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) break;
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    names.push(buf.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

/** يعيد قائمة المخالفات (مسار + سبب). */
export function auditDeliveries(root = join(process.cwd(), 'deliveries')) {
  const issues = [];
  const visit = (file) => {
    if (!statSync(file).isFile()) return;
    if (isForbiddenName(basename(file))) {
      issues.push({ file: relative(process.cwd(), file), reason: 'اسم ملف ممنوع' });
    }
    if (file.toLowerCase().endsWith('.zip')) {
      for (const entry of zipEntryNames(file)) {
        const name = basename(entry);
        if (isForbiddenName(name)) {
          issues.push({ file: relative(process.cwd(), file), reason: `داخل ZIP: ${entry}` });
        }
      }
    }
  };
  try {
    walk(root, visit);
  } catch (error) {
    if (error && error.code !== 'ENOENT') throw error;
  }
  return issues;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issues = auditDeliveries();
  if (issues.length === 0) {
    console.log('✓ لا توجد أسرار أو مفاتيح خاصة في حزم التسليم');
    process.exit(0);
  }
  console.error(`✗ ${issues.length} مخالفة في حزم التسليم:`);
  for (const issue of issues) console.error(`  - ${issue.file}: ${issue.reason}`);
  process.exit(1);
}
