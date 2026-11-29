import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const CLIENT_DIR = 'client/src';

function htmlFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) htmlFiles(full, found);
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found;
}

test('no HTML element carries two class attributes', () => {
  const offenders: string[] = [];
  for (const file of htmlFiles(CLIENT_DIR)) {
    const source = readFileSync(file, 'utf8');
    for (const tag of source.match(/<[a-zA-Z][^>]*>/g) ?? []) {
      const classAttributes = tag.match(/\sclass="/g) ?? [];
      if (classAttributes.length > 1) {
        offenders.push(`${relative(process.cwd(), file)}: ${tag.trim().slice(0, 90)}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});
