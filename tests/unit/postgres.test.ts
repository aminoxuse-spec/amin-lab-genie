import test from 'node:test';
import assert from 'node:assert/strict';
import { toPostgresSql } from '../../server/src/postgres.ts';

test('toPostgresSql يحوّل علامات الاستفهام إلى معاملات مرقّمة', () => {
  assert.equal(
    toPostgresSql('SELECT * FROM inventory WHERE tenant_id = ? AND id = ?'),
    'SELECT * FROM inventory WHERE tenant_id = $1 AND id = $2',
  );
});

test('toPostgresSql لا يلمس ? داخل النصوص', () => {
  assert.equal(toPostgresSql("SELECT '?' AS mark, id FROM t WHERE id = ?"), "SELECT '?' AS mark, id FROM t WHERE id = $1");
});

test('toPostgresSql يتعامل مع علامة اقتباس مزدوجة داخل النص', () => {
  assert.equal(toPostgresSql("SELECT 'it''s ?' AS text WHERE id = ?"), "SELECT 'it''s ?' AS text WHERE id = $1");
});

test('toPostgresSql يتجاهل ? داخل التعليق', () => {
  assert.equal(toPostgresSql('SELECT id -- why ?\nFROM t WHERE id = ?'), 'SELECT id -- why ?\nFROM t WHERE id = $1');
});

test('toPostgresSql يتجاهل ? داخل المعرّف المزدوج', () => {
  assert.equal(toPostgresSql('SELECT "col?" FROM t WHERE id = ?'), 'SELECT "col?" FROM t WHERE id = $1');
});

test('toPostgresSql يترك الاستعلام بلا معاملات كما هو', () => {
  assert.equal(toPostgresSql('SELECT 1'), 'SELECT 1');
});
