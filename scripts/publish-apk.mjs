#!/usr/bin/env node
/**
 * ينشر APK تطبيق الأساتذة تلقائياً:
 *  1) يبني نسخة release (بـ --build).
 *  2) ينسخها إلى dist/Amin-Lab-Teachers-<الإصدار>-release.apk
 *  3) ينسخها إلى مجلد التحميل الذي يخدمه الخادم (data/client/downloads افتراضياً).
 *
 * الاستخدام:
 *   node scripts/publish-apk.mjs            # نشر آخر بناء موجود
 *   node scripts/publish-apk.mjs --build    # بناء ثم نشر
 *
 * متغيرات اختيارية:
 *   APK_PUBLISH_DIR  مجلد الخادم (افتراضي: C:\Program Files\Amin-Lab Genie\data\client\downloads)
 *   APK_PUBLIC_BASE  أصل الروابط للطباعة (افتراضي: http://100.111.68.27:3000)
 */
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const androidDir = join(root, 'android');
const builtApk = join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const gradleFile = join(androidDir, 'app', 'build.gradle.kts');

function fail(message) {
  console.error('✖ ' + message);
  process.exit(1);
}

function gradleValue(key) {
  const text = readFileSync(gradleFile, 'utf8');
  const match = text.match(new RegExp(key + '\\s*=\\s*"?([^"\\n]+)"?'));
  if (!match) fail('لم أجد ' + key + ' في build.gradle.kts');
  return match[1].trim();
}

function build() {
  const javaHome = process.env.JAVA_HOME || join(root, 'tools', 'jdk');
  const androidHome = process.env.ANDROID_HOME || join(root, 'tools', 'sdk');
  if (!existsSync(javaHome)) fail('JDK غير موجود: ' + javaHome);
  if (!existsSync(androidHome)) fail('Android SDK غير موجود: ' + androidHome);
  const gradlew = process.platform === 'win32'
    ? join(androidDir, 'gradlew.bat')
    : join(androidDir, 'gradlew');
  console.log('› بناء APK (assembleRelease)…');
  const result = spawnSync(gradlew, ['assembleRelease', '--no-daemon'], {
    cwd: androidDir,
    stdio: 'inherit',
    env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: androidHome },
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) fail('فشل بناء APK (exit ' + result.status + ')');
}

function sha256(file) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolveHash(hash.digest('hex')))
      .on('error', reject);
  });
}

const versionName = gradleValue('versionName');
const versionCode = gradleValue('versionCode');
const fileName = `Amin-Lab-Teachers-${versionName}-release.apk`;

if (process.argv.includes('--build')) build();
if (!existsSync(builtApk)) {
  fail('لا يوجد APK مبني في ' + builtApk + ' — شغّل مع --build');
}

const distDir = join(root, 'dist');
mkdirSync(distDir, { recursive: true });
const distApk = join(distDir, fileName);
copyFileSync(builtApk, distApk);

const publishDir =
  process.env.APK_PUBLISH_DIR ||
  (process.platform === 'win32'
    ? join('C:', 'Program Files', 'Amin-Lab Genie', 'data', 'client', 'downloads')
    : join(root, 'data', 'client', 'downloads'));
mkdirSync(publishDir, { recursive: true });
const servedApk = join(publishDir, fileName);
copyFileSync(builtApk, servedApk);

const size = statSync(servedApk).size;
const digest = await sha256(servedApk);
const base = (process.env.APK_PUBLIC_BASE || 'http://100.111.68.27:3000').replace(/\/+$/, '');

console.log('');
console.log('✅ نُشر التطبيق v' + versionName + ' (versionCode ' + versionCode + ')');
console.log('   dist:   ' + distApk);
console.log('   خادم:   ' + servedApk);
console.log('   رابط:   ' + base + '/downloads/' + fileName);
console.log('   حجم:    ' + size + ' بايت');
console.log('   SHA256: ' + digest);
