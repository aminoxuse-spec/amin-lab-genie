#!/usr/bin/env node
// يبني docs/SETUP-GUIDE.pdf من docs/SETUP-GUIDE.md عبر Edge أو Chrome بلا واجهة.
// الاستخدام: npm run docs:pdf
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SOURCE = 'docs/SETUP-GUIDE.md';
const TARGET = 'docs/SETUP-GUIDE.pdf';

const BROWSERS = [
  process.env.SETUP_GUIDE_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const browser = BROWSERS.find((candidate) => existsSync(candidate));
if (!browser) {
  console.error('لم يُعثر على Edge أو Chrome. اضبط SETUP_GUIDE_BROWSER بمسار المتصفح.');
  process.exit(1);
}
if (!existsSync(SOURCE)) {
  console.error(`الملف المصدر غير موجود: ${SOURCE}`);
  process.exit(1);
}

const esc = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (value) =>
  esc(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

/** يحوّل مجموعة Markdown المستخدمة في الدليل إلى HTML. */
function toHtml(markdown) {
  const lines = markdown.split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const code = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      blocks.push(`<pre dir="ltr" class="code">${esc(code.join('\n'))}</pre>`);
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      const level = line.match(/^#+/)[0].length;
      blocks.push(`<h${level}>${inline(line.replace(/^#+\s/, ''))}</h${level}>`);
      i++;
      continue;
    }
    if (/^---+\s*$/.test(line)) {
      blocks.push('<hr>');
      i++;
      continue;
    }
    if (/^\|/.test(line) && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const head = line.split('|').slice(1, -1).map((cell) => cell.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) {
        rows.push(lines[i].split('|').slice(1, -1).map((cell) => cell.trim()));
        i++;
      }
      blocks.push(
        '<table><thead><tr>' + head.map((cell) => `<th>${inline(cell)}</th>`).join('') + '</tr></thead><tbody>' +
          rows.map((row) => '<tr>' + row.map((cell) => `<td>${inline(cell)}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>',
      );
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];
      let current = null;
      while (
        i < lines.length &&
        (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || (current !== null && /^\s{2,}\S/.test(lines[i])))
      ) {
        const match = lines[i].match(/^\s*([-*]|\d+\.)\s+(.*)$/);
        if (match) {
          if (current !== null) items.push(current);
          current = match[2];
        } else {
          current += ' ' + lines[i].trim();
        }
        i++;
      }
      if (current !== null) items.push(current);
      const tag = ordered ? 'ol' : 'ul';
      blocks.push(`<${tag}>` + items.map((item) => `<li>${inline(item)}</li>`).join('') + `</${tag}>`);
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\||>|---)/.test(lines[i])) {
      paragraph.push(lines[i++]);
    }
    blocks.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }

  return `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>دليل التثبيت والاستخدام — Amin-Lab Genie</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: "Segoe UI", "Arial", sans-serif; font-size: 11pt; line-height: 1.7; color: #111; }
  h1 { font-size: 20pt; border-bottom: 2px solid #0f766e; padding-bottom: 4mm; }
  h2 { font-size: 15pt; color: #0f766e; margin-top: 8mm; page-break-after: avoid; }
  h3 { font-size: 12pt; margin-top: 5mm; page-break-after: avoid; }
  table { border-collapse: collapse; width: 100%; margin: 3mm 0; }
  th, td { border: 1px solid #bbb; padding: 1.5mm 2mm; text-align: right; }
  th { background: #f0f4f4; }
  pre.code { background: #f5f5f5; border: 1px solid #ddd; padding: 2mm 3mm; font-size: 9.5pt; white-space: pre-wrap; }
  code { font-family: Consolas, monospace; font-size: 9.5pt; background: #f2f2f2; padding: 0 1mm; }
  blockquote { border-right: 3px solid #0f766e; background: #f7fbfb; margin: 3mm 0; padding: 2mm 3mm; }
  hr { border: 0; border-top: 1px solid #ddd; margin: 6mm 0; }
  ul, ol { padding-right: 6mm; }
</style></head><body>
${blocks.join('\n')}
</body></html>`;
}

const tempDir = mkdtempSync(path.join(os.tmpdir(), 'setup-guide-'));
const htmlPath = path.join(tempDir, 'setup-guide.html');
writeFileSync(htmlPath, toHtml(readFileSync(SOURCE, 'utf8')));

const result = spawnSync(
  browser,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-pdf-header-footer',
    `--user-data-dir=${path.join(tempDir, 'profile')}`,
    `--print-to-pdf=${path.resolve(TARGET)}`,
    htmlPath,
  ],
  { encoding: 'utf8', stdio: 'pipe' },
);

rmSync(tempDir, { recursive: true, force: true, maxRetries: 3 });

if (!existsSync(TARGET)) {
  console.error('فشل إنشاء PDF.');
  console.error((result.stderr || '').split('\n').slice(-5).join('\n'));
  process.exit(1);
}
console.log(`تم إنشاء ${TARGET} (${Math.round(statSync(TARGET).size / 1024)} كيلوبايت).`);
