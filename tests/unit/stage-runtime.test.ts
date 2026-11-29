import test from 'node:test';
import assert from 'node:assert/strict';
import { readZipEntries, entryData } from '../../scripts/stage-runtime.mjs';

test('readZipEntries returns an empty map for an empty buffer', () => {
  const entries = readZipEntries(Buffer.alloc(0));
  assert.equal(entries.size, 0);
});

test('readZipEntries reads a stored (method 0) entry and entryData returns its bytes', () => {
  const content = Buffer.from('hi');
  const name = 'hello.txt';
  const buf = Buffer.alloc(30 + name.length + content.length);
  buf.writeUInt32LE(0x04034b50, 0);   // local file header signature
  buf.writeUInt16LE(20, 4);           // version needed
  buf.writeUInt16LE(0, 6);            // flags
  buf.writeUInt16LE(0, 8);            // method: store
  buf.writeUInt32LE(content.length, 18); // compressed size
  buf.writeUInt32LE(content.length, 22); // uncompressed size
  buf.writeUInt16LE(name.length, 26); // file name length
  buf.writeUInt16LE(0, 28);           // extra field length
  buf.write(name, 30, 'utf8');
  content.copy(buf, 30 + name.length);

  const entries = readZipEntries(buf);
  assert.equal(entries.size, 1);
  assert.ok(entries.has('hello.txt'));
  const data = entryData(entries.get('hello.txt')!);
  assert.equal(data.toString('utf8'), 'hi');
});

test('readZipEntries stops at the first non-header byte', () => {
  const buf = Buffer.from([0x00, 0x01, 0x02]);
  const entries = readZipEntries(buf);
  assert.equal(entries.size, 0);
});
