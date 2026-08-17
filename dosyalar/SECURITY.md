# Kodbox — Güvenlik Detayları (SECURITY.md)

> Sürüm: 1.4 · Tarih: 2026-07-19 · Durum: Onay için taslak
>
> Revizyon 1.4: **Randevu v1.9 senkronu** — telefon spam penceresi ayarı `randevu_ayar.spam_penceresi_gun`
> kolonuna taşındı ve **beklemede+aktif** kayıtları sayar (§4); Idempotency-Key auth zincirinden
> önce (§4). §13 kripto mimarisi değişmez (jenerik); hassas alan sayısı 4→6 (`not_sifreli`,
> `tamamlama_notu_sifreli`) — kolonlar `_sifreli` soneki taşımalı, aksi halde boot durur (§13 / §1.9).
>
> Revizyon 1.3: **Randevu Modülü** (prd-randevu.md v1.6) senkronu — `/public/randevu/*` için rate-limit satırları (§4) + **CORS `*` istisnası** (§5, cookie'siz Bearer auth) + **`TURNSTILE_SECRET_KEY`** sırlar listesine (§11) eklendi. `ThrottlerGuard`'ın bugün bağlı olmadığı ve randevu için çalışan bir guard kurulması gerektiği not düşüldü (§4).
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
- **Doğrulama toleransı:** TOTP doğrulamada ±30 sn saat-kayması toleransı (telefon drift + ağ gecikmesi). Sıfır tolerans kodların sürekli reddine yol açar.
- **Kurtarma kodu kullanımı:** kurtarma kodları TOTP yerine geçer (cihaz kaybı) ve **tek-kullanımlık** işaretlenir (`recovery_code.used_at`); kullanılan kod bir daha kabul edilmez.
- **Replay koruması:** başarılı bir TOTP kodu tolerans penceresi (~90 sn) içinde tekrar kabul edilmez (Redis).
- **Rate-limit:** 2FA doğrulama uçları (`/me/2fa/verify`, `/me/2fa/recovery`, `DELETE /me/2fa`, yıkıcı işlem TOTP geçitleri) per-kullanıcı brute-force tavanına tabidir (Redis sayaç → `429`).
- **İkinci faktör (ortak):** Hassas işlemler (2FA kaldır/yenile, firma/modül tam silme) üç yoldan biriyle doğrulanır: güncel TOTP kodu **veya** kurtarma kodu **veya** (e-postaya gönderilen 6 haneli kod + hesap şifresi birlikte). E-posta kodu = TOTP alternatifi/kurtarma yolu (cihaz kaybı); **login 2FA kanalı değildir** — prd.md §Kapsam Dışı'nın "e-posta 2FA kanalı" istisnası bu kullanım için güncellendi (2026-07-18). E-posta kodu tek başına yetmez, şifre şarttır.
- **E-posta doğrulama kodu:** `POST /me/2fa/email-code` 6 haneli kod üretir, Redis'te hash'li + 10 dk TTL saklar, `2fa_dogrulama_kodu` şablonuyla kuyruğa atar; tek kullanım. Gönderim rate-limitli (3/10 dk).
- **Kaldırma:** `DELETE /me/2fa` yukarıdaki ikinci faktörle doğrulanır; secret temizlenir, kurtarma kodları silinir, audit yazılır. `enroll` zaten aktif 2FA'yı sessizce ezmez.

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
| `GET /public/randevu/*` | IP: makul tavan | Müsait gün/saat/sebep/kvkk-metin — scraping'e karşı GET'ler de limitli |
| `POST /public/randevu` | IP: sliding-window (platform ayarı) + telefon blind-index (`randevu_ayar.spam_penceresi_gun`, beklemede+aktif sayar) | + Turnstile + Origin (yumuşak) + slot geçerlilik; API key JS'de görünür → çok katman. Idempotency-Key auth zincirinden önce (v1.9) |
| `/n8n/randevu/*` | anahtar-başına (keyId) Redis sabit-pencere (300/dk) | Güvenilir sunucu (n8n); public'ten yüksek limit |
| Genel API | kullanıcı/IP: makul tavan | prd.md "tüm API'larda hız sınırı" |

> **Randevu — altyapı notu:** Mevcut `@nestjs/throttler` `ThrottlerGuard` bugün hiçbir yere bağlı değildir (dekoratörler işlevsiz). Randevu public uçları için ya guard global bağlanmalı + Redis storage eklenmeli ya da modül-özel Redis sliding-window sayaç yazılmalıdır — "hazır" varsayılmamalı (prd-randevu.md v1.9 Not #14).

> **Randevu — n8n/otomasyon anahtar sınıfı (`nk_…`; prd-randevu-n8n.md):** Public formun (`rk_…`, bot-yüzeyli, PII döndürmez) yanına **ikinci, yüksek-güven sunucu-only anahtar sınıfı** kuruldu: `randevu_n8n_key` (SHA-256 hash; süper admin yönetir). `N8nKeyGuard` deseni `ApiKeyGuard` ile birebir (bootstrap `prisma.admin` + audit `is_rls_bypass`). **Turnstile/Origin YOK** (n8n tarayıcı değil); yerine opsiyonel **IP allowlist** (`izinli_ipler`, boş=tümü). Anahtar tek başına yetki değildir — savunma derinliği: hassas uçlarda (PII dönen okuma + mutasyonlar) **K1** zorlanır: istekteki `talepEdenTelefon` firmanın `randevu_yetkili_telefon` (PII şifreli + hmac; firma yönetir) listesinde olmalı, yoksa **403 `YETKISIZ_TELEFON`**. Her hassas erişim **KVKK erişim logu**na yazılır (§7.2 KVKK.md — kim/ne zaman/ne/hangi veri). Rate-limit: anahtar-başına Redis sabit-pencere.

## 5. CORS
- **Panel/API:** `Access-Control-Allow-Origin` = `my.kodbox.com.tr` (+ dev `*.localhost`). `credentials: true` (cookie). Yalnız bilinen origin'ler.
- **Misafir (v1):** Yalnız `*.kodbox.com.tr` wildcard origin'leri. Misafir public endpoint'leri **cookie'siz** olduğundan joker origin + credentials çelişkisi yaşanmaz.
- **Özel domain CORS (v1 dışı — ileri-dönük):** Firma kendi domainini bağladığında (CNAME) onaylı domainler bir `firma_domain` allowlist'inden **dinamik** doğrulanacaktır. Bu tablo ve akış **v1 kapsamında değildir** (bkz. prd.md Kapsam Dışı; `SCHEMA.md`'de `firma_domain` tablosu v1'de tanımlı değildir) — mimari host→tenant çözümlemesiyle buna hazırdır, ancak v1'de uygulanmaz.
- **Randevu Public API (`/public/randevu/*`) — her origin'e açık (prd-randevu.md v1.9):** Bu uçlar firmanın **kendi (3. taraf) web sitesinden** tarayıcıyla çağrılır ve **cookie/credential taşımaz** (kimlik `Authorization: Bearer <api_key>` ile). Bu yüzden `Access-Control-Allow-Origin: *` verilir — yukarıdaki `*.kodbox.com.tr` kısıtı bu rota ailesine uygulanmaz. Güvenlik CORS'a değil **Turnstile + DB constraint + rate-limit** katmanlarına dayanır; `randevu_api_key.izinli_originler` yalnız **sunucu-tarafı yumuşak kontroldür** (CORS'u zorlamaz, Origin/Referer spoof edilebilir → güvenlik sınırı sayılmaz). Bu, "özel domain CORS v1 dışı" kuralına bilinçli bir istisnadır: allowlist değil, tam açık `*`.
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
- Sırlar (DB, R2, JWT, TOTP key, webhook secret, **`TURNSTILE_SECRET_KEY`** — Randevu public bot koruması) ortam/secret yöneticisinde; koda **gömülmez** (prd.md NFR). Turnstile **site key** (widget) sır değildir, firma web sitesine gömülür. Platform geneli tek site/secret çifti; yeni tenant domaini widget'ın izinli hostname listesine eklenmeli (veya hostname doğrulaması bilinçli gevşek bırakılmalı — bkz. prd-randevu.md Mimari #5). PII şifreleme KEK'i: **`KODBOX_KEK_V{n}`** (§13).
- Bağımlılık güvenlik taraması (CI: `pnpm audit` / Dependabot).
- Tüm güvenlik olayları (giriş hatası, kilit, bypass, iptal, yıkıcı işlem) `audit_log` + gerekiyorsa `system_alert`.

## 12. KVKK
- Veri AB/TR bölgesi (Postgres + R2). Erişim izolasyonu birincil mekanizma RLS + politikalar.
- Şifreleme modüle göre (manifest `hassasAlanlar`); yalnız gerçek PII (§13 envelope encryption);
  aranan işlevsel alanlar şifrelenmez (eşitlik gereken PII'de `_hmac` blind index kullanılır).
- Audit append-only (denetlenebilirlik); soft-delete ile "kim yaptı" bağı korunur.
- **Veri işleyen–veri sorumlusu ilişkisi (AÇIK BORÇ):** Modül, bir firmanın kendi
  müşterisinin PII'sini işlediğinde (örn. randevu alan hasta), KVKK'da **veri sorumlusu
  firmadır, KodBox veri işleyendir**. §13'teki mimari platform operatörünün PII'yi teknik
  olarak çözebildiğini kabul eder; KVKK bunun için firmayla **yazılı veri işleme sözleşmesi
  (DPA)** ve aydınlatma metninde bu işlemenin açıklanmasını gerektirir. Şifreleme tek başına
  bu hukuki yükümlülüğü karşılamaz — PII işleyen ilk modül canlıya çıkmadan kapatılmalı
  (kurucu + hukukçu kararı).
- **Uygulama sözleşmesi (2026-08-16):** Bu maddelerin **nasıl kapatılacağı** `prd-kvkk.md`'de:
  `core/kvkk` katmanı + `ModulKvkkProvider`, saklama politikası motoru, veri sahibi talep
  dosyası, PII maskeleme + maskesiz-erişim logu (`<modul>.pii.goruntule`), firma denetim
  görünümü. PII işleyen modül KVKK sağlayıcısı bildirmeden **boot edemez** (§13 fail-fast
  disiplininin ikizi).
- **Kanonik takip:** Bu açık borç (+ retention somut değeri + purge job + tek-müşteri
  erişim/silme akışı) artık modülden bağımsız, platform-geneli `KVKK.md`'de takip edilir
  (CLAUDE.md §0). Yeni bir modül PII işlemeye başlarsa bu maddeleri tekrar açmaz, `KVKK.md`'deki
  platform kararına uyar.

## 13. Kripto Mimarisi (envelope encryption — firma bazlı PII)

> Bu bölüm, `hassasAlanlar` ilan eden modüllerin PII'sini nasıl şifrelediğini tanımlar.
> Kanonik kaynak burasıdır; `MODULE-STANDARD.md §1.9` buna atıf yapar.

### 13.1 Tehdit modeli ve sınırı
- **Karşılanan:** *DB'ye erişen okuyamaz.* Anahtar (KEK) env'de/secret yöneticisinde durur,
  **DB'de asla bulunmaz**. Dump, yedek, read-replica ve kötü niyetli DBA yalnız ciphertext ile
  KEK-ile-sarılı DEK'i görür — KEK olmadan çözemez.
- **Karşılanmayan (kabul edilen):** Çalışan uygulama sunucusu + KEK'e sahip olan (platform
  operatörü) PII'yi çözebilir — firma paneli tam telefonu gösterecekse bu zorunludur. Uçtan
  uca şifreleme (anahtar tenant'ta) bilinçli olarak seçilmedi: paneli, public yazımı, aramayı
  ve anahtar kurtarmayı kırardı. Hukuki tarafı §12'de (DPA/aydınlatma).

### 13.2 Anahtar hiyerarşisi
```
KEK (env: KODBOX_KEK_V<n>, 64 hex)              — DB'de YOK; firma DEK'lerini sarar
  └─ AES-256-GCM(KEK, DEK) → tenant_dek.dek_sifreli
       DEK (firma başına rastgele 32 byte)      — cache'te düz, DB'de sarılı
         ├─ AES-256-GCM(DEK, PII) → *_sifreli   — kolon başına AAD ile
         └─ HKDF(DEK, "kodbox:hmac:<amaç>") → HMAC-SHA256 → *_hmac  — blind index
```
- `tenant_dek.tenant_id = NULL` → **platform kapsamı** (firmaya ait olmayan sırlar; TOTP).
  Partial unique index ile en fazla bir platform satırı (yarış durumunda ikilenmez).
- Ciphertext formatı: `v1:<iv>:<authTag>:<ciphertext>` (hex). `v` öneki ileride DEK
  rotasyonu için kuşak taşır (bugün yalnız `v1`).

### 13.3 AAD (Additional Authenticated Data)
Her PII değeri `tenant_id:tablo:kolon:satir_id`'ye kriptografik olarak bağlanır. DB'ye YAZMA
erişimi olan biri bir ciphertext'i başka satıra/kolona/firmaya kopyalarsa GCM doğrulaması
çözmeyi **reddeder** (örn. iki müşterinin telefonunu takas etmek imkânsız).
- **Satır id'si INSERT'ten önce üretilir** (`CryptoService.yeniSatirId()` → `randomUUID()`),
  çünkü AAD ona bağlıdır. SCHEMA.md §0.1'in `gen_random_uuid()` default'u yerinde kalır (yalnız
  id verilmediğinde devreye girer) — bu bir sapma değil, `sifrele()`'nin id'yi zorunlu
  parametre alması bu disiplini tip sisteminde zorlar.

### 13.4 Blind index (firmalar arası korelasyon yok)
Eşitlik araması gereken PII (örn. "bu telefon son 7 günde kullanıldı mı?") için `_hmac`
kolonu. Anahtarı firmanın **kendi DEK'inden** HKDF ile türetilir → aynı değer farklı firmalarda
**farklı** hmac üretir. Tek global pepper kullanılsaydı DB'yi ele geçiren biri "bu telefon hem
X kliniğinde hem Y merkezinde" korelasyonunu kurabilirdi; bu tasarımda kuramaz. Normalizasyon
(telefon boşluk/tire) hmac'ten ÖNCE çağıranın sorumluluğudur.

### 13.5 Crypto-shredding (KVKK silme hakkı)
Firma hard-delete (`TrashProcessor.purgeFirma`) → firmanın DEK'i imha edilir → tüm PII **O(1)**
işlemle kalıcı olarak okunamaz hale gelir. Satır satır silmeye gerek yoktur.
- Soft-delete DEK'e dokunmaz (30 gün çöp kutusu içinde geri yükleme tam çözülebilir kalır).
- `tenant_dek` FK'si `ON DELETE CASCADE` (anahtar, koruduğu firmadan uzun yaşamaz) + purge'da
  açık silme (audit + niyet netliği).
- **Hijyen:** PII asla `audit_log.old_value/new_value`'ya düz metin yazılmaz (append-only tablo;
  aksi halde crypto-shred'i boşa çıkarır).
  - ⚠️ **Bilinen sapma (2026-08-16 denetimi):** Randevu **reddetme sebebi** serbest metni bu
    kurala aykırı olarak `new_value`'ya düz yazılıyor (`randevu.service.ts:1401`). Ayrıca
    `audit_log.ip` ziyaretçi IP'si taşıyor ve tablonun retention'ı yok → crypto-shred sonrası
    da kalır. Takip: `KVKK.md` madde #5, kanıt: `KVKK-RANDEVU-DENETIM.md` B4/B7/B11.

### 13.6 DEK erişimi ve audit
DEK okuma/yazma `RlsBypassService` (bypass'ın tek loglu kapısı) üzerinden gider → her DEK
**fetch / oluşturma / imha** `audit_log`'a (`is_rls_bypass=true`) yazılır. Bu sıcak yol değildir:
DEK process başına firma başına bir kez cache'lenir (yalnız bellek, Redis'e/diske düz DEK asla
yazılmaz); asıl sık çağrılan `coz()` DB'ye hiç gitmez. Böylece audit hem ucuz hem de
insider/adli senaryoda "hangi firmanın DEK'i ne zaman açıldı" sinyalini verir.

### 13.7 KEK rotasyonu
Yeni `KODBOX_KEK_V<n+1>` eklenir, `KODBOX_KEK_AKTIF_VERSIYON` kaydırılır. Yalnız `tenant_dek`
satırları yeniden sarılır (PII verisine **hiç** dokunulmaz; DEK'in ham baytları değişmez → cache
invalidation gerekmez). Geçiş penceresinde her iki KEK env'de bulunur; **eski KEK, tüm DEK'ler
yeni KEK ile sarılana kadar imha edilmez** (aksi halde o DEK'ler ve dolayısıyla PII okunamaz olur).
DEK rotasyonu v1 kapsamı dışıdır (maliyeti O(tenant PII satırı); backlog).

### 13.8 KEK yedekleme & kurtarma (PROD ÇIKIŞ KAPISI)
**KEK kaybı = tüm PII'nin kalıcı kaybıdır.** Normal veri kaybından farkı: ciphertext "veri gibi"
durduğu için fark edilmesi gecikir.
- Üretim: `openssl rand -hex 32` (güvenilir makine; sonuç Git/Slack/e-postaya girmez).
- **Üç kopya, farklı hata modları için:** (1) operasyonel — Coolify env; (2) dijital yedek —
  şifre yöneticisi; (3) offline — kasada basılı kağıt.
- **Ayrım kuralı:** KEK, Postgres yedeğiyle **aynı yerde/hesapta tutulmaz** — yoksa o hesabı ele
  geçiren ikisini birden alır ve şifrelemenin amacı kendini geçersiz kılar.
- **Kurtarma tatbikatı (prod öncesi ZORUNLU, fiilen bir kez):** yedek → scratch DB'ye geri yükle
  → **yalnız kağıt kopyadaki KEK ile** (env'den değil, elle) bilinen bir PII'yi çöz. Çözülmüyorsa
  prod'a çıkılmaz. Her KEK rotasyonunda (kağıt kopya güncellenir!) + yılda bir tekrarlanır.

### 13.9 Fail-fast
`KODBOX_KEK_V1` yoksa veya 64 hex değilse `EnvKekProvider` **boot'ta throw eder — dev dahil**.
Eski `TOTP_ENC_KEY`'in "dev'de sessizce sıfır anahtara düş" davranışı bilinçli olarak
tekrarlanmaz: sessiz zayıf anahtar, şifreli sanılan veriyi fiilen korumasız bırakır.
