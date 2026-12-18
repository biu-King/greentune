@echo off
chcp 65001 >nul 2>&1
title 绿音音乐 — Java 后端 (Spring Boot 3 + H2 内嵌数据库)
color 0A

echo ╔══════════════════════════════════════════════╗
echo ║   绿音音乐 GreenTune — 本地后端启动器        ║
echo ║   Java 21 · Spring Boot 3 · H2 内嵌 DB       ║
echo ║   端口: 9090 · 前端 probe 自动命中后         ║
echo ║   网易云/酷狗源全回来 ✅                      ║
echo ╚══════════════════════════════════════════════╝
echo.

cd /d "%~dp0server"

if not exist "target\greentune-server-1.0.0.jar" (
    echo [ERROR] 找不到 server\target\greentune-server-1.0.0.jar
    echo 请先编译: mvn clean package -DskipTests
    pause
    exit /b 1
)

echo [1/2] 启动 Java 后端...
start "GreenTune-Backend" /min java -Xms64m -Xmx256m -Dserver.port=9090 -jar target\greentune-server-1.0.0.jar

echo [2/2] 等待后端就绪 (约 20 秒)...
timeout /t 25 /nobreak >nul

echo.
echo === API 健康检查 ===
curl -s http://localhost:9090/api/netease/newsongs?limit=2 2>nul | findstr /c:"code" >nul && (
    echo [OK] Java 后端已启动! 访问 http://localhost:9090/h2-console 看数据库
) || (
    echo [WARN] 后端可能仍在启动, 请稍等几秒再刷新
)

echo.
echo ╔══════════════════════════════════════════════╗
echo ║   后端已就绪! 打开前端后:                    ║
echo ║                                              ║
echo ║   本地 localhost 页面:                       ║
echo ║     probe 自动命中 localhost:9090/api        ║
echo ║                                              ║
echo ║   公网页面 (traesite.cn):                    ║
echo ║     F12 控制台执行:                          ║
echo ║     localStorage.setItem('gt_api_base',     ║
echo ║       'http://localhost:9090/api');          ║
echo ║     location.reload();                       ║
echo ║                                              ║
echo ╚══════════════════════════════════════════════╝
echo.
pause
