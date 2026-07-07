# Kodbox — Güvenlik Detayları (SECURITY.md)

> Sürüm: 1.2 · Tarih: 2026-07-04 · Durum: Onay için taslak
>
> Revizyon 1.2: **Bildirim Çekirdek Servisi** kapsamında Web Push (VAPID) gizli anahtar politikası + abonelik sahiplik doğrulaması eklendi (§10.1); `/bildirimler*` ve `/push/*` uçları rate-limit tablosuna eklendi (§4); realtime `user:{userId}` oda izolasyonunun `userId`'yi istemciden değil JWT'den alması notu eklendi (§8).
>
> Revizyon 1.1 (doküman denetimi düzeltmeleri): Misafir CORS v1 = yalnız `*.kodbox.com.tr`; özel domain + `firma_domain` allowlist **v1 dışı / ileri-dönük** olarak etiketlendi. "super_admin" = `platform_admin` terim notu eklendi (§8).
>
> Bu belge `prd.md`'nin güvenlik prensiplerini **uygulanabilir detaylara** indirger: CORS, CSRF, CSP, rate-limit, şifre/oturum politikaları. İlgili: `prd.md` (NFR, Kimlik & Oturum), `BACKEND.md`, `DEPLOY.md`.

---

## 1. Kimlik Doğrulama & Oturum (özet — prd.md Seçenek A)
- **Access token:** JWT, kısa ömür (~15 dk), bellekte (web), `Authorization: Bearer`. Capability **gömülmez** (her istekte hesap).
- **Refresh token:** rotating, **httpOnly + Secure + SameSite=Lax** cookie; DB'de hash'li (`session`); uzaktan iptal edilebilir.
- **İptal:** session.revoked → refresh geçersiz + Redis pub-sub ile **soket düşürme**. Access en geç bir yenileme döngüsünde (15 dk) etkisiz.
- **Token saklama:** access localStorage'da **tutulmaz** (XSS yüzeyi); bellekte + refresh cookie.

## 2. Şifre Politikası
- Min 10 karakter; en az 1 harf + 1 rakam (zod). Yaygın/sızmış şifre listesi kontrolü (opsiyonel, öneri).
- **Hash:** Argon2id (veya bcrypt cost≥12). Şifre asla loglanmaz/düz tutulmaz/env'de durmaz.
- Şifre değişince diğer oturumları iptal seçeneği (öneri).

