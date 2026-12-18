# 绿音 Greentune Go 后端启动脚本
# 双击运行即可; 后台运行, 日志输出到 service.log
$exe = Join-Path $PSScriptRoot "greentune.exe"
$log = Join-Path $PSScriptRoot "service.log"
$err = Join-Path $PSScriptRoot "service.err.log"

if (!(Test-Path $exe)) { Write-Host "[ERROR] greentune.exe not found"; exit 1 }

Write-Host "Starting Greentune Go backend on port 9091..."
Write-Host "PID: " (Start-Process -FilePath $exe -WorkingDirectory $PSScriptRoot -RedirectStandardOutput $log -RedirectStandardError $err -PassThru -WindowStyle Hidden).Id
Write-Host "Logs: $log"
Write-Host ""
Write-Host "To stop: taskkill /F /IM greentune.exe"
