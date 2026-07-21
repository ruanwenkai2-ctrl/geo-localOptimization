# syntax=docker/dockerfile:1.6
# ============================================================
# GEO Toolkit - 多阶段构建
# 阶段 1 (builder)  : Node 用 rspack 编译 React SPA → /build/dist
# 阶段 2 (runtime)  : Node 起 Express 后端(server/),同时托管 SPA 静态产物
#
# 单容器同时提供:
#   - /api/*  → Express 业务接口(server/index.js)
#   - 其余    → SPA(server/public,由构建产物拷入)
#
# Jenkins 用法示例:
#   docker build \
#     --build-arg GIT_COMMIT=$(git rev-parse --short HEAD) \
#     --build-arg NPM_REGISTRY=https://registry.npmmirror.com \
#     -t geo-toolkit:${GIT_COMMIT} .
# 公网/海外 Jenkins 节点把 build-arg 改为官方源即可
# ============================================================

# ---------- 阶段 1:前端构建 ----------
FROM node:20-slim AS builder
WORKDIR /build

ARG NPM_REGISTRY=https://registry.npmmirror.com
ENV NPM_CONFIG_REGISTRY=${NPM_REGISTRY}

# 先装依赖(利用层缓存):只有 package*.json 变了才重跑 npm ci
COPY package*.json ./
RUN npm ci

# 再拷源码构建;rspack 默认输出到 ./dist
COPY . .
RUN npm run build

# ---------- 阶段 2:运行时 ----------
FROM node:20-slim AS runtime

ARG GIT_COMMIT=unknown
ARG BUILD_DATE=unknown

LABEL org.opencontainers.image.title="geo-toolkit" \
      org.opencontainers.image.description="GEO Toolkit 生成式引擎优化工具集(React SPA + Express 后端)" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.created="${BUILD_DATE}"

ENV NODE_ENV=production \
    GEO_SERVER_PORT=4000

WORKDIR /app

# 健康检查依赖 curl;非 root 账号预先建好
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -r app && useradd -r -g app -d /app -s /usr/sbin/nologin app

# 后端依赖(server/ 自带 package.json,只装生产依赖)
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev

# 后端源码
COPY server/ ./server/
# 前端构建产物 → server/public,由 Express 托管
COPY --from=builder /build/dist ./server/public/

RUN chown -R app:app /app
USER app

EXPOSE 4000

# 与 K8s livenessProbe/readinessProbe 保持一致;/api/health 由 server/index.js 提供
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:4000/api/health || exit 1

WORKDIR /app/server
CMD ["node", "index.js"]
