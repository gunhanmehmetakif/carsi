# Kodbox

Çok-kiracılı modüler B2B SaaS platformu (monorepo). Spec: `prd.md`, `SCHEMA.md`,
`BACKEND.md`, `FRONTEND.md`, `DESIGN.md`, `SECURITY.md`, `DEPLOY.md`,
`MODULE-STANDARD.md`, `TESTING.md`.

## Durum: Faz 0 — İskelet & RLS PoC ✓

İskelet (pnpm + Turborepo), Prisma + fail-closed RLS deseni ve **üç RLS testi**
kuruldu. Modüller (qr-menu, duyuru) ve yetki motoru (`packages/capability`)
Faz 1+'da gelir.

## Yapı

```
apps/api    NestJS — core/{auth, tenant/rls, prisma}, /health, create-admin CLI
apps/web    Next.js (App Router) — route grupları, middleware, core bileşenler
packages/shared-types     API yanıt zarfı + enum'lar + çekirdek DTO sözleşmesi
packages/module-contract  Modül manifest TİPİ (henüz kullanan modül yok)
```

## Yerel kurulum (DEPLOY.md §2)

```bash
pnpm install
docker compose up -d                       # postgres:16 (5544) + redis:7 (6399)
cp .env.example apps/api/.env              # gerekiyorsa
pnpm --filter @kodbox/api migrate:deploy   # şema + RLS (raw SQL)
pnpm --filter @kodbox/api seed             # 3 demo firma + kullanıcılar + audit
pnpm --filter @kodbox/api create-admin --email=... --ad="..."   # kurulum linki stdout'a
pnpm dev                                   # turbo: api (3001) + web (3000)
```

> Host portları yerelde 5544/6399'a kaydırıldı (başka bir projenin 5432/6379'u
> kullanması ihtimaline karşı). Prod/Coolify'da standart portlar.

## Faz 0 RLS PoC testi (TESTING.md §3; prd.md KK#4)

```bash
docker compose up -d
pnpm --filter @kodbox/api migrate:deploy
pnpm --filter @kodbox/api test     # 3 test: concurrent / fail-closed / bypass+audit
```

İki DB rolü (`docker compose` init): `kodbox_app` (RLS'e tabi, `DATABASE_URL`) ve
`kodbox_admin` (BYPASSRLS, `DATABASE_URL_ADMIN`).
