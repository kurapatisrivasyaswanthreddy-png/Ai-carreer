<#
.SYNOPSIS
  Start the local database, backend API and frontend, each detached so they keep running after this window closes.
  Then open http://localhost:5173.  Stop everything with: ./scripts/stop-all.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/start-all.ps1
#>
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Dev = Join-Path $Root '.dev'

function Test-Port([int]$port) {
    [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

# Win32_Process.Create starts processes outside this shell's job, so they survive when the shell exits.
function Start-Detached([string]$commandLine, [string]$workDir) {
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $commandLine; CurrentDirectory = $workDir }
    if ($r.ReturnValue -ne 0) { throw "Failed to start: $commandLine (code $($r.ReturnValue))" }
}

function Wait-Port([int]$port, [int]$seconds, [string]$name) {
    for ($i = 0; $i -lt $seconds; $i++) {
        if (Test-Port $port) { Write-Host "$name is running on port $port"; return }
        Start-Sleep 1
    }
    throw "$name did not start on port $port within $seconds s; see logs in $Dev"
}

if (Test-Port 5432) { Write-Host 'PostgreSQL already running' } else {
    $pgCtl = Join-Path $Dev 'pgsql\bin\pg_ctl.exe'
    Start-Detached "`"$pgCtl`" -D `"$Dev\pgdata`" -l `"$Dev\postgres.log`" -o `"-p 5432 -c listen_addresses=localhost`" start" $Root
    Wait-Port 5432 30 'PostgreSQL'
}

if (Test-Port 8000) { Write-Host 'Backend already running' } else {
    Start-Detached "cmd.exe /c `"`"$Root\scripts\run-backend.cmd`"`"" $Root
    Wait-Port 8000 90 'Backend API'
}

if (Test-Port 5173) { Write-Host 'Frontend already running' } else {
    Start-Detached "cmd.exe /c npm.cmd run dev > `"$Dev\frontend.log`" 2>&1" (Join-Path $Root 'frontend')
    Wait-Port 5173 60 'Frontend'
}

Start-Process 'http://localhost:5173'
