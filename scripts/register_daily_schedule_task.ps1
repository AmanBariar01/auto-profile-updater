# scripts/register_daily_schedule_task.ps1
#
# Registers the "AutoProfileUpdaterDaily" Windows Scheduled Task to run
# daily profile update automations on your Windows PC twice a day (8:00 AM & 8:00 PM).
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\register_daily_schedule_task.ps1

param(
    [string[]]$Times = @("08:00", "20:00")
)

$taskName = "AutoProfileUpdaterDaily"
$scriptPath = Join-Path $PSScriptRoot "daily_profile_update.ps1"

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`""

$triggers = foreach ($time in $Times) {
    New-ScheduledTaskTrigger -Daily -At $time
}

$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" `
    -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
    -DontStopOnIdleEnd -ExecutionTimeLimit (New-TimeSpan -Hours 2) `
    -WakeToRun

Register-ScheduledTask -TaskName $taskName `
    -Action $action -Trigger $triggers -Principal $principal -Settings $settings `
    -Description "Runs automatic job portal profile updates (Naukri, Indeed, LinkedIn, etc.) daily at 8:00 AM and 8:00 PM." `
    -Force

Write-Host "✅ Successfully registered scheduled task '$taskName' to run daily at:"
foreach ($t in $Times) {
    Write-Host "   ⏰ $t (local time)"
}
Write-Host "To view in Windows: Task Scheduler > Task Scheduler Library > $taskName"
Write-Host "To remove: Unregister-ScheduledTask -TaskName '$taskName' -Confirm:`$false"
