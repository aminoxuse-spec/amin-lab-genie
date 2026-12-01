param()

$ErrorActionPreference = 'Stop'
$vbs = Join-Path $env:LOCALAPPDATA 'Amin-Lab Genie\start-server.vbs'
if (-not (Test-Path $vbs)) {
  throw "Startup helper not found: $vbs"
}

$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
$trigger = New-ScheduledTaskTrigger -AtLogOn
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
$taskName = 'AminLabGenieServer'

Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Enable-ScheduledTask -TaskName $taskName | Out-Null
Write-Output "Registered and enabled: $taskName"