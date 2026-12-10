<#
.SYNOPSIS
  Deploy the AI Career Intelligence Platform to Google Cloud (Cloud Run + Cloud SQL PostgreSQL 17 + Cloud Storage).

.DESCRIPTION
  Safe to re-run: existing resources are reused. Creates (in -Region):
    - Artifact Registry repo "aicip" for images (built with Cloud Build)
    - Cloud SQL PostgreSQL 17 instance "aicip-db" (db-f1-micro, Enterprise edition) with database/user "aicip"
    - Cloud Storage bucket "<project>-aicip-data" mounted at /mnt/data (resumes, offer PDFs, datasets, models)
    - Secret Manager secrets: aicip-database-url, aicip-jwt-secret, aicip-admin-password
    - Service account "aicip-run" with least-privilege roles
    - Cloud Run services "aicip-api" and "aicip-web", and Cloud Run job "aicip-setup" (migrations + bootstrap)

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File deploy/gcp-deploy.ps1 -ProjectId my-project -Region asia-south1
#>
param(
    [Parameter(Mandatory = $true)][string]$ProjectId,
    [string]$Region = 'asia-south1',
    [string]$AdminEmail = 'admin@aicip.example',
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Gcloud = Join-Path $Root '.dev\google-cloud-sdk\bin\gcloud.cmd'
if (-not (Test-Path $Gcloud)) { $Gcloud = 'gcloud' }

function G {
    # Run gcloud; throw on failure. Returns stdout.
    $out = & $Gcloud @args 2>&1
    if ($LASTEXITCODE -ne 0) { throw "gcloud $($args -join ' ') failed:`n$($out | Out-String)" }
    return $out
}
function Exists { & $Gcloud @args *> $null; return $LASTEXITCODE -eq 0 }
function Secret([int]$bytes = 24) {
    $b = New-Object byte[] $bytes; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    ([Convert]::ToBase64String($b) -replace '[+/=]', '')
}
function Set-Secret([string]$name, [string]$value) {
    $tmp = New-TemporaryFile
    try {
        [IO.File]::WriteAllText($tmp, $value)
        if (-not (Exists secrets describe $name)) { G secrets create $name --replication-policy=automatic | Out-Null }
        G secrets versions add $name --data-file=$tmp | Out-Null
    } finally { Remove-Item $tmp -Force }
}
function Step([string]$m) { Write-Host "`n==> $m" -ForegroundColor Cyan }

$Repo = "$Region-docker.pkg.dev/$ProjectId/aicip"
$Bucket = "$ProjectId-aicip-data"
$Sa = "aicip-run@$ProjectId.iam.gserviceaccount.com"
$Instance = 'aicip-db'
$Conn = "${ProjectId}:${Region}:$Instance"
$Tag = Get-Date -Format 'yyyyMMdd-HHmmss'

Step "Project $ProjectId, region $Region"
G config set project $ProjectId | Out-Null
G config set run/region $Region | Out-Null
$ProjectNumber = (G projects describe $ProjectId --format='value(projectNumber)').Trim()

Step 'Enabling APIs'
G services enable run.googleapis.com sqladmin.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com `
    secretmanager.googleapis.com storage.googleapis.com iam.googleapis.com | Out-Null

Step 'Artifact Registry, bucket, service account'
if (-not (Exists artifacts repositories describe aicip --location=$Region)) {
    G artifacts repositories create aicip --repository-format=docker --location=$Region | Out-Null
}
if (-not (Exists storage buckets describe "gs://$Bucket")) {
    G storage buckets create "gs://$Bucket" --location=$Region --uniform-bucket-level-access --public-access-prevention | Out-Null
}
if (-not (Exists iam service-accounts describe $Sa)) {
    G iam service-accounts create aicip-run --display-name='AI Career Intelligence runtime' | Out-Null
    Start-Sleep 10
}
foreach ($role in 'roles/cloudsql.client', 'roles/secretmanager.secretAccessor') {
    G projects add-iam-policy-binding $ProjectId --member="serviceAccount:$Sa" --role=$role --condition=None | Out-Null
}
G storage buckets add-iam-policy-binding "gs://$Bucket" --member="serviceAccount:$Sa" --role=roles/storage.objectAdmin | Out-Null
# Cloud Build runs as the default compute service account in new projects; let it push images and write logs.
$BuildSa = "$ProjectNumber-compute@developer.gserviceaccount.com"
foreach ($role in 'roles/artifactregistry.writer', 'roles/logging.logWriter', 'roles/storage.objectViewer') {
    G projects add-iam-policy-binding $ProjectId --member="serviceAccount:$BuildSa" --role=$role --condition=None | Out-Null
}

Step 'Cloud SQL PostgreSQL 17 (first creation takes about 10 minutes)'
if (-not (Exists sql instances describe $Instance)) {
    G sql instances create $Instance --database-version=POSTGRES_17 --edition=ENTERPRISE --tier=db-f1-micro `
        --region=$Region --storage-size=10 --storage-auto-increase --backup-start-time=20:00 | Out-Null
}
if (-not (Exists sql databases describe aicip --instance=$Instance)) { G sql databases create aicip --instance=$Instance | Out-Null }
$needDbSecret = -not (Exists secrets describe aicip-database-url)
if ($needDbSecret) {
    $dbPass = Secret
    if (Exists sql users list --instance=$Instance --filter='name=aicip' --format='value(name)') {
        G sql users set-password aicip --instance=$Instance --password=$dbPass | Out-Null
    }
    $users = (G sql users list --instance=$Instance --format='value(name)') -join ' '
    if ($users -notmatch '\baicip\b') { G sql users create aicip --instance=$Instance --password=$dbPass | Out-Null }
    Set-Secret aicip-database-url "postgresql+psycopg://aicip:$dbPass@/aicip?host=/cloudsql/$Conn"
}
if (-not (Exists secrets describe aicip-jwt-secret)) { Set-Secret aicip-jwt-secret (Secret 48) }
if (-not (Exists secrets describe aicip-admin-password)) { Set-Secret aicip-admin-password ("Adm-" + (Secret 15)) }

