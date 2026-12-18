@echo off
chcp 65001 >nul
title GreenTune Dual Daemon
echo ============================================
echo   GreenTune Server + cpolar Dual Daemon
echo   Close this window to stop everything
echo ============================================

REM --- Step 1: Kill old processes ---
echo [1/4] Cleaning old processes...
taskkill /F /IM cpolar.exe 2>nul
taskkill /F /IM java.exe 2>nul
timeout /t 2 /nobreak >nul

REM --- Step 2: Start cpolar tunnel ---
echo [2/4] Starting cpolar tunnel (9090)...
cd /d "%~dp0cpolar_bin\cpolar"
start "cpolar-tunnel" /MIN cpolar.exe http 9090
timeout /t 10 /nobreak >nul

REM --- Step 3: Start Java backend ---
echo [3/4] Starting Java backend...
cd /d "%~dp0server"
start "java-backend" /MIN cmd /c "java -Xms256m -Xmx1024m -Dserver.port=9090 -jar target\greentune-server-1.0.0.jar"
echo Waiting 35s for Java to boot...
timeout /t 35 /nobreak >nul

REM --- Step 4: Verify + print URL ---
echo [4/4] ============================================
echo   Verification:
echo ============================================
echo.
echo   Local API:  http://localhost:9090/api/netease/newsongs?limit=1
echo.
echo   cpolar public URL (check dashboard):
echo   https://dashboard.cpolar.com/status
echo.
echo   OR run: curl http://127.0.0.1:4040/api/tunnels
echo ============================================
echo.

REM --- Dual watchdog loop ---
:watchdog
REM check cpolar
tasklist /FI "IMAGENAME eq cpolar.exe" 2>nul | find /I "cpolar.exe" >nul
if errorlevel 1 (
    echo [%time%] cpolar DEAD, restarting...
    cd /d "%~dp0cpolar_bin\cpolar"
    start "cpolar-tunnel" /MIN cpolar.exe http 9090
)

REM check java (via HTTP probe)
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://localhost:9090/api/netease/newsongs?limit=1' -TimeoutSec 2 -UseBasicParsing | Out-Null } catch { exit 1 }" 2>nul
if errorlevel 1 (
    echo [%time%] Java DEAD, restarting...
    taskkill /F /IM java.exe 2>nul
    cd /d "%~dp0server"
    start "java-backend" /MIN cmd /c "java -Xms256m -Xmx1024m -Dserver.port=9090 -jar target\greentune-server-1.0.0.jar"
)

timeout /t 15 /nobreak >nul
goto watchdog
