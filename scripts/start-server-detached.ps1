<#
.SYNOPSIS
  Register "Amin-Lab Genie Server" as a detached (hidden-window) task that
  starts the installed app's server at logon. Safe to re-run (idempotent).
#>
param(
  [string]$AppDir = 'C:\Program Files\Amin-Lab Genie',
  [int]$Port = 3000
)

$node = Join-Path $AppDir 'runtime\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
$script = Join-Path $AppDir 'server\dist\index.js'
if (-not (Test-Path $script)) { Write-Error "server\\dist\\index.js not found under $AppDir"; exit 1 }

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -WindowStyle Hidden -Command `"`$env:PORT='$Port'; `$env:HOST='0.0.0.0'; Set-Location '$AppDir'; & '$node' 'server/dist/index.js'`"" `
  -WorkingDirectory $AppDir
$trigger = New-ScheduledTaskTrigger -AtLogon -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Hidden
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Limited

try {
  Register-ScheduledTask -TaskName 'Amin-Lab Genie Server' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force -ErrorAction Stop | Out-Null
  Write-Host "Registered 'Amin-Lab Genie Server' (port $Port, at logon, detached)."
} catch {
  Write-Error "Failed to register task: $($_.Exception.Message)"
  exit 1
}
