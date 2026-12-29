@echo off
chcp 65001 >nul 2>&1
title GreenTune 一键启动（Java 9090 + 静态服 8765）
color 0B

echo ============================================
echo    GreenTune 绿音音乐 - 本地一键启动
echo    后端 Java/SpringBoot :9090
echo    前端静态服务器       :8765
echo ============================================
echo.

set "ROOT=%~dp0"
set "JAR=%ROOT%server\target\greentune-server-1.0.0.jar"

if not exist "%JAR%" goto NO_JAR

REM ===== 1. Java 后端（幂等：已健康就不重复起） =====
powershell -NoProfile -Command "try{$null=Invoke-WebRequest -Uri 'http://localhost:9090/api/banners' -UseBasicParsing -TimeoutSec 3; exit 0}catch{exit 1}"
if not errorlevel 1 goto JAVA_ALREADY

echo [1/2] 启动 Java 后端（最小化窗口 GreenTune-Java9090）...
start "GreenTune-Java9090" /D "%ROOT%server" /MIN cmd /k "java -Xms64m -Xmx512m -jar target\greentune-server-1.0.0.jar"
echo       等待健康检查（最多 60 秒）...
set /a JTRY=0
:WAIT_JAVA
timeout /t 3 /nobreak >nul
powershell -NoProfile -Command "try{$null=Invoke-WebRequest -Uri 'http://localhost:9090/api/banners' -UseBasicParsing -TimeoutSec 2; exit 0}catch{exit 1}"
if not errorlevel 1 goto JAVA_OK
set /a JTRY+=1
if %JTRY% LSS 20 goto WAIT_JAVA
echo [FAIL] Java 60 秒未就绪，请查看任务栏 GreenTune-Java9090 窗口中的第一段 Exception。
pause
exit /b 1

:JAVA_OK
echo       [OK] Java 后端就绪。
goto START_WEB

:JAVA_ALREADY
echo [1/2] [OK] Java 后端已在 9090 运行，跳过。

:START_WEB
REM ===== 2. 前端静态服务器（幂等：8765 已监听就跳过） =====
netstat -ano | findstr "LISTENING" | findstr ":8765" >nul 2>&1
if not errorlevel 1 goto WEB_ALREADY

echo [2/2] 启动静态服务器（最小化窗口 GreenTune-Web8765）...
start "GreenTune-Web8765" /D "%ROOT%" /MIN cmd /k "node _http_server.js"
timeout /t 3 /nobreak >nul
netstat -ano | findstr "LISTENING" | findstr ":8765" >nul 2>&1
if errorlevel 1 echo [WARN] 8765 未监听，请确认已安装 Node.js 且 _http_server.js 存在。
if not errorlevel 1 echo       [OK] 静态服务器就绪。
goto OPEN_BROWSER

:WEB_ALREADY
echo [2/2] [OK] 静态服务器已在 8765 运行，跳过。

:OPEN_BROWSER
echo.
echo ============================================
echo  本地完整版:  http://127.0.0.1:8765/
echo  公网页修复:  https://biu-king.github.io/greentune/
echo               （公网页会自动探测并使用本机 9090）
echo  后端 API:    http://localhost:9090/api/banners
echo  H2 控制台:   http://localhost:9090/h2-console
echo ============================================
echo.
echo 正在打开浏览器...
start "" "http://127.0.0.1:8765/"

echo.
echo 两个服务在独立的最小化窗口中运行：
echo   - GreenTune-Java9090  （后端，关闭即停后端）
echo   - GreenTune-Web8765   （前端，关闭即停前端）
echo 本启动窗口可以直接关闭，不影响已启动的服务。
echo.
pause
exit /b 0

:NO_JAR
echo [ERROR] 未找到后端 jar:
echo         %JAR%
echo.
echo 请先在 server 目录执行一次构建:
echo    cd /d "%ROOT%server"
echo    mvn -DskipTests package
echo.
pause
exit /b 1
