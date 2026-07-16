# Kodbox API (NestJS + Prisma) — Coolify imajı.
# ÖNEMLİ: Build context = REPO KÖKÜ (pnpm workspace için şart).
#   Coolify → Build Pack: Dockerfile · Dockerfile Location: apps/api/Dockerfile · Base Directory: /
#
# node:20-bookworm-slim (Alpine değil) — Prisma engine musl/openssl sorunlarını önler.

# syntax=docker/dockerfile:1
FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
# Node'un happy-eyeballs sabrını 250ms'den 5sn'ye çıkarır — YOKSA DEPLOY DÜŞER.
# Bu sunucudan Cloudflare'e (binaries.prisma.sh) TCP bağlantısı ~1030 ms sürüyor;
# Node fetch her adrese yalnız 250 ms verip 4 adres sonunda ETIMEDOUT atıyor, curl
# ise aynı URL'den 200 alıyor (ölçüldü: connect=1.08s). Sonuç: `prisma generate`
# schema-engine'i indiremeyip build'i düşürüyordu, `@prisma/engines` postinstall da
# aynı sebeple sessizce boş dönüyordu. base'te duruyor ki install (engine indirme),
# generate ve runtime'daki `migrate deploy` üçü de kapsansın.
ENV NODE_OPTIONS=--network-family-autoselection-attempt-timeout=5000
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

# --- 2) Build (prisma client üret + nest build) — SON İMAJ ---
# Ayrı bir "runner" aşaması + `COPY --from=build /app ./` KULLANMIYORUZ:
# o kopya, pnpm'in symlink'li node_modules deposunu (~2 GB, yüz binlerce dosya)
# ikinci bir katmana taşıyor ve Coolify sunucusunda bu adım tekrar tekrar
# sessizce ölüyordu (disk/süre). build aşaması zaten çalışma zamanı için
# gereken her şeye (node_modules + dist + prisma client + openssl) sahip;
# onu doğrudan final imaj yapıyoruz.
FROM deps AS build
ENV NODE_ENV=production
COPY . .
# @kodbox/capability runtime'da require edilir → derlenmiş JS (dist) şart.
# (module-contract/shared-types API'de yalnız `import type` → runtime gerekmez.)
RUN pnpm --filter @kodbox/capability build \
 && pnpm --filter @kodbox/api prisma:generate \
 && pnpm --filter @kodbox/api build
WORKDIR /app/apps/api
EXPOSE 3001
# Coolify "Pre-deployment Command" YALNIZ çalışan container varken çalışır → ilk
# deploy'da atlanır. Bu yüzden migration'ı container başlangıcında çalıştırıyoruz
# (migrate deploy idempotent'tir; tablolar varsa no-op).
CMD ["sh", "-c", "pnpm --filter @kodbox/api migrate:deploy && node dist/main.js"]
