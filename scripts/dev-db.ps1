<#
.SYNOPSIS
  Manage a local, portable PostgreSQL 17 cluster for development (no Docker, no admin rights).

.DESCRIPTION
  Binaries live in .dev\pgsql (downloaded from EnterpriseDB), data in .dev\pgdata.
  Both folders are git-ignored. On first `init`, a random password for the app role is
  generated and written to the repository .env file (also git-ignored).

.EXAMPLE
  ./scripts/dev-db.ps1 init     # download binaries if missing, create cluster, role and database
  ./scripts/dev-db.ps1 start
  ./scripts/dev-db.ps1 stop
  ./scripts/dev-db.ps1 status
#>
param(
    [Parameter(Mandatory = $true)][ValidateSet('init', 'start', 'stop', 'status')][string]$Command,
    [int]$Port = 5432
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$DevDir = Join-Path $Root '.dev'
$PgBin = Join-Path $DevDir 'pgsql\bin'
$PgData = Join-Path $DevDir 'pgdata'
$PgLog = Join-Path $DevDir 'postgres.log'
$EnvFile = Join-Path $Root '.env'
$PgVersion = '17.6-1'
$DbName = 'aicip'
$DbUser = 'aicip'

function Install-Binaries {
    if (Test-Path (Join-Path $PgBin 'pg_ctl.exe')) { return }
    New-Item -ItemType Directory -Force $DevDir | Out-Null
    $zip = Join-Path $DevDir 'pgsql.zip'
    Write-Host "Downloading PostgreSQL $PgVersion binaries (~330 MB)..."
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -OutFile $zip `
        -Uri "https://get.enterprisedb.com/postgresql/postgresql-$PgVersion-windows-x64-binaries.zip"
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $DevDir)
    Remove-Item $zip
}

function New-Secret([int]$bytes = 24) {
    $buf = New-Object byte[] $bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
    return ([Convert]::ToBase64String($buf) -replace '[+/=]', '')
}

function Write-EnvFile([string]$dbPassword) {
    if (Test-Path $EnvFile) {
        Write-Host ".env already exists; leaving it unchanged. DATABASE_URL must use password for role '$DbUser'."
        return $false
    }
    $template = Get-Content (Join-Path $Root '.env.example') -Raw
    $base = "postgresql+psycopg://${DbUser}:${dbPassword}@localhost:$Port"
    $template = $template -replace '(?m)^DATABASE_URL=.*$', "DATABASE_URL=$base/$DbName"
    $template = $template -replace '(?m)^TEST_DATABASE_URL=.*$', "TEST_DATABASE_URL=$base/${DbName}_test"
    $template = $template -replace '(?m)^POSTGRES_PASSWORD=.*$', "POSTGRES_PASSWORD=$dbPassword"
    $template = $template -replace '(?m)^JWT_SECRET_KEY=.*$', "JWT_SECRET_KEY=$(New-Secret 48)"
    Set-Content -Path $EnvFile -Value $template -NoNewline -Encoding utf8
    Write-Host "Wrote $EnvFile"
    return $true
}

function Invoke-Psql([string]$sql, [string]$db = 'postgres') {
    & (Join-Path $PgBin 'psql.exe') -X -q -v ON_ERROR_STOP=1 -h localhost -p $Port -U postgres -d $db -c $sql
    if ($LASTEXITCODE -ne 0) { throw "psql failed: $sql" }
}

function Start-Cluster {
    # Run pg_ctl in its own hidden console: if it inherited our stdout pipe, the long-running
    # postgres child would keep that pipe open and callers piping this script would hang.
    $proc = Start-Process -FilePath (Join-Path $PgBin 'pg_ctl.exe') -WindowStyle Hidden -PassThru `
        -ArgumentList @('-D', "`"$PgData`"", '-l', "`"$PgLog`"", '-o', "`"-p $Port -c listen_addresses=localhost`"", '-w', 'start')
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) { throw "pg_ctl start failed; see $PgLog" }
    Write-Host "PostgreSQL running on localhost:$Port"
}

switch ($Command) {
    'init' {
        Install-Binaries
        if (Test-Path (Join-Path $PgData 'PG_VERSION')) {
            Write-Host "Cluster already initialised at $PgData"
            return
        }
        # Superuser 'postgres' uses trust auth on localhost only; the app role uses SCRAM.
        & (Join-Path $PgBin 'initdb.exe') -D $PgData -U postgres -E UTF8 --locale=C `
            --auth-local=trust --auth-host=scram-sha-256 | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
        # Allow the superuser in over loopback TCP without a password (dev only).
        $hba = Join-Path $PgData 'pg_hba.conf'
        $lines = @(
            'host all postgres 127.0.0.1/32 trust',
            'host all postgres ::1/128 trust'
        ) + (Get-Content $hba)
        Set-Content -Path $hba -Value $lines -Encoding ascii

        Start-Cluster
        $password = New-Secret
        if (-not (Write-EnvFile $password)) {
            # .env exists: reuse the password already in it.
            $existing = (Select-String -Path $EnvFile -Pattern '^POSTGRES_PASSWORD=(.+)$').Matches.Groups[1].Value
            if (-not $existing) { throw ".env has no POSTGRES_PASSWORD; add one or delete .env and rerun init" }
            $password = $existing.Trim()
        }
        Invoke-Psql "CREATE ROLE $DbUser LOGIN PASSWORD '$password';"
        Invoke-Psql "CREATE DATABASE $DbName OWNER $DbUser;"
        Invoke-Psql "CREATE DATABASE ${DbName}_test OWNER $DbUser;"
        Write-Host "Created role '$DbUser' and databases '$DbName', '${DbName}_test' on port $Port"
    }
    'start' { Start-Cluster }
    'stop' { & (Join-Path $PgBin 'pg_ctl.exe') -D $PgData -w stop }
    'status' { & (Join-Path $PgBin 'pg_ctl.exe') -D $PgData status }
}
