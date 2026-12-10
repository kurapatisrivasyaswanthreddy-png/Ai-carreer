<#
.SYNOPSIS
  Run backend tasks with the local environment set up (libpq on PATH, venv Python).

.EXAMPLE
  ./scripts/dev-backend.ps1 setup     # create venv, install requirements
  ./scripts/dev-backend.ps1 migrate   # alembic upgrade head
  ./scripts/dev-backend.ps1 serve     # uvicorn with reload on http://localhost:8000
  ./scripts/dev-backend.ps1 test      # pytest against TEST_DATABASE_URL
#>
param([Parameter(Mandatory = $true)][ValidateSet('setup', 'migrate', 'serve', 'test')][string]$Command)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'backend'
$Python = Join-Path $Backend '.venv\Scripts\python.exe'

# psycopg falls back to its pure-Python implementation, which loads libpq.dll from the
# portable PostgreSQL install. This avoids compiled wheels that Windows Smart App Control
# may block on some machines.
$env:PATH = "$(Join-Path $Root '.dev\pgsql\bin');$env:PATH"
# Cache the embedding model (sentence-transformers/all-MiniLM-L6-v2) inside the repo's git-ignored .dev folder.
if (-not $env:HF_HOME) { $env:HF_HOME = Join-Path $Root '.dev\hf' }

Push-Location $Backend
try {
    switch ($Command) {
        'setup' {
            if (-not (Test-Path $Python)) { python -m venv .venv }
            & $Python -m pip install --upgrade pip
            & $Python -m pip install -r requirements.txt
            # SQLAlchemy's Cython extensions can be blocked by Smart App Control; use the pure-Python build.
            $env:DISABLE_SQLALCHEMY_CEXT = '1'
            & $Python -m pip install --force-reinstall --no-deps --no-binary sqlalchemy --no-cache-dir 'sqlalchemy>=2.0,<3'
        }
        'migrate' { & $Python -m alembic upgrade head }
        'serve' { & $Python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000 }
        'test' { & $Python -m pytest }
    }
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
