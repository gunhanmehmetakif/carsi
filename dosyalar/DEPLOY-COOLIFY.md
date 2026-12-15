# Çarşı — Coolify Kurulum Notları (pratik)

Mimarinin tamamı `DEPLOY.md`'de. Bu dosya Coolify ekranına **birebir**
girilecek ayarların özeti. Faz 0'da ayrı worker yok (BullMQ işleyicileri API
sürecinde) → **2 uygulama + 2 veritabanı** kurulur.

## 0. Sıra (özet)
1. Cloudflare DNS kayıtları (bir defalık — bkz. §4).
2. Coolify'da Postgres + Redis (tek tık).
3. Postgres'e roller: `db/prod/01-roles.sql` (bir defalık, bkz. §3).
4. `api` uygulaması → deploy (pre-deploy'da `migrate deploy`).
5. `web` uygulaması → deploy.
6. İlk platform admin: `pnpm --filter @carsi/api create-admin --email=... --ad="..."`
   (Coolify api konteynerinde bir kez; kurulum linki loga düşer).

## 1. Kaynak (GitHub oto-çekme)
- Coolify → **Sources → GitHub App** ile `gunhanmehmetakif/carsi` bağla.
- Branch: `main` · **Automatic Deployment: AÇIK** → her push'ta otomatik deploy.

## 2. Uygulamalar

Her ikisinde de: **Build Pack = Dockerfile**, **Base Directory = `/`** (repo kökü).

### api
| Ayar | Değer |
|---|---|
| Dockerfile Location | `apps/api/Dockerfile` |
| Port | `3001` |
| Healthcheck Path | `/health` |
| Pre-deployment Command | `pnpm --filter @carsi/api migrate:deploy` |
| Domain | `api.example.com` |

Env (Secrets):
```
DATABASE_URL=postgresql://carsi_app:<sifre>@<db-host>:5432/carsi?schema=public
DATABASE_URL_ADMIN=postgresql://carsi_admin:<sifre>@<db-host>:5432/carsi?schema=public
REDIS_URL=redis://<redis-host>:6379
JWT_ACCESS_SECRET=<güçlü-rastgele>
JWT_REFRESH_SECRET=<güçlü-rastgele>
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL=30d
APP_DOMAIN=example.com
PANEL_HOST=my.example.com
API_PORT=3001
```

### web
| Ayar | Değer |
|---|---|
| Dockerfile Location | `apps/web/Dockerfile` |
| Port | `3000` |
| Domainler | `my.example.com` **ve** `*.example.com` |

Env — **hepsini "Build Variable" olarak da işaretle** (NEXT_PUBLIC_* build anında gömülür):
```
NEXT_PUBLIC_API_BASE=https://api.example.com/api/v1
NEXT_PUBLIC_SOCKET_URL=https://api.example.com
NEXT_PUBLIC_APP_DOMAIN=example.com
APP_BUILD_ID=${COOLIFY_GIT_COMMIT_SHA}
```

## 3. Veritabanı rolleri (RLS için ŞART)
Coolify Postgres tek `postgres` süperkullanıcısı verir. Bu proje iki role muhtaç:
`carsi_app` (RLS'e tabi) + `carsi_admin` (BYPASSRLS). Bir defalık kur:
```
createdb carsi                      # yoksa
psql -U postgres -d carsi -f db/prod/01-roles.sql
```
Dosyadaki `DEGISTIR_*` şifrelerini değiştir ve aynılarını env'e yaz.

## 4. Cloudflare DNS (BİR DEFALIK — firma başına ekleme YOK)
| Tip | İsim | İçerik | Proxy |
|---|---|---|---|
| A | `my` | SUNUCU_IP | turuncu ✔ |
| A | `api` | SUNUCU_IP | turuncu ✔ |
| A | `*` | SUNUCU_IP | **gri (DNS only)** ⚠️ wildcard proxy Business planı ister |

- Yeni firma = `{slug}.example.com`, wildcard'ın altına düşer → **DNS'e dokunma**.
- TLS: `*` gri olduğu için Coolify/Traefik'e **Let's Encrypt DNS-01** ile wildcard
  sertifika ürettir (Cloudflare API Token, izin: `Zone → DNS → Edit`). HTTP-01
  wildcard desteklemez. Kur, unut — yeni firmalar otomatik kapsanır.

## 5. Yasaklı subdomain'ler
Uygulama slug olarak engeller (`resolve.ts`): `my, admin, www, api, app, static, cdn, mail`.
