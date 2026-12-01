param(
  [Parameter(Mandatory = $true)]
  [string]$Installer,
  [string]$ChecksumFile
)

$ErrorActionPreference = 'Stop'
$resolvedInstaller = (Resolve-Path $Installer).Path
$name = Split-Path -Leaf $resolvedInstaller

if (-not $ChecksumFile) {
  $dir = Split-Path -Parent $resolvedInstaller
  $candidates = @(Get-ChildItem -Path $dir -Filter 'SHA256SUMS-*.txt' -ErrorAction SilentlyContinue)
  if ($candidates.Count -eq 0) {
    $candidates = @(Get-ChildItem -Path (Join-Path (Split-Path -Parent $dir) 'output') -Filter 'SHA256SUMS-*.txt' -ErrorAction SilentlyContinue)
  }
  if ($candidates.Count -eq 0) { throw 'No SHA256SUMS-*.txt found' }
  $versionMatch = [regex]::Match($name, 'Setup-(.+)\.exe$')
  $installerVersion = if ($versionMatch.Success) { $versionMatch.Groups[1].Value } else { '' }
  $exactName = if ($installerVersion) { 'SHA256SUMS-' + $installerVersion + '.txt' } else { '' }
  $chosen = $candidates | Where-Object { $_.Name -eq $exactName } | Select-Object -First 1
  if (-not $chosen) {
    $chosen = $candidates | Where-Object { (Get-Content $_.FullName) -match ([regex]::Escape($name)) } | Select-Object -First 1
  }
  if (-not $chosen) { $chosen = $candidates[0] }
  $ChecksumFile = $chosen.FullName
}

$expected = $null
foreach ($line in Get-Content $ChecksumFile) {
  if ($line -match '^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$') {
    if ($Matches[2].Trim() -eq $name) { $expected = $Matches[1].ToLowerInvariant(); break }
  }
}
if (-not $expected) { throw "No checksum for $name in $ChecksumFile" }

$actual = (Get-FileHash -Algorithm SHA256 -Path $resolvedInstaller).Hash.ToLowerInvariant()
if ($actual -eq $expected) {
  Write-Output "OK  $name"
  Write-Output "    SHA256: $actual"
  exit 0
}
Write-Output "FAIL $name"
Write-Output "    expected: $expected"
Write-Output "    actual:   $actual"
exit 1