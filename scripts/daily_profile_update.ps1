# scripts/daily_profile_update.ps1
# Runs all profile update scripts back to back and records output to log file.

$ErrorActionPreference = "Continue"

$repoDir = Split-Path -Parent $PSScriptRoot
Set-Location $repoDir

$logDir = Join-Path $repoDir "logs"
if (-not (Test-Path $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}

$timestamp = Get-Date -Format "yyyy-MM-dd_HHmmss"
$logFile = Join-Path $logDir "update_$timestamp.log"

Add-Content -Path $logFile -Value "=================================================="
Add-Content -Path $logFile -Value "🚀 Daily profile update batch started: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Add-Content -Path $logFile -Value "=================================================="

# Ensure node is in PATH
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    $env:PATH += ";C:\Program Files\nodejs;$env:APPDATA\npm"
}

try {
    & node src/run_all.js 2>&1 | Out-File -FilePath $logFile -Append -Encoding utf8
} catch {
    Add-Content -Path $logFile -Value "❌ ERROR during run_all.js: $($_.Exception.Message)"
}

Add-Content -Path $logFile -Value "`n=================================================="
Add-Content -Path $logFile -Value "🏁 Daily profile update batch finished: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Add-Content -Path $logFile -Value "=================================================="

# Keep only the last 30 log files
Get-ChildItem -Path $logDir -Filter "update_*.log" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -Skip 30 |
    Remove-Item -Force -ErrorAction SilentlyContinue
