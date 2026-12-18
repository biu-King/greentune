@echo off
chcp 65001 >nul
title GreenTune Local Server (Dual Watchdog)
echo ============================================
echo    GreenTune V8.16 — Local Server Daemon
echo    Close this window = stop everything
echo ============================================
echo.

REM ===== Kill old =====
echo [Init] Cleaning old processes...
taskkill /F /IM cpolar.exe 2>nul
taskkill /F /IM java.exe 2>nul
timeout /t 3 /nobreak >nul

REM ===== Vars =====
set "ROOT=%~dp0"
set "CPOLAR=%ROOT%cpolar_bin\cpolar\cpolar.exe"
set "JAR=%ROOT%server\target\greentune-server-1.0.0.jar"

REM ===== Start Java =====
echo.
echo [1/2] Starting Java Spring Boot backend...
start "java-greentune" /MIN cmd /c "cd /d "%ROOT%server" && java -Xms256m -Xmx1024m -Dserver.port=9090 -jar "%JAR%""
echo       Waiting 35s for boot...
timeout /t 35 /nobreak >nul

REM ===== Start cpolar =====
echo.
echo [2/2] Starting cpolar tunnel (http 9090)...
start "cpolar-tunnel" /MIN cmd /c "cd /d "%ROOT%cpolar_bin\cpolar" && cpolar.exe http 9090"
echo       Waiting 20s for tunnel...
timeout /t 20 /nobreak >nul

REM ===== Verify + Print =====
echo.
echo ============================================
echo    STATUS:
echo ============================================
echo  Java backend:  http://localhost:9090
echo  H2 Console:    http://localhost:9090/h2-console
echo  (JDBC URL: jdbc:h2:file:./data/greentune, user: SA)
echo.
echo  cpolar tunnel:  check dashboard
echo                  https://dashboard.cpolar.com/status
echo.
echo  Frontend:
echo    Local:   http://localhost:8765
echo    GitHub:  https://biu-king.github.io/greentune/
echo.
echo  Pages auto-probe localhost:9090
echo  If you run this bat, the Pages URL will
echo  automatically hit YOUR local Java backend!
echo ============================================
echo.
echo Now running watchdog loop (every 10s)...
echo.

REM ===== Watchdog Loop =====
:watchdog

REM --- Check Java ---
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://localhost:9090/api/netease/newsongs?limit=1' -TimeoutSec 2 -UseBasicParsing | Out-Null; exit 0 } catch { exit 1 }" 2>nul
if errorlevel 1 (
    echo [%time%] [WATCHDOG] Java DEAD — restarting...
    taskkill /F /IM java.exe 2>nul
    timeout /t 2 /nobreak >nul
    start "java-greentune" /MIN cmd /c "cd /d "%ROOT%server" && java -Xms256m -Xmx1024m -Dserver.port=9090 -jar "%JAR%""
    timeout /t 35 /nobreak >nul
    echo [%time%] [WATCHDOG] Java restarted
)

REM --- Check cpolar ---
tasklist /FI "IMAGENAME eq cpolar.exe" 2>nul | find /I "cpolar.exe" >nul
if errorlevel 1 (
    echo [%time%] [WATCHDOG] cpolar DEAD — restarting...
    start "cpolar-tunnel" /MIN cmd /c "cd /d "%ROOT%cpolar_bin\cpolar" && cpolar.exe http 9090"
    echo [%time%] [WATCHDOG] cpolar restarted (tunnel URL in dashboard)
)

timeout /t 10 /nobreak >nul
goto watchdog
