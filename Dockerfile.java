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

ENV JAVA_OPTS="-Xms64m -Xmx256m" \
    GT_STATIC_DIR="/app/static" \
    SERVER_PORT="9090" \
    SPRING_PROFILES_ACTIVE="h2"

EXPOSE 9090

HEALTHCHECK --interval=30s --timeout=3s --retries=2 \
  CMD curl -f http://localhost:9090/api/netease/newsongs?limit=1 || exit 1

ENTRYPOINT ["sh", "-c", "java ${JAVA_OPTS} -Dserver.port=${SERVER_PORT} -Dspring.profiles.active=${SPRING_PROFILES_ACTIVE} -jar /app/app.jar"]
