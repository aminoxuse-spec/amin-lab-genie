import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/** يحمّل app.js و i18n.js في سياق متصفح مبسّط ويعيد window.App. */
function loadApp(lang: string) {
  const store = new Map<string, string>([['amin_lang', lang]]);
  const element = () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {},
    setAttribute() {},
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
  });
  const context: Record<string, unknown> = {
    console,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
    document: {
      documentElement: { setAttribute() {}, lang: '', dir: '' },
      body: element(),
      addEventListener() {},
      createElement: element,
      querySelector() { return null; },
      querySelectorAll() { return []; },
    },
    navigator: { language: 'ar' },
    addEventListener() {},
    location: { href: 'http://localhost/', origin: 'http://localhost', pathname: '/' },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: () => Promise.resolve({ ok: true, json: async () => ({}) }),
    URL,
    Date,
    JSON,
    Math,
    Promise,
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(readFileSync('client/src/i18n.js', 'utf8'), context);
  vm.runInContext(readFileSync('client/src/app.js', 'utf8'), context);
  return (context.window as { App: { t(key: string): string; lang: string } }).App;
}

test('App.t يترجم المفاتيح النقطية', () => {
  const fr = loadApp('fr');
  assert.equal(fr.lang, 'fr');
  assert.equal(fr.t('roles.teacher'), 'Enseignant');
  const en = loadApp('en');
  assert.equal(en.t('roles.teacher'), 'Teacher');
});

test('App.t يترجم النصوص العربية من قاموس المحتوى (رسائل الهاتف)', () => {
  const fr = loadApp('fr');
  assert.equal(fr.t('إلغاء هذا الطلب؟'), 'Annuler cette demande ?');
  assert.equal(fr.t('إلغاء الطلب'), 'Annuler la demande');
  assert.equal(fr.t('تم إرسال الطلب إلى المدير'), 'Demande envoyée au gestionnaire');
  const en = loadApp('en');
  assert.equal(en.t('إلغاء هذا الطلب؟'), 'Cancel this request?');
  assert.equal(en.t('تم إرسال الطلب إلى المدير'), 'Request sent to manager');
});

test('App.t يُبقي النص غير المعروف، ويُعيد العربية كما هي', () => {
  const fr = loadApp('fr');
  assert.equal(fr.t('نص غير موجود في القاموس'), 'نص غير موجود في القاموس');
  const ar = loadApp('ar');
  assert.equal(ar.t('إلغاء هذا الطلب؟'), 'إلغاء هذا الطلب؟');
});
