# Run in a second terminal alongside the API. Loads the same env as start_backend_strict.ps1
# so EXPERTEASE_REDIS_URL and EXPERTEASE_POSTGRES_DSN are set.
#
# From repo root:
#   powershell -ExecutionPolicy Bypass -File scripts/start_ingestion_worker.ps1

param(
    [string]$EnvFile = ".env.local.backend",
    [double]$PollIntervalS = 0.5
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

function Set-EnvFromFile {
    param([string]$Path)
    if (-not (Test-Path $Path)) {
        Write-Host "Env file not found: $Path" -ForegroundColor Yellow
        return
    }
    Write-Host "Loading env from $Path" -ForegroundColor Cyan
    Get-Content $Path | ForEach-Object {
        $line = $_.Trim()
        if (-not $line -or $line.StartsWith("#")) { return }
        $parts = $line -split "=", 2
        if ($parts.Count -ne 2) { return }
        $key = $parts[0].Trim()
        $value = $parts[1].Trim()
        [Environment]::SetEnvironmentVariable($key, $value, "Process")
    }
}

function Set-EnvDefault {
    param([string]$Key, [string]$Value)
    $current = [Environment]::GetEnvironmentVariable($Key, "Process")
    if ([string]::IsNullOrWhiteSpace($current)) {
        [Environment]::SetEnvironmentVariable($Key, $Value, "Process")
    }
}

$envPath = if ([System.IO.Path]::IsPathRooted($EnvFile)) { $EnvFile } else { Join-Path $RepoRoot $EnvFile }
Set-EnvFromFile -Path $envPath

Set-EnvDefault -Key "PYTHONPATH" -Value "src"
Set-EnvDefault -Key "EXPERTEASE_POSTGRES_DSN" -Value "postgresql://expertease:expertease@localhost:5433/expertease"
Set-EnvDefault -Key "EXPERTEASE_REDIS_URL" -Value "redis://localhost:6379/0"
Set-EnvDefault -Key "EXPERTEASE_REDIS_JOBS_KEY" -Value "expertease:jobs:ingestion"
Set-EnvDefault -Key "EXPERTEASE_REDIS_JOBS_DLQ_KEY" -Value "expertease:jobs:ingestion:dlq"

if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable("EXPERTEASE_REDIS_URL", "Process"))) {
    throw "EXPERTEASE_REDIS_URL is still empty. Set it in $EnvFile or use defaults (Redis container on 6379)."
}

$redisUrl = [Environment]::GetEnvironmentVariable("EXPERTEASE_REDIS_URL", "Process")
Write-Host "Ingestion worker (poll $($PollIntervalS)s). Redis: $redisUrl" -ForegroundColor Green
python -m expertease.workers.ingestion_worker --poll-interval-s $PollIntervalS
