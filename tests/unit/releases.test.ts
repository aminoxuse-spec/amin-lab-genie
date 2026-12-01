import test from 'node:test';
import assert from 'node:assert/strict';
import { pickLatestRelease, releaseVersion, installerAsset, assetSha256 } from '../../server/src/utils/releases.ts';

test('كشف التحديث يتجاهل المسودات وprerelease ويأخذ أول إصدار منشور', () => {
  const releases = [
    { tag_name: 'v1.6.0', draft: true, prerelease: false },
    { tag_name: 'v1.5.6', draft: false, prerelease: true },
    { tag_name: 'v1.5.5-1', draft: false, prerelease: false, html_url: 'https://example.test/v1.5.5-1' },
    { tag_name: 'v1.5.5', draft: false, prerelease: false },
  ];
  const latest = pickLatestRelease(releases);
  assert.equal(latest?.tag_name, 'v1.5.5-1');
  assert.equal(latest?.html_url, 'https://example.test/v1.5.5-1');
});

test('وسم إصدار تصحيحي يعطي النسخة الأساسية', () => {
  assert.equal(releaseVersion('v1.5.5-1'), '1.5.5');
  assert.equal(releaseVersion('1.5.5'), '1.5.5');
  assert.equal(releaseVersion(undefined), '');
});

test('اختيار أصل المثبت واستخراج SHA-256', () => {
  const release = {
    tag_name: 'v1.5.5-1',
    assets: [
      { name: 'Amin-Lab-Genie-Sale-Setup-1.5.5.exe', digest: 'sha256:abc' },
      { name: 'Amin-Lab-Genie-Setup-1.5.5.exe', browser_download_url: 'https://example.test/setup.exe', digest: 'sha256:DEF' },
    ],
  };
  const asset = installerAsset(release);
  assert.equal(asset?.name, 'Amin-Lab-Genie-Setup-1.5.5.exe');
  assert.equal(assetSha256(asset), 'def');
});
