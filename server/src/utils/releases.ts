export type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
};

/** أحدث إصدار منشور غير مسودة وغير prerelease، وإلا أول عنصر. */
export function pickLatestRelease(releases: GitHubRelease[]): GitHubRelease | undefined {
  return releases.find((item) => !item.draft && !item.prerelease) ?? releases[0];
}

/** v1.5.5-1 → 1.5.5، حتى تعمل وسوم الإصدارات التصحيحية. */
export function releaseVersion(tagName: string | undefined): string {
  return String(tagName ?? '').replace(/^v/, '').split('-')[0];
}
