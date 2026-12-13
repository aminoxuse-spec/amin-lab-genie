import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/** يحمّل app.js و i18n.js في سياق متصفح مبسّط ويعيد window.App ومعه العناصر المُنشأة. */
function loadApp(lang: string) {
  const store = new Map<string, string>([['amin_lang', lang]]);
  const created: { textContent: string | null }[] = [];
  const element = () => {
    const node = {
      style: {},
      classList: { add() {}, remove() {}, toggle() {} },
      textContent: null as string | null,
      appendChild() {},
      setAttribute() {},
      addEventListener() {},
      remove() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
    };
    created.push(node);
    return node;
  };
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
  const App = (context.window as { App: { t(key: string, params?: Record<string, string | number>): string; lang: string; toast(message: string, type?: string): void } }).App;
  return { App, created };
}

test('App.t يترجم المفاتيح النقطية', () => {
  const fr = loadApp('fr').App;
  assert.equal(fr.lang, 'fr');
  assert.equal(fr.t('roles.teacher'), 'Enseignant');
  const en = loadApp('en').App;
  assert.equal(en.t('roles.teacher'), 'Teacher');
});

test('App.t يترجم النصوص العربية من قاموس المحتوى (رسائل الهاتف)', () => {
  const fr = loadApp('fr').App;
  assert.equal(fr.t('إلغاء هذا الطلب؟'), 'Annuler cette demande ?');
  assert.equal(fr.t('إلغاء الطلب'), 'Annuler la demande');
  assert.equal(fr.t('تم إرسال الطلب إلى المدير'), 'Demande envoyée au gestionnaire');
  const en = loadApp('en').App;
  assert.equal(en.t('إلغاء هذا الطلب؟'), 'Cancel this request?');
  assert.equal(en.t('تم إرسال الطلب إلى المدير'), 'Request sent to manager');
});

test('App.t يُبقي النص غير المعروف، ويُعيد العربية كما هي', () => {
  const fr = loadApp('fr').App;
  assert.equal(fr.t('نص غير موجود في القاموس'), 'نص غير موجود في القاموس');
  const ar = loadApp('ar').App;
  assert.equal(ar.t('إلغاء هذا الطلب؟'), 'إلغاء هذا الطلب؟');
});

test('App.t يستبدل المعاملات في الرسائل التي تحمل أرقاماً', () => {
  const fr = loadApp('fr').App;
  assert.equal(fr.t('تم استيراد {n} جلسة', { n: 4 }), '4 séance(s) importée(s)');
  assert.equal(fr.t('استيراد: {ok} ناجح · {failed} فاشل', { ok: 3, failed: 1 }), 'Importation : 3 réussi(s) · 1 échoué(s)');
  const ar = loadApp('ar').App;
  assert.equal(ar.t('تم استيراد {n} جلسة', { n: 4 }), 'تم استيراد 4 جلسة');
  // معامل ناقص يبقى كما هو.
  assert.equal(ar.t('تم استيراد {n} جلسة', {}), 'تم استيراد {n} جلسة');
});

test('App.toast يترجم رسائل الواجهة المكتبية', () => {
  const fr = loadApp('fr');
  fr.App.toast('تم حفظ الصنف', 'ok');
  assert.equal(fr.created.at(-1)?.textContent, "L'élément a été enregistré");

  const en = loadApp('en');
  en.App.toast('إدارة الأساتذة متاحة للمدير فقط', 'error');
  assert.equal(en.created.at(-1)?.textContent, 'Teacher management is for administrators only');

  // الرسالة غير المعروفة تبقى كما هي، والعربية لا تتغير.
  const frUnknown = loadApp('fr');
  frUnknown.App.toast('رسالة غير مترجمة', 'error');
  assert.equal(frUnknown.created.at(-1)?.textContent, 'رسالة غير مترجمة');
  const ar = loadApp('ar');
  ar.App.toast('تم حفظ الصنف');
  assert.equal(ar.created.at(-1)?.textContent, 'تم حفظ الصنف');
});