## 3. İki Adımlı Doğrulama (2FA / TOTP)
- Authenticator/TOTP; enrollment (QR + doğrulama) + **kurtarma kodları** (hash'li, tek kullanım).
- `totp_secret` **şifreli** saklanır (envelope, `TOTP_ENC_KEY`).
- v1 zorunlu kapsam: **super_admin yıkıcı işlemleri** (firma/modül tam silme): ad-yazma **+** TOTP birlikte.

## 4. Kaba Kuvvet & Rate Limit
Endpoint-bazlı (Redis sayaç). Aşımda `429 RATE_LIMITED`.

| Endpoint | Limit | Ek |
|---|---|---|
| `POST /auth/login` | IP+eposta: 5/dk, 20/sa | Art arda hatada geçici hesap kilidi; başarısızlar loglanır |
| `POST /auth/forgot` | IP+eposta: 3/sa | Enumeration yok (hep aynı yanıt) |
| `POST /auth/reset` · `/setup` | token: tek kullanım + süreli | |
| `GET /public/menu/:masa` | IP: 60/dk | Salt-okunur |
| `POST /public/garson-cagri/:masa` | masa: cooldown ~60sn + IP limit | Spam engeli |
| `POST /push/abone` · `/push/abonelik-iptal` | kullanıcı/IP: genel API tavanı | Ek özel limit gerekmez; abonelik sayısı doğal olarak düşük hacimli |
| `GET /bildirimler*` | kullanıcı/IP: genel API tavanı | Salt-okunur, düşük risk |
| Genel API | kullanıcı/IP: makul tavan | prd.md "tüm API'larda hız sınırı" |

## 5. CORS
- **Panel/API:** `Access-Control-Allow-Origin` = `my.kodbox.com.tr` (+ dev `*.localhost`). `credentials: true` (cookie). Yalnız bilinen origin'ler.
- **Misafir (v1):** Yalnız `*.kodbox.com.tr` wildcard origin'leri. Misafir public endpoint'leri **cookie'siz** olduğundan joker origin + credentials çelişkisi yaşanmaz.
- **Özel domain CORS (v1 dışı — ileri-dönük):** Firma kendi domainini bağladığında (CNAME) onaylı domainler bir `firma_domain` allowlist'inden **dinamik** doğrulanacaktır. Bu tablo ve akış **v1 kapsamında değildir** (bkz. prd.md Kapsam Dışı; `SCHEMA.md`'de `firma_domain` tablosu v1'de tanımlı değildir) — mimari host→tenant çözümlemesiyle buna hazırdır, ancak v1'de uygulanmaz.
- Preflight cache makul; izinli method/header sınırlı.

## 6. CSRF
- Refresh token cookie tabanlı → **CSRF önlemi**: `SameSite=Lax` + durum değiştiren isteklerde **çift gönderim (double-submit) CSRF token** veya `/auth/refresh`'i yalnız `SameSite` + origin kontrolü ile koru.
- Bearer access token taşıyan API çağrıları CSRF'e kapalı (cookie ile otomatik gönderilmez); kritik olan refresh ve cookie'li uçlar.
- `Origin`/`Referer` doğrulaması durum değiştiren uçlarda.

## 7. CSP & Güvenlik Başlıkları
- **CSP:** `default-src 'self'`; `img-src 'self' <R2_PUBLIC_BASE> data:`; `connect-src 'self' <API> <SOCKET> <SENTRY>`; `script-src 'self'` (inline yok / nonce); `frame-ancestors 'none'`.
- `Strict-Transport-Security` (HSTS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (kamera/mikrofon kapalı).
- Misafir yüzeyde firma logosu R2'den → `img-src`'a R2 dahil; firma serbest script **yükleyemez** (DESIGN.md — sınırlı brand token).

## 8. Veri İzolasyonu & Yetki (tekrar-vurgu)
> Terim notu: bu belgede "super_admin", kod/enum değeri **`platform_admin`** rolünün insan-dili etiketidir (kanonik sözlük: prd.md §Kimlik & Oturum). Kodda `super_admin` adlı bir rol değeri yoktur.
- RLS fail-closed (SCHEMA.md §0.2) son savunma; servis tenant guard kuşak+kemer.
- Platform bypass (`platform_admin`) yalnız `DATABASE_URL_ADMIN` rolü + loglu (`audit_log.is_rls_bypass`).
- Platform admin firma müşterisi (misafir) verisine erişemez (ayrı public rol/politika).
- Efektif yetki sunucuda; **API son söz**, frontend yalnız gizler.
- **Realtime kullanıcı-oda izolasyonu (Bildirim Çekirdek Servisi):** Soket, handshake'te `tenant:{tenantId}` odasına ek olarak `user:{userId}` odasına katılır; `userId` **JWT'den** alınır, istemciden gelen değere güvenilmez (bkz. BACKEND.md §5.6). Böylece `notification.yeni` / `notification.okundu` event'leri yalnız ilgili kullanıcının kendi soketine düşer, başka bir kullanıcı/firma bu odadan bildirim alamaz.

## 9. Dosya Güvenliği (R2)
- Yükleme: MIME + boyut + uzantı doğrulama; görsel yeniden işleme/resize (öneri); EXIF temizliği.
- Public yalnız ilgili firma yayını kapsamında; private → imzalı/süreli URL veya proxy. Firma A, Firma B dosyasına erişemez.

## 10.1 Web Push (VAPID)
- **Anahtar çifti:** `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` sunucuda (worker/api); `NEXT_PUBLIC_VAPID_PUBLIC_KEY` istemciye gömülür (VAPID public anahtar sır **değildir** — `PushManager.subscribe` için gereklidir). `VAPID_PRIVATE_KEY` asla client'a çıkmaz; DEPLOY.md §3 secret politikasına tabidir.
- **Abonelik sahiplik doğrulaması:** `POST /push/abone` isteğinde `user_id`/`tenant_id` **JWT'den** alınır, istemciden gelen değere güvenilmez (mevcut tenant/user izolasyon ilkesiyle birebir). Bir kullanıcı başka bir kullanıcı adına abonelik yazamaz.
- **Payload:** Push mesaj gövdesi tarayıcı/OS push servisine gittiği için **minimal** tutulur (~4KB sınırı): yalnız `id` + kısa `baslik` + kısa özet + `url`; hassas/PII veri push payload'ına konmaz — tıklanınca uygulama içi `GET /bildirimler/:id` (veya mevcut liste) ile tam veri çekilir.
- **Şifreleme:** Push mesaj gövdesi `web-push` kütüphanesinin uyguladığı standart uç-uca şifreleme (aes128gcm, abonenin `p256dh`/`auth` anahtarlarıyla) ile korunur; ek bir uygulama-seviyesi şifreleme gerekmez.
- **Expired abonelik temizliği:** Gönderim 404/410 dönerse `push_subscription.deleted_at` set edilir (soft-delete); tekrar gönderim denenmez.

## 10. Webhook (giden — mail)
- `MAIL_WEBHOOK_SECRET` ile **imzalı** istek (HMAC başlığı). Alıcı imzayı doğrular.
- Yalnız `{to, subject, html}` gönderilir; PII minimumda; teslim hatası → retry + dead-letter + super admin uyarısı.

## 11. Sırlar & Denetim
- Sırlar (DB, R2, JWT, TOTP key, webhook secret) ortam/secret yöneticisinde; koda **gömülmez** (prd.md NFR).
- Bağımlılık güvenlik taraması (CI: `pnpm audit` / Dependabot).
- Tüm güvenlik olayları (giriş hatası, kilit, bypass, iptal, yıkıcı işlem) `audit_log` + gerekiyorsa `system_alert`.

## 12. KVKK
- Veri AB/TR bölgesi (Postgres + R2). Erişim izolasyonu birincil mekanizma RLS + politikalar.
- Şifreleme modüle göre (manifest); yalnız gerçek PII (envelope); aranan işlevsel alanlar değil.
- Audit append-only (denetlenebilirlik); soft-delete ile "kim yaptı" bağı korunur.
