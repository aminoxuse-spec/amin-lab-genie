param(
  [string]$Source = (Split-Path -Parent $PSScriptRoot),
  [string]$Destination = 'C:\Program Files\Amin-Lab Genie',
  [switch]$StopOnly
)

$ErrorActionPreference = 'Stop'
$logDir = Join-Path $Source 'artifacts'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'installed-update.log'
Set-Content -Path $log -Value "=== Amin-Lab installed update $(Get-Date -Format o) ==="

function Write-Log([string]$message) {
  $line = "$(Get-Date -Format o) $message"
  Add-Content -Path $log -Value $line
  Write-Output $line
}

try {
  if (-not (Test-Path (Join-Path $Destination 'server\dist\index.js'))) {
    throw "Installation not found: $Destination"
  }

  $processes = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.ExecutablePath -eq (Join-Path $Destination 'runtime\node.exe') }
  foreach ($process in $processes) {
    Write-Log "stopping server PID $($process.ProcessId)"
    Stop-Process -Id $process.ProcessId -Force
  }
  Start-Sleep -Seconds 2

  if ($StopOnly) {
    Write-Log 'STOP OK'
    exit 0
  }

  Copy-Item (Join-Path $Source 'server\dist\*') (Join-Path $Destination 'server\dist\') -Recurse -Force
  Copy-Item (Join-Path $Source 'server\package.json') (Join-Path $Destination 'server\package.json') -Force
  Copy-Item (Join-Path $Source 'server\src\license-public.key') (Join-Path $Destination 'server\dist\license-public.key') -Force
  Copy-Item (Join-Path $Source 'client\src\*') (Join-Path $Destination 'data\client\') -Recurse -Force
  Write-Log 'server/dist + license-public.key + client overlay copied'

  Start-Process -FilePath (Join-Path $Destination 'runtime\node.exe') `
    -ArgumentList 'server\dist\index.js' `
    -WorkingDirectory $Destination `
    -WindowStyle Hidden

  $health = $null
  for ($attempt = 0; $attempt -lt 30; $attempt += 1) {
    Start-Sleep -Milliseconds 500
    try {
      $health = Invoke-RestMethod 'http://127.0.0.1:3000/api/health' -TimeoutSec 2
      if ($health.ok) { break }
    } catch { }
  }
  if (-not $health -or -not $health.ok) { throw 'Health check failed after restart' }
  Write-Log "health OK version=$($health.version)"

  $institution = Invoke-RestMethod 'http://127.0.0.1:3000/api/institution' -TimeoutSec 3
  Write-Log "institution logo=$($institution.institution.logo)"
  if ($institution.institution.logo -like '/api/institution/logo*') {
    $response = Invoke-WebRequest -UseBasicParsing ("http://127.0.0.1:3000" + $institution.institution.logo) -TimeoutSec 3
    Write-Log "logo status=$($response.StatusCode) type=$($response.Headers['Content-Type']) bytes=$($response.RawContentLength)"
  }

  Write-Log 'UPDATE OK'
} catch {
  Write-Log "UPDATE ERROR: $($_.Exception.Message)"
  exit 1
}
