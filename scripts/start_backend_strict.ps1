param(
    [string]$EnvFile = ".env.local.backend",
    [string]$BindHost = "127.0.0.1",
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"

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
    param(
        [string]$Key,
        [string]$Value
    )
    $current = [Environment]::GetEnvironmentVariable($Key, "Process")
    if ([string]::IsNullOrWhiteSpace($current)) {
        [Environment]::SetEnvironmentVariable($Key, $Value, "Process")
    }
}

Write-Host "Starting strict backend runner..." -ForegroundColor Green
Set-EnvFromFile -Path $EnvFile

# Required defaults for your local flow (containers up first, backend separate)
Set-EnvDefault -Key "PYTHONPATH" -Value "src"
Set-EnvDefault -Key "EXPERTEASE_SEED_AUTH_DEMO" -Value "false"
Set-EnvDefault -Key "EXPERTEASE_SEED_DEMO_DATA" -Value "false"
Set-EnvDefault -Key "EXPERTEASE_STRICT_TRUST_READS" -Value "true"
Set-EnvDefault -Key "EXPERTEASE_REQUIRE_AUTH" -Value "true"
Set-EnvDefault -Key "EXPERTEASE_RATE_LIMIT_PER_MIN" -Value "120"
Set-EnvDefault -Key "EXPERTEASE_TRUST_DB_PATH" -Value ".tmp/expertease_trust.db"
Set-EnvDefault -Key "EXPERTEASE_STATE_FILE" -Value ".tmp/expertease_state.json"

# Core production path defaults
Set-EnvDefault -Key "EXPERTEASE_POSTGRES_DSN" -Value "postgresql://expertease:expertease@localhost:5433/expertease"
Set-EnvDefault -Key "EXPERTEASE_REDIS_URL" -Value "redis://localhost:6379/0"
Set-EnvDefault -Key "EXPERTEASE_REDIS_JOBS_KEY" -Value "expertease:jobs:ingestion"
Set-EnvDefault -Key "EXPERTEASE_REDIS_JOBS_DLQ_KEY" -Value "expertease:jobs:ingestion:dlq"
Set-EnvDefault -Key "EXPERTEASE_ASYNC_INGESTION_ENABLED" -Value "true"
Set-EnvDefault -Key "EXPERTEASE_QUERY_ROUTER_SPECIAL_FLOWS_ENABLED" -Value "true"
Set-EnvDefault -Key "EXPERTEASE_OCR_ENABLED" -Value "true"
Set-EnvDefault -Key "EXPERTEASE_OCR_PROVIDER" -Value "local_ocr"
Set-EnvDefault -Key "EXPERTEASE_PAGEINDEX_RETRIEVAL_MODE" -Value "hybrid"

# Memory-first core (KB per-chat + cross-chat; Postgres migrations 0003+).
Set-EnvDefault -Key "EXPERTEASE_MEMORY_AGENTIC_CORE_ENABLED" -Value "true"
# Platform assistant rolling memory (separate table; migration 0005+). Independent of KB chat memory.
Set-EnvDefault -Key "EXPERTEASE_PLATFORM_ASSISTANT_MEMORY_ENABLED" -Value "true"

# Hybrid retriever: PageIndex span evidence size cap (code clamps if unset).
Set-EnvDefault -Key "EXPERTEASE_PAGEINDEX_SPAN_MAX_CHARS" -Value "12000"

# Assistants (platform bar + @xpert in threads); enable for full LLM paths when OPENAI_API_KEY is set.
Set-EnvDefault -Key "EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM" -Value "true"
Set-EnvDefault -Key "EXPERTEASE_ENABLE_DISCUSSION_XPERT_LLM" -Value "true"

# Optional (leave empty unless needed)
Set-EnvDefault -Key "EXPERTEASE_ENABLE_LLM_SYNTHESIS" -Value "false"
Set-EnvDefault -Key "EXPERTEASE_OPENAI_MODEL" -Value "gpt-4.1-mini"
Set-EnvDefault -Key "EXPERTEASE_ENABLE_PUBLIC_GUIDE_LLM" -Value "false"
Set-EnvDefault -Key "EXPERTEASE_PUBLIC_GUIDE_LLM_MODEL" -Value "gpt-4.1-mini"
# Core query refinement: defaults on in app when OPENAI_API_KEY or EXPERTEASE_OPENAI_API_KEY is set.
# Set EXPERTEASE_ENABLE_QUERY_REFINEMENT=false in env file to disable.

# Never hardcode secrets here. Put OPENAI_API_KEY / EXPERTEASE_OPENAI_API_KEY and API keys in env file.
$openaiKey = $env:OPENAI_API_KEY
if ([string]::IsNullOrWhiteSpace($openaiKey)) { $openaiKey = $env:EXPERTEASE_OPENAI_API_KEY }
if ($env:EXPERTEASE_ENABLE_LLM_SYNTHESIS -eq "true" -and [string]::IsNullOrWhiteSpace($openaiKey)) {
    Write-Host "Warning: LLM synthesis is enabled but OPENAI_API_KEY / EXPERTEASE_OPENAI_API_KEY is empty." -ForegroundColor Yellow
}
if ($env:EXPERTEASE_ENABLE_PLATFORM_ASSISTANT_LLM -eq "true" -and [string]::IsNullOrWhiteSpace($openaiKey)) {
    Write-Host "Warning: Platform assistant LLM is enabled but no OpenAI key is set (fallback text will be used)." -ForegroundColor Yellow
}
if ($env:EXPERTEASE_ENABLE_DISCUSSION_XPERT_LLM -eq "true" -and [string]::IsNullOrWhiteSpace($openaiKey)) {
    Write-Host "Warning: Discussion Xpert LLM is enabled but no OpenAI key is set (fallback text will be used)." -ForegroundColor Yellow
}

# Applies scripts/migrations/*.sql in order (see docs/local_end_to_end_runbook.md §5).
Write-Host "Running DB migrations..." -ForegroundColor Cyan
python scripts/run_migrations.py

Write-Host "Starting API on $BindHost`:$Port" -ForegroundColor Cyan
python -m uvicorn expertease.web_api:app --host $BindHost --port $Port
