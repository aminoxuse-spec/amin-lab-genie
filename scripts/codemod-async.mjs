/**
 * أداة تحويل مؤقتة لطبقة البيانات: تجعل دوال النماذج غير متزامنة وتُضيف await
 * عند كل استدعاء. تُستخدم مرة واحدة ثم تُحذف.
 * الاستخدام: node scripts/codemod-async.mjs <mark-models|wrap-calls|fix-async|rename-tx>
 */
import ts from 'typescript';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MODELS_DIR = 'server/src/models';
const mode = process.argv[2];

const modelFiles = readdirSync(MODELS_DIR).filter((file) => file.endsWith('.ts'));
const modelFunctions = new Set();
for (const file of modelFiles) {
  const source = readFileSync(join(MODELS_DIR, file), 'utf8');
  for (const match of source.matchAll(/export function ([A-Za-z0-9_]+)\s*\(/g)) {
    modelFunctions.add(match[1]);
  }
}
// دوال مساعدة داخلية في النماذج تصبح غير متزامنة أيضاً
modelFunctions.add('transactionAsync');

function walkingFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkingFiles(path));
    else if (entry.name.endsWith('.ts')) out.push(path);
  }
  return out;
}

const files = [...walkingFiles('server/src'), ...walkingFiles('tests')];

function applyEdits(text, edits) {
  const sorted = edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = text;
  for (const edit of sorted) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  return out;
}

function editFile(path, transform) {
  const text = readFileSync(path, 'utf8');
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const edits = transform(source, text, path) ?? [];
  if (!edits.length) return 0;
  writeFileSync(path, applyEdits(text, edits));
  return edits.length;
}

if (mode === 'mark-models') {
  let changed = 0;
  for (const file of modelFiles) {
    const path = join(MODELS_DIR, file);
    changed += editFile(path, (source) => {
      const edits = [];
      const visit = (node) => {
        if (ts.isFunctionDeclaration(node) && node.name && modelFunctions.has(node.name.text)) {
          const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) ?? [] : [];
          if (modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)) return;
          const start = node.getStart(source);
          const text = source.text.slice(start, start + 7);
          edits.push({ start, end: start + (text.startsWith('export') ? 7 : 0), text: 'async ' });
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
      return edits;
    });
  }
  console.log('mark-models edits:', changed);
}

if (mode === 'wrap-calls') {
  let changed = 0;
  for (const path of files) {
    changed += editFile(path, (source, text) => {
      const edits = [];
      const visit = (node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          modelFunctions.has(node.expression.text)
        ) {
          const start = node.getStart(source);
          const before = text.slice(Math.max(0, start - 8), start);
          if (!/\bawait\s*$/.test(before) && !/\b(function|const|let|var)\s*$/.test(before)) {
            edits.push({ start, end: start, text: '(await ' });
            edits.push({ start: node.end, end: node.end, text: ')' });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
      return edits;
    });
  }
  console.log('wrap-calls edits:', changed);
}

if (mode === 'fix-async') {
  // من أخطاء tsc TS1308: نضيف async للدالة الحاوية لكل await.
  const { execSync } = await import('node:child_process');
  let output = '';
  try {
    execSync('npx tsc -p tsconfig.json --pretty false', { encoding: 'utf8' });
  } catch (error) {
    output = error.stdout ?? '';
  }
  const lines = [...output.matchAll(/^(.+?)\((\d+),(\d+)\): error TS1308:/gm)];
  const byFile = new Map();
  for (const line of lines) {
    const file = line[1].replace(/\\/g, '/');
    const lineNumber = Number(line[2]);
    if (!byFile.has(file)) byFile.set(file, new Set());
    byFile.get(file).add(lineNumber);
  }
  let changed = 0;
  for (const [file, lineNumbers] of byFile) {
    changed += editFile(file, (source) => {
      const edits = [];
      const sourceFile = source;
      const visit = (node) => {
        if (ts.isFunctionLike(node) && node.body) {
          const startLine = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
          const endLine = sourceFile.getLineAndCharacterOfPosition(node.end).line + 1;
          for (const lineNumber of lineNumbers) {
            if (lineNumber < startLine || lineNumber > endLine) continue;
            const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) ?? [] : [];
            if (modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)) continue;
            if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
              edits.push({ start: node.getStart(sourceFile), end: node.getStart(sourceFile), text: 'async ' });
            } else {
              const position = node.getStart(sourceFile);
              const prefix = sourceFile.text.slice(position, position + 6);
              edits.push({ start: position, end: position + (prefix === 'export' ? 7 : 0), text: 'async ' });
            }
            break;
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
      return edits;
    });
  }
  console.log('fix-async files:', changed, 'errors:', lines.length);
}

if (mode === 'rename-tx') {
  let changed = 0;
  for (const path of files) {
    const text = readFileSync(path, 'utf8');
    if (!/\btransaction\(/.test(text)) continue;
    writeFileSync(path, text.replace(/\btransaction\(/g, 'transactionAsync(').replace(/\{ transaction \}/g, '{ transactionAsync }').replace(/\btransaction\b(?=,|\s*\})/g, 'transactionAsync'));
    changed += 1;
  }
  console.log('rename-tx files:', changed);
}
