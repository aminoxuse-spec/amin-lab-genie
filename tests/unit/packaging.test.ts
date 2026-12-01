import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();

test('المفتاح العام للترخيص موجود ويُنسخ مع المثبّتين والتسليمات', () => {
  assert.ok(existsSync(join(root, 'server/src/license-public.key')), 'license-public.key مفقود');
  for (const installer of ['installer/Amin-Lab.iss', 'installer/Amin-Lab-Sale.iss']) {
    const text = readFileSync(join(root, installer), 'utf8');
    assert.match(text, /license-public\.key/, `${installer} لا يضمّن المفتاح العام`);
  }
  const deliveries = readFileSync(join(root, 'scripts/make-deliveries.mjs'), 'utf8');
  assert.match(deliveries, /license-public\.key/, 'make-deliveries لا ينسخ المفتاح العام');
});

test('حارس حزم التسليم يرفض .env والمفاتيح الخاصة ولا يرفض المفتاح العام', async () => {
  const audit = await import('../../scripts/check-deliveries.mjs');
  for (const name of ['.env', '.env.production', 'server.key', 'client.pfx', 'keystore.properties', 'license-private.key']) {
    assert.equal(audit.isForbiddenName(name), true, `${name} يجب رفضه`);
  }
  for (const name of ['license-public.key', 'README.md', 'server.js']) {
    assert.equal(audit.isForbiddenName(name), false, `${name} يجب قبوله`);
  }
});
