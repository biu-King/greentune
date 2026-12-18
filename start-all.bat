@echo off
chcp 65001 >nul 2>&1
title 绿音音乐 — 一键启动 (Java 后端 + 前端 HTTP 服务)
color 0B

cd /d "%~dp0"

echo ╔═══════════════════════════════════════════════════╗
echo ║                                                   ║
echo ║     绿音音乐 GreenTune · 一键启动器 V2            ║
echo ║                                                   ║
echo ║     Java 21 · Spring Boot 3 · H2 内嵌 DB         ║
echo ║     网易云/酷狗源全恢复 (后端在线)                 ║
echo ║                                                   ║
echo ╚═══════════════════════════════════════════════════╝
echo.

:: ===== 清理旧进程 =====
taskkill /f /im java.exe 2>nul
taskkill /f /im node.exe 2>nul
timeout /t 2 /nobreak >nul

:: ===== 检查 Java =====
where java >nul 2>nul
if errorlevel 1 (
    echo [ERROR] 找不到 Java! 请先安装 Java 21+ 并配置 PATH
    pause
    exit /b 1
)

:: ===== 检查 jar =====
if not exist "server\target\greentune-server-1.0.0.jar" (
    echo [ERROR] 找不到 server\target\greentune-server-1.0.0.jar
    echo 请先编译: cd server ^&^& mvn clean package -DskipTests
    pause
    exit /b 1
)

:: ===== 检查 Node =====
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] 找不到 Node.js! 请先安装 Node.js 18+
    pause
    exit /b 1
)

echo [1/3] 启动 Java 后端 (端口 9090)...
start "GreenTune-Backend" /min java -Xms64m -Xmx512m -Dserver.port=9090 -jar server\target\greentune-server-1.0.0.jar

echo [2/3] 等待 Java 后端就绪 (~20秒)...
set /a waited=0
:wait_java
    if %waited% GEQ 25 goto :java_timeout
    curl -s -o nul -w "%%{http_code}" http://localhost:9090/api/netease/newsongs?limit=1 2>nul | findstr "200" >nul && goto :java_ready
    set /a waited+=1
    timeout /t 1 /nobreak >nul
    goto :wait_java
:java_timeout
    echo [WARN] 后端可能仍在启动, 继续...
:java_ready

echo [3/3] 启动前端 HTTP 服务 (端口 8765)...
if not exist "_fe_server.js" (
    echo require^('http'^).createServer^((req, res^) =^> {
      const fs = require^('fs'^);
      const path = require^('path'^);
      let url = decodeURIComponent^(req.url.split^('?'^)[0]^);
      if ^(url === '/'^) url = '/index.html';
      const fp = path.join^(__dirname, url^);
      if ^(fs.existsSync^(fp^) ^&^& fs.statSync^(fp^).isFile^(^)^) {
        const ext = fp.split^('.'^).pop^(^);
        const types = { html:'text/html', js:'application/javascript', css:'text/css', png:'image/png', jpg:'image/jpeg', svg:'image/svg+xml', woff:'font/woff', woff2:'font/woff2', json:'application/json' };
        res.writeHead^(200, { 'Content-Type': ^(types[ext]||'application/octet-stream'^) + '; charset=utf-8' }^);
        fs.createReadStream^(fp^).pipe^(res^);
      } else { res.writeHead^(404^); res.end^('404: ' + url^); }
    }^).listen^(8765^);" > _fe_server.js
)
start "GreenTune-Frontend" /min node _fe_server.js

timeout /t 3 /nobreak >nul
echo.
echo ╔═══════════════════════════════════════════════════╗
echo ║                                                   ║
echo ║   ✅ 启动完成!                                     ║
echo ║                                                   ║
echo ║   前端: http://localhost:8765                     ║
echo ║   后端: http://localhost:9090/api                 ║
echo ║                                                   ║
echo ║   浏览器打开 http://localhost:8765                 ║
echo ║   网易云/酷狗源自动恢复 ✨                          ║
echo ║                                                   ║
echo ║   H2 数据库: http://localhost:9090/h2-console     ║
echo ║     JDBC URL: jdbc:h2:mem:greentune               ║
echo ║     User: SA  Password: (空)                      ║
echo ║                                                   ║
echo ╚═══════════════════════════════════════════════════╝
echo.
start http://localhost:8765
pause
