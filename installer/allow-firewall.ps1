<#
  Creates Windows Firewall inbound rules that let phones on the office LAN and
  on the tailnet reach the Amin-Lab server port (default 3000).
  Only these ranges are opened: LocalSubnet and 100.64.0.0/10 (Tailscale).

  The rules are idempotent (existing rules with the same name are replaced),
  and -Remove deletes them (used by the uninstaller).
  Requires administrator rights; silently does nothing useful otherwise.

  Usage:
    powershell -ExecutionPolicy Bypass -NoProfile -File allow-firewall.ps1 -Prefix "Amin-Lab Genie"
    powershell -ExecutionPolicy Bypass -NoProfile -File allow-firewall.ps1 -Prefix "Amin-Lab Genie" -Remove
#>
[CmdletBinding()]
param(
  [int]$Port = 3000,
  [string]$Prefix = 'Amin-Lab Genie',
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'

$targets = @(
  @{ Name = "$Prefix LAN $Port"; Remote = 'LocalSubnet' },
  @{ Name = "$Prefix Tailscale"; Remote = '100.64.0.0/10' }
)

foreach ($t in $targets) {
  try {
    Get-NetFirewallRule -DisplayName $t.Name -ErrorAction SilentlyContinue |
      Remove-NetFirewallRule -ErrorAction SilentlyContinue
    if ($Remove) {
      Write-Host "removed: $($t.Name)"
      continue
    }
    New-NetFirewallRule -DisplayName $t.Name -Direction Inbound -Action Allow `
      -Protocol TCP -LocalPort $Port -RemoteAddress $t.Remote `
      -Profile Any -Enabled True | Out-Null
    Write-Host "created: $($t.Name) (TCP $Port from $($t.Remote))"
  }
  catch {
    # Best effort: the installer must not fail when the firewall service is
    # disabled or locked down by group policy.
    Write-Warning "firewall rule '$($t.Name)' failed: $($_.Exception.Message)"
  }
}

exit 0
