# ===== GreenTune 一键 Sealos 部署 =====
# 前提:
#   1) 管理员 PowerShell 跑过 `wsl --install` + 重启
#   2) Docker Desktop 已启动, daemon 就绪 (docker info 不报错)
#   3) gh auth status 已登录 GitHub
#   4) Sealos auth.json + kubeconfig 存在 (~/.sealos/)

$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot
Set-Location $ROOT

$docker = "$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe"

Write-Host "=== Phase 0: 预检 ===" -ForegroundColor Cyan
# Docker
try {
    & $docker info 2>$null | Out-Null
    Write-Host "  Docker daemon OK" -ForegroundColor Green
} catch {
    Write-Host "  ❌ Docker daemon 未就绪!" -ForegroundColor Red
    Write-Host "  请先启动 Docker Desktop, 等托盘图标变绿"
    exit 1
}
# gh
$ghUser = (gh api user -q .login 2>$null)
if (-not $ghUser) { Write-Host "  ❌ gh 未登录!" -ForegroundColor Red; exit 1 }
Write-Host "  gh user = $ghUser" -ForegroundColor Green
# Sealos auth
if (-not (Test-Path "$env:USERPROFILE\.sealos\auth.json")) { Write-Host "  ❌ Sealos auth 缺失!" -ForegroundColor Red; exit 1 }
$region = (Get-Content "$env:USERPROFILE\.sealos\auth.json" | ConvertFrom-Json).region
Write-Host "  Sealos region = $region" -ForegroundColor Green

Write-Host ""
Write-Host "=== Phase 4: Build & Push ===" -ForegroundColor Cyan
$tag = Get-Date -Format "yyyyMMdd-HHmmss"
$image = "ghcr.io/$ghUser/greentune:$tag"
Write-Host "  构建 $image ..."
& $docker buildx build --platform linux/amd64 -t $image -f Dockerfile . --push 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) { Write-Host "  ❌ Build failed" -ForegroundColor Red; exit 1 }
Write-Host "  ✅ 已推送" -ForegroundColor Green

# 更新 Sealos template 里的 IMAGE_TAG
$tpl = Get-Content "$ROOT\.sealos\template\index.yaml" -Raw
$tpl = $tpl -replace 'ghcr\.io/biu-king/greentune:(\$\{\{ IMAGE_TAG \}\}|latest-placeholder)', $image
$tpl | Set-Content "$ROOT\.sealos\template\index.yaml" -NoNewline -Encoding UTF8

Write-Host ""
Write-Host "=== Phase 6: Sealos Deploy ===" -ForegroundColor Cyan
node "C:\Users\李炳辉biubiu\.trae-cn\plugins\trae-remote-official\sealos\1.0.0\skills\sealos-deploy\scripts\deploy-template.mjs" "$ROOT\.sealos\template\index.yaml" 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) { Write-Host "  ❌ Deploy failed" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "=== ✅ DONE ===" -ForegroundColor Green
Write-Host "  Image : $image"
Write-Host "  Region: $region"
Write-Host "  Public URL: https://greentune-$tag.usw-1.sealos.io  (等 2-3 分钟生效)"

