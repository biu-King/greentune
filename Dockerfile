# syntax=docker/dockerfile:1.6

# ===== Stage 1: Build =====
FROM golang:1.23-alpine AS build
WORKDIR /src

# 依赖层缓存
COPY greentune-go/go.mod greentune-go/go.sum* ./
RUN go mod download 2>/dev/null || true

# 全部源码
COPY greentune-go/ .

# 静态编译 — 无 CGO, 单文件
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -trimpath -ldflags="-s -w -X main.Version=$(date -u +%Y%m%d)" \
    -o /out/greentune .

# ===== Stage 2: Runtime =====
FROM scratch
COPY --from=build /out/greentune /greentune
COPY greentune-go/start.ps1  /start.ps1

EXPOSE 9091
ENTRYPOINT ["/greentune"]
CMD ["-port", "9091"]
