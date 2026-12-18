# syntax=docker/dockerfile:1.6

# ===== Stage 1: Go Build =====
FROM golang:1.23-alpine AS build
WORKDIR /src

COPY greentune-go/go.mod greentune-go/go.sum* ./
RUN go mod download 2>/dev/null || true

COPY greentune-go/ .

RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
    go build -trimpath -ldflags="-s -w" \
    -o /out/greentune .

# ===== Stage 2: Runtime (alpine for CA certs + tzdata) =====
FROM alpine:3.20 AS runtime

# CA 证书 (HTTPS 拉流必需) + 时区
RUN apk --no-cache add ca-certificates tzdata

WORKDIR /app

# Go binary
COPY --from=build /out/greentune /app/greentune

# 前端静态资源 — 打包进单容器, Fiber 直接 serve
COPY index.html /app/public/
COPY assets    /app/public/assets/

EXPOSE 9091

CMD ["/app/greentune"]
