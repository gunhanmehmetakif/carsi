# Kodbox — Altyapı & Dağıtım (DEPLOY.md)

> Sürüm: 1.3 · Tarih: 2026-07-19 · Durum: Onay için taslak
>
> Revizyon 1.3: **Randevu Modülü** (prd-randevu.md v1.6) senkronu — env tablosuna `TURNSTILE_SECRET_KEY` (api, secret) + `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (web, public) eklendi; PII envelope encryption kök anahtarı `KODBOX_KEK_V{n}` (+ `KODBOX_KEK_AKTIF_VERSIYON`) tabloya işlendi (§3). Deploy sırası notu: `hassasAlanlar` boot doğrulaması için `migrate deploy` app boot'undan ÖNCE (mevcut Dockerfile CMD zaten böyle).
>
> Revizyon 1.2: **Bildirim Çekirdek Servisi** için Web Push (VAPID) ortam değişkenleri ve `push`/`notification-purge` BullMQ kuyrukları eklendi; çok-instance realtime (Socket.io Redis adapter) için `user:{userId}` odasına dair "gelecek sağlamlaştırma" notu işlendi.
>
> Revizyon 1.1 (doküman denetimi düzeltmeleri): Özel domain / `firma_domain` adımı **v1 dışı** olarak etiketlendi (tablo v1 şemasında yok).
>
> Bu belge yerel geliştirme, ortam değişkenleri, dağıtım (Coolify), domain/TLS, arka plan işçileri ve operasyonel altyapıyı tanımlar. İlgili: `prd.md` (NFR), `BACKEND.md`, `SECURITY.md`.

---

## 1. Bileşenler

| Bileşen | Teknoloji | Notlar |
|---|---|---|
| API | NestJS (Node) | `apps/api`; HTTP + Socket.io |
| Web | Next.js | `apps/web`; PWA |
| Worker | NestJS (BullMQ consumer) | Mail gönderim, çöp kutusu purge, uyarılar — ayrı süreç |
| Veritabanı | PostgreSQL | RLS; AB/TR bölgesi (KVKK) |
| Cache/Kuyruk | Redis | BullMQ + Socket.io adapter (pub-sub) |
| Dosya | Cloudflare R2 | public/private |
| Hata izleme | Sentry | API + Web |

> **Worker ayrı süreçtir** (API ile aynı kod, farklı entrypoint). API isteği bloklamaz; webhook erişilemese bile iş kuyrukta kalır (prd.md).

---

## 2. Yerel Geliştirme

`docker-compose.yml` ile Postgres + Redis:

```yaml
services:
  db:    { image: postgres:16, ports: ["5432:5432"], environment: { POSTGRES_PASSWORD: dev }, volumes: ["pgdata:/var/lib/postgresql/data"] }
  redis: { image: redis:7,     ports: ["6379:6379"] }