$ApiImage = "$Repo/api:$Tag"
$WebImage = "$Repo/web:$Tag"
$Common = @(
    "--service-account=$Sa", "--set-cloudsql-instances=$Conn",
    "--add-volume=name=data,type=cloud-storage,bucket=$Bucket", '--add-volume-mount=volume=data,mount-path=/mnt/data',
    '--set-secrets=DATABASE_URL=aicip-database-url:latest,JWT_SECRET_KEY=aicip-jwt-secret:latest,ADMIN_PASSWORD=aicip-admin-password:latest'
)
$EnvBase = 'ENVIRONMENT=production,STORAGE_DIR=/mnt/data/storage,MODELS_DIR=/mnt/data/models,DATASETS_DIR=/mnt/data/datasets,EMAIL_BACKEND=log,RATE_LIMIT_AUTH_PER_MINUTE=20'

if (-not $SkipBuild) {
    Step 'Building backend image with Cloud Build (10-20 minutes: PyTorch + embedding model)'
    G builds submit $Root --config="$Root\deploy\cloudbuild.yaml" --region=$Region `
        --substitutions="_IMAGE=$ApiImage,_DOCKERFILE=deploy/backend.Dockerfile" | Out-Null
} else {
    $ApiImage = (G run services describe aicip-api --format='value(spec.template.spec.containers[0].image)').Trim()
}

Step 'Running migrations + bootstrap job (seed, agent instructions, RAG index, training, benchmarks)'
$jobArgs = @('--image', $ApiImage, '--memory=4Gi', '--cpu=2', '--task-timeout=3600', '--max-retries=0', "--set-env-vars=$EnvBase") + $Common
if (Exists run jobs describe aicip-setup) { G run jobs update aicip-setup @jobArgs | Out-Null } else { G run jobs create aicip-setup @jobArgs | Out-Null }
G run jobs execute aicip-setup --wait --command=sh --args='-c,alembic upgrade head && python -m app.cli bootstrap > /tmp/out.json && echo bootstrap-ok' | Out-Null
# Admin account (idempotent: an existing account is left unchanged).
& $Gcloud run jobs execute aicip-setup --wait --command=sh --args="-c,python -m app.cli create-user --email $AdminEmail --name Administrator --role admin --password `"`$ADMIN_PASSWORD`" || true" *> $null

Step 'Deploying API service'
G run deploy aicip-api --image=$ApiImage --memory=4Gi --cpu=2 --concurrency=20 --min-instances=0 --max-instances=2 --timeout=300 `
    --cpu-boost --allow-unauthenticated --execution-environment=gen2 "--set-env-vars=$EnvBase,CORS_ORIGINS=https://placeholder.invalid" @Common | Out-Null
$ApiUrl = (G run services describe aicip-api --format='value(status.url)').Trim()

if (-not $SkipBuild -or -not (Exists run services describe aicip-web)) {
    Step 'Building and deploying frontend'
    G builds submit "$Root\frontend" --config="$Root\deploy\cloudbuild.yaml" --region=$Region `
        --substitutions="_IMAGE=$WebImage,_DOCKERFILE=Dockerfile.cloudrun,_API_URL=$ApiUrl/api" | Out-Null
    G run deploy aicip-web --image=$WebImage --memory=256Mi --cpu=1 --min-instances=0 --max-instances=3 --allow-unauthenticated | Out-Null
}
$WebUrl = (G run services describe aicip-web --format='value(status.url)').Trim()

Step 'Pointing API CORS and links at the frontend URL'
G run services update aicip-api "--update-env-vars=CORS_ORIGINS=$WebUrl,FRONTEND_URL=$WebUrl" | Out-Null

Step 'Smoke test'
$health = Invoke-RestMethod "$ApiUrl/api/health" -TimeoutSec 180
$web = Invoke-WebRequest -UseBasicParsing $WebUrl -TimeoutSec 60
Write-Host "API health: $($health | ConvertTo-Json -Compress)"
Write-Host "Frontend: HTTP $($web.StatusCode)"
Write-Host "`nFrontend: $WebUrl`nAPI:      $ApiUrl/api`nAdmin:    $AdminEmail (password: gcloud secrets versions access latest --secret=aicip-admin-password)" -ForegroundColor Green
