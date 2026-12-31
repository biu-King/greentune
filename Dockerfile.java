# ===== GreenTune Java 后端 — Spring Boot 3 + H2 内嵌 =====
# 单阶段: 直接跑预编译 jar (41MB) — 无需 Maven build 环境
FROM eclipse-temurin:21-jre-alpine

# CA 证书 + 时区 (拉取网易云/酷狗封面 URL 必需)
RUN apk --no-cache add ca-certificates tzdata curl \
    && cp /usr/share/zoneinfo/Asia/Shanghai /etc/localtime \
    && echo "Asia/Shanghai" > /etc/timezone

WORKDIR /app

# 预编译 jar (已在 server/target/greentune-server-1.0.0.jar)
COPY server/target/greentune-server-1.0.0.jar /app/app.jar

# 前端静态资源 (Spring Boot static-locations: file:${GT_STATIC_DIR:./static/})
# Java 后端会托管前端, 单容器搞定!
COPY index.html        /app/static/
COPY assets            /app/static/assets/

# JVM 参数：
# - MaxRAMPercentage：堆按「容器内存限额」百分比计算（JDK10+ 默认感知 cgroup），
#   不再按宿主机物理内存估算，避免容器内堆被撑爆被 OOMKill。
# - ExitOnOutOfMemoryError：堆内存耗尽时 JVM 直接退出（退出码 3），
#   交给编排器重启，而不是在 OOM 边缘半死不活地继续服务。
# 注意：不与 -Xmx 同时使用 —— 显式 -Xmx 会让 MaxRAMPercentage 失效。
ENV JAVA_OPTS="-XX:InitialRAMPercentage=25 -XX:MaxRAMPercentage=60 -XX:+ExitOnOutOfMemoryError" \
    GT_STATIC_DIR="/app/static" \
    SERVER_PORT="9090" \
    SPRING_PROFILES_ACTIVE="h2"

EXPOSE 9090

HEALTHCHECK --interval=30s --timeout=3s --retries=2 \
  CMD curl -f http://localhost:9090/api/netease/newsongs?limit=1 || exit 1

ENTRYPOINT ["sh", "-c", "java ${JAVA_OPTS} -Dserver.port=${SERVER_PORT} -Dspring.profiles.active=${SPRING_PROFILES_ACTIVE} -jar /app/app.jar"]