volumes: { pgdata: {} }
```

Akış:
```
pnpm install
docker compose up -d            # db + redis
pnpm --filter api prisma migrate dev   # şema + RLS (raw SQL) migration
pnpm --filter api create-admin --email=... --ad="..."   # ilk platform_admin (BACKEND.md §4)
pnpm dev                        # turbo: api + web + worker watch
```

- **Yerel subdomain testi:** `my.localhost`, `kosekafe.localhost` çoğu tarayıcıda `localhost`'a çözülür (wildcard gerekmez). Gerekirse `/etc/hosts` veya `*.lvh.me` (→127.0.0.1) kullan.

---

## 3. Ortam Değişkenleri (env)

| Değişken | Nerede | Açıklama |
|---|---|---|
| `DATABASE_URL` | api/worker | Postgres (app rolü, RLS'e tabi) |
| `DATABASE_URL_ADMIN` | api | super_admin bypass için yetkili rol (ayrı) |
| `REDIS_URL` | api/worker | |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | api | Kısa access + rotating refresh |
| `ACCESS_TOKEN_TTL` (15m) / `REFRESH_TOKEN_TTL` (30d) | api | |
| `TOTP_ENC_KEY` | api | 2FA secret şifreleme (envelope) |
| `KODBOX_KEK_V{n}` (`KODBOX_KEK_V1`, …) | api/worker | PII envelope encryption kök anahtarı (KEK, 64 hex) — DB'de asla bulunmaz (SECURITY.md §13). Randevu modülü ilk tüketici |
| `KODBOX_KEK_AKTIF_VERSIYON` (opsiyonel) | api/worker | Aktif KEK sürüm no (rotasyon; yoksa en yüksek `_V{n}`) |
| `TURNSTILE_SECRET_KEY` | api | Cloudflare Turnstile server doğrulama (siteverify) — Randevu public POST bot koruması (**secret**) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | web | Turnstile widget site key (public — sır değil; firma web sitesine gömülür) |
| `R2_*` (account, bucket, key, secret, public_base) | api/worker | Cloudflare R2 |
| `MAIL_WEBHOOK_URL` / `MAIL_WEBHOOK_SECRET` | worker | `{to,email,subject,html}` POST + HMAC imza (`x-kodbox-signature`) |
| `MAIL_WEBHOOK_AUTH_HEADER` / `MAIL_WEBHOOK_AUTH_VALUE` | worker | Opsiyonel: alıcı webhook statik header auth (ör. n8n "Header Auth") istiyorsa header adı+değeri; ikisi de set ise isteğe eklenir |
| `TELEGRAM_*` (opsiyonel) | worker | DB'deki `integration_setting` öncelikli |
| `VAPID_PUBLIC_KEY` | api/worker | Web Push VAPID public anahtar |
| `VAPID_PRIVATE_KEY` | api/worker | Web Push VAPID private anahtar (**secret**, koda gömülmez) |
| `VAPID_SUBJECT` | api/worker | `mailto:` iletişim adresi (web-push spesifikasyonu gereği) |
| `SENTRY_DSN` | api/web | |
| `APP_DOMAIN` (`kodbox.com.tr`) / `PANEL_HOST` (`my.kodbox.com.tr`) | hepsi | Host çözümleme |
| `NEXT_PUBLIC_API_BASE` / `NEXT_PUBLIC_SOCKET_URL` / `NEXT_PUBLIC_R2_PUBLIC_BASE` | web | |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | web | İstemci `PushManager.subscribe` için public anahtar (public — sır değil) |
| `APP_BUILD_ID` | web | Sürüm/cache invalidation (FRONTEND.md §4.10) |

> **Sırlar koda gömülmez** (prd.md NFR); Coolify secret yöneticisinde tutulur. `BOOTSTRAP` env'inde **şifre yok** (CLI + kurulum linki).

---

## 4. Domain & TLS

| Host | Hedef |
|---|---|
| `kodbox.com.tr` | Tanıtım sitesi (ayrı proje) |
| `my.kodbox.com.tr` | Web (panel) |
| `*.kodbox.com.tr` | Web (misafir; `{slug}.` host'tan firma) |
| `api.kodbox.com.tr` | API (veya web ile aynı origin altında `/api`) |

- **Wildcard DNS:** `*.kodbox.com.tr` → sunucu IP (A/AAAA). `my` ve `api` ayrıca tanımlı.
- **Wildcard TLS:** `*.kodbox.com.tr` sertifikası **DNS-01 challenge** ile (Cloudflare API token). Coolify/Traefik Let's Encrypt DNS-01 ile yeniler. Yeni firma subdomain'i otomatik kapsanır (ek iş yok).
- **Yasaklı subdomain listesi** uygulamada zorlanır (BACKEND slug-kontrol): `my, admin, api, www, app, static, cdn, mail` (SCHEMA/PRD).
- **İleri-dönük özel domain (v1 dışı):** firma `menu.banukafe.com` → CNAME; Coolify'a domain eklenir + `firma_domain` eşleştirmesi; middleware host'tan çözer (mimari değişmez). **Not:** `firma_domain` tablosu v1 şemasında **tanımlı değildir** (bkz. prd.md Kapsam Dışı, SCHEMA.md); bu adım yalnızca özel domain özelliği açıldığında devreye girer.

---

## 5. Coolify Dağıtımı

- **Üç kaynak (resource):** `api` (HTTP+WS), `web` (Next), `worker` (komut: BullMQ consumer). Aynı repo, farklı build/start.
- **Domainler:** `web`'e `my.kodbox.com.tr` + `*.kodbox.com.tr`; `api`'ye `api.kodbox.com.tr`.
- **Migration:** deploy adımında `prisma migrate deploy` (release komutu) — uygulama başlamadan şema güncel.
- **Sağlık kontrolü:** `/health` (api), Next health (web). Coolify health check + otomatik restart.
- **WebSocket:** Traefik sticky/upgrade ayarı; Socket.io Redis adapter çoklu-instance için.

> **Bildirim realtime notu (gelecek sağlamlaştırma):** `emitToUser`/`emitToTenant` bugünkü haliyle Socket.io'nun mevcut Redis adapter'ı üzerinden çalışır (tek `server.to(oda).emit()` çağrısı, adapter sayesinde tüm instance'lara yayılır); ancak yeni `user:{userId}` odasının da bu adapter altında doğru yayıldığı **ölçekte (çok-instance) doğrulanmalıdır**. Bu, v1'de mevcut tek-instance/az-instance desenin bir uzantısıdır — ayrı bir mimari değişiklik gerektirmez, yalnız ölçek büyüdüğünde regresyon testine konu edilecek bir kalemdir.

- **Ölçek:** dikey (prd.md — 50-100 firma); yatay erken optimizasyon değil. Worker tek instance yeter (BullMQ kilitli işler).

---

## 6. Arka Plan İşleri (BullMQ)

| Kuyruk | İş | Politika |
|---|---|---|
| `mail` | Webhook'a `{to,subject,html}` POST | Üstel backoff retry; kalıcı hata → dead-letter + uyarı |
| `trash-purge` | 30 gün dolan trash_item hard-delete | Zamanlı (cron) job; audit silmez |
| `alerts` | system_alert → panel/e-posta/Telegram | Çok kanal; kanal hatası loglanır |
| `push` | `push_subscription`'lara `web-push.sendNotification` ile gönderim | Üstel backoff retry; **404/410 → abonelik soft-delete** (kalıcı hata; yeniden denenmez) |
| `notification-purge` | N gün (öneri: 90 gün) geçen `notification` kayıtlarını soft-delete | Zamanlı (cron) job — `trash-purge` ile aynı aile; audit silmez |

---

## 7. Yedekleme & Gözlemlenebilirlik (prd.md NFR)

- **Postgres:** günlük otomatik yedek + **PITR**. Restore tatbikatı periyodik. (30 gün çöp kutusu iddiası ancak sağlam yedekle anlamlı.)
- **R2:** nesne sürümleme (versioning).
- **Audit log:** append-only; yedeklere dahil; uygulama silmez.
- **İzleme:** Sentry (hata), structured log, `/health`, temel uptime/performans uyarısı → super admin (panel+e-posta+Telegram).
- **Veri ikameti:** Postgres + R2 AB/TR bölgesinde (KVKK).

---

## 8. Başlangıç Sırası (özet checklist)
1. Repo: pnpm workspace + Turborepo iskeleti (`apps/api`, `apps/web`, `packages/*`).
2. `docker-compose` (db+redis) → `prisma migrate` (şema + RLS).
3. **Faz 0 PoC** (RLS üç testi — `TESTING.md`) geçsin → ancak sonra Faz 1.
4. `create-admin` CLI → ilk platform_admin → kurulum linki ile giriş (KK#1).
5. Coolify: api/web/worker + domainler + wildcard TLS + secret'lar + migrate-on-deploy.
