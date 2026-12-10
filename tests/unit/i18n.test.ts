import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const root = 'client/src';
const source = readFileSync(join(root, 'i18n.js'), 'utf8');
const context = { window: {} } as { window: Record<string, unknown> };
vm.createContext(context);
vm.runInContext(source, context);
const table = (context.window as { APP_CONTENT_I18N: Record<string, Record<string, string>> }).APP_CONTENT_I18N;
const fr = table.fr;
const en = table.en;
const ARABIC_RE = /[\u0600-\u06FF]/;

/** نصوص بيانات/أمثلة لا تُترجم. */
const DATA_ALLOWLIST = new Set([
  '3م4',
  'التاريخ;البداية;النهاية;الأستاذ;الوسائل 2026-11-18;08:00;10:00;عمارة;بطارية – مصباح – انابيب اختبار 2026-11-18;10:00;12:00;منصوري;كاشف كهربائي – نواس',
]);

test('القاموسان متماثلان في المفاتيح وبلا ترجمات فارغة', () => {
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  for (const key of Object.keys(fr)) {
    assert.ok(String(fr[key]).trim(), `ترجمة فرنسية فارغة: ${key}`);
    assert.ok(String(en[key]).trim(), `ترجمة إنجليزية فارغة: ${key}`);
    assert.notEqual(fr[key], key, `الفرنسية بقيت عربية: ${key}`);
    assert.notEqual(en[key], key, `الإنجليزية بقيت عربية: ${key}`);
  }
});

test('لا مفاتيح مكرّرة داخل أي لغة', () => {
  for (const lang of ['fr', 'en']) {
    const start = source.indexOf(`\n    ${lang}: {`);
    const end = source.indexOf('\n    },', start);
    assert.ok(start > -1 && end > start, `قسم ${lang} غير موجود`);
    const block = source.slice(start, end);
    const seen = new Map<string, number>();
    for (const match of block.matchAll(/^\s+"((?:[^"\\]|\\.)*)":/gm)) {
      seen.set(match[1], (seen.get(match[1]) ?? 0) + 1);
    }
    const duplicates = [...seen.entries()].filter(([, count]) => count > 1).map(([key]) => key);
    assert.deepEqual(duplicates, [], `مفاتيح مكرّرة في ${lang}`);
  }
});

/** مطابقة كما يفعل app.js: النص، ثم إزالة إيموجي البداية/النهاية، ثم فصل ·. */
function covered(text: string): boolean {
  if (fr[text] && en[text]) return true;
  const lead = text.match(/^([^\u0600-\u06FF]+)([\u0600-\u06FF].*)$/);
  if (lead && fr[lead[2].trim()] && en[lead[2].trim()]) return true;
  const tail = text.match(/^([\u0600-\u06FF].*?)([^\u0600-\u06FF]+)$/);
  if (tail && fr[tail[1].trim()] && en[tail[1].trim()]) return true;
  if (text.includes('·')) {
    return text.split(/\s*·\s*/).every((part) => !ARABIC_RE.test(part) || covered(part));
  }
  return false;
}

function htmlFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...htmlFiles(full));
    else if (name.endsWith('.html')) files.push(full);
  }
  return files;
}

test('كل عنوان صفحة عربي له ترجمة تامة (يطابقها app.js حرفياً)', () => {
  const missing: string[] = [];
  for (const file of htmlFiles(root)) {
    const match = readFileSync(file, 'utf8').match(/<title>([^<]+)<\/title>/i);
    if (!match || !ARABIC_RE.test(match[1])) continue;
    const title = match[1].trim();
    if (!fr[title] || !en[title]) missing.push(title);
  }
  assert.deepEqual([...new Set(missing)], [], 'عناوين بلا ترجمة');
});

test('كل نص عربي ظاهر في الصفحات له ترجمة فرنسية وإنجليزية', () => {
  const missing = new Set<string>();
  for (const file of htmlFiles(root)) {
    const html = readFileSync(file, 'utf8');
    const clean = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
    const snippets: string[] = [];
    for (const match of clean.matchAll(/>([^<>]+)</g)) snippets.push(match[1]);
    for (const match of clean.matchAll(/(placeholder|title|aria-label|alt)="([^"]*)"/g)) snippets.push(match[2]);
    for (const raw of snippets) {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text || !ARABIC_RE.test(text) || DATA_ALLOWLIST.has(text) || covered(text)) continue;
      missing.add(text);
    }
  }
  assert.deepEqual([...missing], [], 'نصوص بلا ترجمة');
});
