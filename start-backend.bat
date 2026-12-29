@echo off
chcp 65001 >nul 2>&1
title 绿音音乐 — Java 后端启动器 (Spring Boot 3 + H2 · 端口 9090)
color 0A

echo ╔══════════════════════════════════════════════╗
echo ║   绿音音乐 GreenTune — 本地后端启动器        ║
echo ║   Java 21 · Spring Boot 3 · H2 内嵌 DB       ║
echo ║   端口: 9090 · 前端 probe 自动命中           ║
echo ╚══════════════════════════════════════════════╝
echo.

set "ROOT=%~dp0"
set "JAR=%ROOT%server\target\greentune-server-1.0.0.jar"

if not exist "%JAR%" goto NO_JAR

REM ---- 幂等：9090 已健康则不重复启动（避免端口冲突导致第二个实例即启即退）----
powershell -NoProfile -Command "try{$null=Invoke-WebRequest -Uri 'http://localhost:9090/api/banners' -UseBasicParsing -TimeoutSec 3; exit 0}catch{exit 1}"
if not errorlevel 1 goto ALREADY_UP

echo [1/2] 启动 Java 后端（独立窗口 GreenTune-Java9090，启动失败时窗口保留显示报错）...
start "GreenTune-Java9090" /D "%ROOT%server" /MIN cmd /k "java -Xms64m -Xmx512m -jar target\greentune-server-1.0.0.jar"

echo [2/2] 等待健康检查（最多约 60 秒，首次启动 H2 约 15 秒）...
set /a TRIES=0
:WAIT_JAVA
timeout /t 3 /nobreak >nul
powershell -NoProfile -Command "try{$null=Invoke-WebRequest -Uri 'http://localhost:9090/api/banners' -UseBasicParsing -TimeoutSec 2; exit 0}catch{exit 1}"
if not errorlevel 1 goto JAVA_READY
set /a TRIES+=1
if %TRIES% LSS 20 goto WAIT_JAVA

echo.
echo [FAIL] Java 后端 60 秒内未就绪。请点开任务栏 GreenTune-Java9090 窗口查看第一段 Exception/Caused by。
pause
exit /b 1

:JAVA_READY
echo.
echo [OK] Java 后端已启动!
echo      API 健康检查: http://localhost:9090/api/banners
echo      H2 数据库控制台: http://localhost:9090/h2-console
echo.
echo 提示: 打开 http://127.0.0.1:8765/ 使用本地完整版；
echo       或直接刷新 https://biu-king.github.io/greentune/ ，
echo       公网页面会自动探测并使用本机 9090 后端（需保持 GreenTune-Java9090 窗口开着）。
echo.
pause
exit /b 0

:ALREADY_UP
echo [OK] Java 后端已在运行: http://localhost:9090
echo      如需重启，请先关闭标题为 GreenTune-Java9090 的最小化窗口，再运行本脚本。
echo.
pause
exit /b 0

:NO_JAR
echo [ERROR] 找不到 server\target\greentune-server-1.0.0.jar
echo 请先编译:  cd /d "%ROOT%server"  ^&^&  mvn -DskipTests package
pause
exit /b 1
