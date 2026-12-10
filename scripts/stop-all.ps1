# Stop the frontend, backend and local PostgreSQL started by start-all.ps1.
$Root = Split-Path -Parent $PSScriptRoot
foreach ($port in 5173, 8000) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
# uvicorn --reload runs a parent watcher process; stop it too.
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*uvicorn app.main:app*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
& (Join-Path $Root '.dev\pgsql\bin\pg_ctl.exe') -D (Join-Path $Root '.dev\pgdata') -w stop
