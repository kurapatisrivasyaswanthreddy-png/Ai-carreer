<#
.SYNOPSIS
  Register Windows scheduled tasks that run the database, API and frontend at logon (no admin rights needed),
  start them now, and open the site. Remove with: ./scripts/install-autostart.ps1 -Remove
#>
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$tasks = [ordered]@{
    'AICIP-Database' = "`"$Root\.dev\pgsql\bin\pg_ctl.exe`" -D `"$Root\.dev\pgdata`" -l `"$Root\.dev\postgres.log`" -o `"-p 5432 -c listen_addresses=localhost`" start"
    'AICIP-Backend'  = "`"$Root\scripts\run-backend.cmd`""
    'AICIP-Frontend' = "`"$Root\scripts\run-frontend.cmd`""
}
foreach ($name in $tasks.Keys) {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
    if ($Remove) { continue }
    $action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$($tasks[$name])`"" -WorkingDirectory $Root
    # At logon, plus every 5 minutes: if the server was stopped, it is started again (a running one is left alone).
    $logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
    $trigger = @($logon, $repeat)
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
    Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Description 'AI Career Intelligence Platform (local)' | Out-Null
}
if ($Remove) { Write-Host 'Autostart tasks removed'; return }

function Test-Port([int]$p) { [bool](Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }
function Up([string]$task, [int]$port, [int]$wait) {
    if (-not (Test-Port $port)) { Start-ScheduledTask -TaskName $task }
    for ($i = 0; $i -lt $wait; $i++) { if (Test-Port $port) { Write-Host "$task running on port $port"; return }; Start-Sleep 1 }
    throw "$task did not start on port $port; see $Root\.dev"
}
Up 'AICIP-Database' 5432 30
Up 'AICIP-Backend' 8000 90
Up 'AICIP-Frontend' 5173 60
Start-Process 'http://localhost:5173'
