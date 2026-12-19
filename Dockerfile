# GreenTune 前后端一体镜像：Spring Boot 托管 API + 静态前端
# 构建上下文 = 仓库根目录

# ---- 构建阶段 ----
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY server/pom.xml .
# Maven Central 对 CI 出口 IP 偶发 429，改用阿里云公共镜像源加速依赖解析
RUN mkdir -p /root/.m2 && printf '%s' '<settings><mirrors><mirror><id>aliyun</id><mirrorOf>central</mirrorOf><url>https://maven.aliyun.com/repository/public</url></mirror></mirrors></settings>' > /root/.m2/settings.xml \
    && mvn -q -B -DskipTests dependency:go-offline || true
COPY server/src ./src
RUN mvn -q -B -DskipTests package

# ---- 运行阶段 ----
FROM eclipse-temurin:21-jre
WORKDIR /app
ENV GT_STATIC_DIR=/app/static/ \
    GT_UPLOAD_DIR=/app/uploads \
    SPRING_DATASOURCE_URL=jdbc:h2:file:/app/data/greentune;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE;DB_CLOSE_DELAY=-1
COPY --from=build /build/target/greentune-server-1.0.0.jar app.jar
COPY index.html /app/static/index.html
COPY assets /app/static/assets
EXPOSE 9090
VOLUME /app/data
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
