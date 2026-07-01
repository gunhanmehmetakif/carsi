# Kodbox API (NestJS + Prisma) — Coolify imajı.
# ÖNEMLİ: Build context = REPO KÖKÜ (pnpm workspace için şart).
#   Coolify → Build Pack: Dockerfile · Dockerfile Location: apps/api/Dockerfile · Base Directory: /
#
# node:20-bookworm-slim (Alpine değil) — Prisma engine musl/openssl sorunlarını önler.

# syntax=docker/dockerfile:1
FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate \
 && apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# --- 1) Bağımlılıklar (yalnız package.json'lar → katman cache dostu) ---
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json            apps/api/package.json
COPY apps/web/package.json            apps/web/package.json
COPY packages/shared-types/package.json    packages/shared-types/package.json
COPY packages/module-contract/package.json packages/module-contract/package.json
COPY packages/capability/package.json      packages/capability/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --fetch-retries=5

# --- 2) Build (prisma client üret + nest build) ---
FROM deps AS build
COPY . .
RUN pnpm --filter @kodbox/api prisma:generate \
 && pnpm --filter @kodbox/api build

# --- 3) Runner ---
# node_modules'ü olduğu gibi taşırız: hem çalışma zamanı hem de Coolify'ın
# pre-deploy adımında `prisma migrate deploy` (prisma CLI) çalışabilsin diye.
FROM base AS runner
ENV NODE_ENV=production
COPY --from=build /app ./
WORKDIR /app/apps/api
EXPOSE 3001
# Migration'ı Coolify "Pre-deployment Command" ile ayrı çalıştır (aşağıdaki nota bak):
#   pnpm --filter @kodbox/api migrate:deploy
CMD ["node", "dist/main.js"]
