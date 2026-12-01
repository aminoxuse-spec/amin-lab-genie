export type ReleaseAsset = {
  name?: string;
  browser_download_url?: string;
  digest?: string;
};

export type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: ReleaseAsset[];
};

/** المثبت الرئيسي (Setup) من أصول الإصدار. */
export function installerAsset(release: GitHubRelease | undefined): ReleaseAsset | undefined {
  const assets = release?.assets ?? [];
  return (
    assets.find((asset) => /^Amin-Lab-Genie-Setup-.*\.exe$/i.test(asset.name ?? '')) ??
    assets.find((asset) => /Setup-.*\.exe$/i.test(asset.name ?? ''))
  );
}

/** sha256:… → hex صغير. */
export function assetSha256(asset: ReleaseAsset | undefined): string {
  return String(asset?.digest ?? '').replace(/^sha256:/i, '').trim().toLowerCase();
}

/** أحدث إصدار منشور غير مسودة وغير prerelease، وإلا أول عنصر. */
export function pickLatestRelease(releases: GitHubRelease[]): GitHubRelease | undefined {
  return releases.find((item) => !item.draft && !item.prerelease) ?? releases[0];
}

/** v1.5.5-1 → 1.5.5، حتى تعمل وسوم الإصدارات التصحيحية. */
export function releaseVersion(tagName: string | undefined): string {
  return String(tagName ?? '').replace(/^v/, '').split('-')[0];
}
