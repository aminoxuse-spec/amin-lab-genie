# Installs a per-user Startup shortcut that launches the Amin-Lab server hidden.
# Fallback for machines where the "Amin-Lab Genie Server" scheduled task cannot be enabled.
[CmdletBinding()]
param(
  [string]$AppDir = 'C:\Program Files\Amin-Lab Genie',
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$node = Join-Path $AppDir 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $node)) { throw "node.exe not found under $AppDir" }
if (-not (Test-Path -LiteralPath (Join-Path $AppDir 'server\dist\index.js'))) { throw "server\dist\index.js not found under $AppDir" }

$dataDir = Join-Path $env:LOCALAPPDATA 'Amin-Lab Genie'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$vbs = Join-Path $dataDir 'start-server.vbs'

$vbsContent = @'
On Error Resume Next
Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
http.setTimeouts 500, 500, 500, 500
http.Open "GET", "http://127.0.0.1:__PORT__/api/health", False
http.Send
If Err.Number = 0 Then
  If http.Status = 200 Then WScript.Quit
End If
Err.Clear
On Error GoTo 0

Set sh = CreateObject("WScript.Shell")
sh.Environment("PROCESS")("PORT") = "__PORT__"
sh.Environment("PROCESS")("HOST") = "0.0.0.0"
sh.CurrentDirectory = "__APPDIR__"
sh.Run """__NODE__"" ""server\dist\index.js""", 0, False
'@
$vbsContent = $vbsContent.Replace('__PORT__', [string]$Port).Replace('__APPDIR__', $AppDir).Replace('__NODE__', $node)
Set-Content -LiteralPath $vbs -Value $vbsContent -Encoding ASCII

$startup = [Environment]::GetFolderPath('Startup')
$linkPath = Join-Path $startup 'Amin-Lab Genie Server.lnk'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($linkPath)
$link.TargetPath = $vbs
$link.WorkingDirectory = $AppDir
$icon = Join-Path $AppDir 'app.ico'
if (Test-Path -LiteralPath $icon) { $link.IconLocation = $icon }
$link.Description = 'Amin-Lab Genie Server'
$link.WindowStyle = 7
$link.Save()

Write-Host "Startup shortcut: $linkPath"
Write-Host "Launcher: $vbs"
