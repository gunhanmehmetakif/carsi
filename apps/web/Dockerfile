# Kodbox Web (Next.js 15, standalone) — Coolify imajı.
# ÖNEMLİ: Build context = REPO KÖKÜ (pnpm workspace için şart).
#   Coolify → Build Pack: Dockerfile · Dockerfile Location: apps/web/Dockerfile · Base Directory: /
#
# NEXT_PUBLIC_* değişkenleri BUILD anında gömülür → Coolify'da bunları
# "Build Variable" olarak işaretle, yoksa istemcide undefined olur.

# syntax=docker/dockerfile:1
FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# --- 1) Bağımlılıklar ---
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json            apps/api/package.json
COPY apps/web/package.json            apps/web/package.json
COPY packages/shared-types/package.json    packages/shared-types/package.json
COPY packages/module-contract/package.json packages/module-contract/package.json
COPY packages/capability/package.json      packages/capability/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --fetch-retries=5

# --- 2) Build (NEXT_PUBLIC_* build-time gömülür) ---
FROM deps AS build
ARG NEXT_PUBLIC_API_BASE
ARG NEXT_PUBLIC_SOCKET_URL
ARG NEXT_PUBLIC_APP_DOMAIN
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG APP_BUILD_ID
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE \
    NEXT_PUBLIC_SOCKET_URL=$NEXT_PUBLIC_SOCKET_URL \
    NEXT_PUBLIC_APP_DOMAIN=$NEXT_PUBLIC_APP_DOMAIN \
    NEXT_PUBLIC_VAPID_PUBLIC_KEY=$NEXT_PUBLIC_VAPID_PUBLIC_KEY \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY \
    APP_BUILD_ID=$APP_BUILD_ID \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=4096
COPY . .
# @kodbox/capability artık dist'ten yayınlanıyor → web build'inden önce derle.
RUN pnpm --filter @kodbox/capability build \
 && pnpm --filter @kodbox/web build

# --- 3) Runner (standalone) ---
FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# standalone çıktısı monorepo'da apps/web/ altına yerleşir.
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
