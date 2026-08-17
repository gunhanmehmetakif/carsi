# Kodbox — Backend Mimari & API Sözleşmesi (BACKEND.md)

> Sürüm: 1.5 · Tarih: 2026-07-20 · Durum: Onay için taslak
>
> Revizyon 1.5: **Modül Dış API'leri** (MODULE-STANDARD §1.19) — `/firmalar/:id/moduller/:mid/api/*`
> jenerik 5 uç eklendi (§5.5): modülün ilan ettiği dış API'lerin durum/üret/yenile/iptal/origin
> yönetimi, `ModulApiProvider` sözleşmesi üzerinden. Randevu'nun eski bespoke
> `/admin/randevu/api-key/*` uçları kaldırıldı — tek kanonik yüzey (konsolidasyon).
>
> Revizyon 1.4: **Randevu Modülü v1.9 senkronu** — v1.7/v1.8 uçları eklendi: talepler +
> onayla/reddet (onay akışı), tamamla/gelmedi, rapor (`randevu.rapor.goruntule` — **yeni
> capability**, takvimden ayrı), çalışan/etiket/dil/sebep-çeviri ayar CRUD'ları, public
> `calisanlar`/`diller` + `?dil=`. Auth zinciri sırası netleşti (Idempotency-Key önce,
> beklemede kayıtlar spam sayımına dahil). Ayarlar (`spam_penceresi_gun`,
> `randevu_onceden_alma_dk`) `randevu_ayar` kolonuna taşındı.
>
> Revizyon 1.3: **Randevu Modülü** (prd-randevu.md v1.6) — panel + platform + public `/randevu`·`/public/randevu` rota aileleri (§5.5) ve **modül-özel `error.code` uzantısı** (§5.2: `SLOT_GECERSIZ`, `TELEFON_SPAM`, `API_KEY_GECERSIZ` vb.) eklendi. Public iptal ucu ertelendi; API-key auth/Turnstile/rate-limit guard'ın kod tabanında **emsalsiz** olduğu (ilk kez kurulacağı) not düşüldü.
>
> Revizyon 1.1 (doküman denetimi düzeltmeleri): `packages/capability`'nin **CASL kullanmadığı** netleştirildi; bypass dili SCHEMA.md ile birebir hizalandı (`DATABASE_URL_ADMIN`, `is_rls_bypass`); §5.5'e **modül yüzey eşleme** notu eklendi.
>
> Revizyon 1.2: **Bildirim Çekirdek Servisi** eklendi — `core/notifications`, `NotificationService.notify()` kapısı (sabit imza), bildirim endpoint'leri (§5.5), `RealtimeService.emitToUser` + iki yeni event (§5.6), BullMQ `push`/`notification-purge` kuyrukları (bkz. DEPLOY.md §6).
>
> Bu belge backend'in **çekirdek mimarisini**, monorepo yapısını ve **API sözleşmesini** tanımlar. `FRONTEND.md`'nin backend karşılığıdır. İlgili: `prd.md`, `SCHEMA.md`, `MODULE-STANDARD.md`.

---

## 1. Monorepo Yapısı (pnpm workspaces + Turborepo)

Tek repo; backend + frontend + paylaşılan paketler.

```
kodbox/
├── apps/
│   ├── api/                     # NestJS (backend)
│   │   ├── src/
│   │   │   ├── core/            # çatı: auth, tenant/rls, ability, audit, mail,
│   │   │   │                    #   realtime, trash, files, alerts, notifications, bootstrap
│   │   │   ├── modules/         # iş modülleri (qr-menu, duyuru) — self-register
│   │   │   ├── prisma/          # PrismaService + Client Extension (RLS)
│   │   │   └── main.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/      # timestamp-prefixed (Prisma + raw SQL RLS)
│   │   └── test/                # Jest (unit + e2e/integration, RLS testleri)
│   │
│   └── web/                     # Next.js (frontend — bkz. FRONTEND.md)
│
├── packages/
│   ├── shared-types/            # ortak TS tipleri (DTO, API yanıt zarfı, rol/enum)
│   ├── capability/              # capability formatı + matches()/can() (tek kaynak)
│   └── module-contract/         # manifest tipi (backend+frontend ortak)
│
├── pnpm-workspace.yaml
├── turbo.json
└── docker-compose.yml           # local: postgres + redis (bkz. DEPLOY.md)
```

- **`packages/capability`**: `matches()` ve `can()` tek yerde (SCHEMA.md §2.5); hem API guard'ları hem web `useAbility` aynı mantığı kullanır → drift olmaz. **Harici yetki kütüphanesi (CASL vb.) kullanılmaz** — joker formatı (`qr.*`, `qr.garson_cagri.*`) için el-yazımı matcher bilinçli karardır (bkz. prd.md §Mimari & Stack).
- **`packages/module-contract`**: manifest tipi; bir modülün backend (`*.manifest.ts`) ve frontend (`manifest.ts`) parçaları aynı sözleşmeye uyar.
- Turborepo: `build`, `lint`, `test`, `dev` görevleri; paketler arası bağımlılık grafiği.

---

## 2. Çekirdek (core) Modülleri

| Core modül | Sorumluluk |
|---|---|
| `auth` | login, refresh (rotating), logout, davet/sıfırlama token, şifre, 2FA (TOTP) enrollment + doğrulama |
| `tenant`/`rls` | Prisma Client Extension (SET LOCAL app.tenant_id), tenant guard, super_admin bypass (loglu) |
| `ability` | Efektif yetki hesaplama (`packages/capability`), `@RequireCap()` guard, `/me/abilities` |
| `audit` | append-only audit_log yazımı (interceptor), eski/yeni değer diff |
| `mail` | BullMQ kuyruğa iş bırak → worker webhook'a `{to,subject,html}` POST; DB şablon render |
| `realtime` | Socket.io gateway, JWT handshake, tenant odası, Redis adapter (pub-sub), socket revocation |
| `trash` | yıkıcı silme → trash_item; BullMQ purge job (30 gün); geri yükleme |
| `files` | R2 yükleme; public/private; imzalı URL |
| `alerts` | system_alert üret + çok kanallı (panel/e-posta/Telegram) gönder |
| `notifications` | `notify()` kapısı; capability-tabanlı hedef çözümü + fan-out-on-write (`notification`/`notification_receipt`); `emitToUser` tetikleme; Web Push (VAPID + BullMQ); retention purge job |
| `bootstrap` | ilk platform_admin oluşturma CLI |
| `modules` | manifest toplama + self-register (upsert `module`) |

---

## 3. Tenant İzolasyonu — Prisma Client Extension (somut desen)

prd.md Rev 1.4 deseni. Her tenant-bağlı işlem **interactive transaction** içine sarılır; ilk komut `SET LOCAL app.tenant_id`.

```ts
// Konsept (çekirdek; her route'ta elle yazılmaz)
prisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        const tenantId = ctx.getTenantId();           // JWT'den (CLS/AsyncLocalStorage)
        return prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
          return query(args);                          // aynı tx içinde
        });
      },
    },
  },
});
```
- `set_config(..., true)` = `SET LOCAL` (transaction-scoped) → pool kirliliği yok.
- RLS politikası fail-closed (SCHEMA.md §0.2): tenant set edilmezse 0 satır.
- **super_admin (`platform_admin`) bypass:** ayrı bağlam; `app.tenant_id` set edilmez; **ayrı yetkili rol = `DATABASE_URL_ADMIN`**; her kullanım `audit_log.is_rls_bypass = true`. Bu **tek** bypass mekanizması, `user`/`audit_log` dahil tüm tablolarda platform-kapsamlı erişim için kullanılır (SCHEMA.md §1.2/§3.1 ile aynı dil — özel/ek RLS politikası yoktur).
- Tenant bağlamı **AsyncLocalStorage (CLS)** ile taşınır (request → service → prisma).

---

## 4. İlk platform_admin — Bootstrap (CLI)

Tavuk-yumurta çözümü. Şifre asla env'de durmaz.

```
pnpm --filter api create-admin --email=ben@kodbox.com.tr --ad="Mehmet Akif"
```
- `user` (rol=platform_admin, tenant_id=NULL, sifre_hash=NULL) oluşturur.
- Bir **kurulum (davet) token**'ı üretir; **kurulum linkini stdout'a** yazar.
- Sen linke gidip (`my.kodbox.com.tr/kurulum/<token>`) şifreni belirlersin.
- Idempotent: e-posta varsa "zaten var" der (yanlışlıkla ikinci admin yok).
- Aynı komut ileride ek platform_admin için de kullanılabilir.

---

## 5. API Sözleşmesi

### 5.1 Genel
- **Base:** `/api/v1`. JSON. Türkçe slug route gövdede değil URL'de değil — API path'leri İngilizce/kısa (`/firms` yerine domain diline sadık kalmak için `/firmalar` da olabilir; **karar: API path'leri Türkçe slug**, FRONTEND ile birebir okunaklı: `/api/v1/firmalar`).
- **Auth:** `Authorization: Bearer <accessToken>` (kısa ömürlü, ~15 dk). Refresh token **httpOnly cookie**.
- **Tenant:** JWT'den (`tenant_id`); istemci asla tenant bildirmez.
- **Yetki:** her endpoint `@RequireCap("<cap>")` ile korunur; efektif yetki sunucuda.

### 5.2 Standart yanıt zarfı
```jsonc
// başarı
{ "data": <T>, "meta": { ... } }      // meta: sayfalama vb. (opsiyonel)
// hata
{ "error": { "code": "FORBIDDEN", "message": "Bu işlem için yetkiniz yok", "details": {...} } }
```
**Hata kodları:** `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `VALIDATION` (422, alan bazlı `details`), `NOT_FOUND` (404), `CONFLICT` (409, örn. slug/eposta), `RATE_LIMITED` (429), `TWO_FA_REQUIRED` (403, yıkıcı işlem), `INTERNAL` (500).

**Modül-özel kod uzantısı (Randevu — public API):** Aynı HTTP status'un birden çok domain anlamı olduğunda modül kendi `error.code` alt-kümesini ilan edebilir (jenerik kodların özelleşmiş hali). Randevu public uçları (`prd-randevu.md` v1.9):
`API_KEY_GECERSIZ` (401), `ORIGIN_IZINSIZ`/`TURNSTILE_BASARISIZ` (403), `SLOT_DOLU` (409, EXCLUDE), `RATE_LIMIT` (429), ve **6 farklı 422**: `TELEFON_FORMAT`, `TELEFON_SPAM`, `SLOT_GECERSIZ`, `AYDINLATMA_ONAY_YOK`, `ACIK_RIZA_YOK`, `METIN_REFERANS_GECERSIZ` (+ genel `VALIDATION`).

### 5.3 Sayfalama / filtre / sıralama
- `?page=1&limit=20&sort=created_at:desc&q=arama&durum=aktif`.
- Yanıt `meta`: `{ "page", "limit", "total", "totalPages" }`.

### 5.4 Doğrulama
- DTO'lar **zod** (backend) ile; `VALIDATION` hatası alan bazlı `details` döner → frontend RHF `setError` eşler. (web tarafı da aynı zod şemasını `packages/shared-types`'tan paylaşabilir.)

### 5.5 Endpoint listesi (FRONTEND.md ile birebir)

> **Modül yüzey eşlemesi (kanonik tanım: `MODULE-STANDARD.md` §1.13):** Bir modülün farklı katmanlarda farklı string'i olur. QR örneği: `id=qr` · panel route `/qr-menu` · **API öneki `/qr`** · misafir yol öneki `/menu` · capability öneki `qr.*`. API path'leri ile panel route'larını karıştırma — API her zaman `/api/v1/<api-öneki>/...`.

> **NotificationService kapısı (sabit imza — `AlertsService.raise` deseni):**
> ```ts
> type BildirimHedef =
>   | { capability: string }
>   | { userIds: string[] }
>   | { rol: "tenant_admin" | "tenant_user" };
>
> interface NotifyParams {
>   tenantId: string;
>   tur: string;                 // 3-segment, örn. "qr.garson_cagri.yeni"
>   baslik: string;
>   govde?: string;
>   veri?: Record<string, unknown>;
>   onem: "info" | "uyari" | "kritik";
>   hedef: BildirimHedef;
>   kaynakModul: string;          // örn. "qr", "core"
>   kanallar?: Array<"inapp" | "push">;  // default ["inapp","push"]
> }
>
> NotificationService.notify(params: NotifyParams): Promise<void>
> ```
> - İç akış: `notification` INSERT → `hedef` çözümü (capability → `AbilityService` ile o an efektif yetkili tenant kullanıcıları; `tenant_admin` grant'tan muaf olduğu için firmanın entitlement'ı yeterlidir) → her hedef kullanıcı için `notification_receipt` INSERT → `RealtimeService.emitToUser(userId, "notification.yeni", …)` → (kanallarda `push` varsa) BullMQ `push` kuyruğuna iş.
> - **Realtime/push hatası bildirim üretimini bloklamaz** — `AlertsService.tryEmail`/`tryTelegram` desenindeki gibi yutulur + loglanır; `notification`/`notification_receipt` zaten yazılmış olur.
> - **Misafir-tetiklemeli çağrı (guest-triggered):** RLS bağlamı (CLS) olmayan public endpoint'lerden (örn. `qr-menu.service.ts` → `publicGarsonCagir`) çağrıldığında, `NotificationService` **`prisma.forTenant(tenantId)`** ile yazar — `tenantId` kapıya explicit parametre olarak gelir, `SET LOCAL app.tenant_id` yapıldığı için RLS WITH CHECK geçer ve **bypass gerekmez** (mevcut `publicGarsonCagir` deseniyle birebir). `prisma.admin` (RLS-bypass, `is_rls_bypass=true` audit'li) **yalnız gerçekten global/RLS'siz tablolar** için kullanılır (örn. `system_alert` — `AlertsService.raise`); `notification`/`notification_receipt` `tenant_id`+RLS taşıdığından bypass'a uygun değildir.

**Auth & hesap**
| Method | Path | Cap/Erişim | Açıklama |
|---|---|---|---|
| POST | `/auth/login` | herkes | Giriş; rate-limit + kilit |
| POST | `/auth/refresh` | cookie | Access yenile (rotating) |
| POST | `/auth/logout` | girişli | Refresh iptal + soket düşür |
| POST | `/auth/forgot` | herkes | Sıfırlama linki kuyruğa (enumeration yok) |
| POST | `/auth/reset` | token | Yeni şifre |
| POST | `/auth/setup` | davet token | Kurulum: ilk şifre |
| GET | `/me` | girişli | Profil + rol + tenant |
| GET | `/me/abilities` | girişli | Efektif capability listesi + `dondurulmusModuller` (salt-okunur modül id'leri — MODULE-STANDARD §1.4.1) |
| PATCH | `/me/profil` | girişli | Ad, profil resmi |
| POST | `/me/sifre` | girişli | Şifre değiştir |
| GET | `/me/oturumlar` | girişli | Aktif session'lar |
| DELETE | `/me/oturumlar/:id` | girişli | Uzak kapat |
| POST | `/me/2fa/enroll` · `/verify` · `/recovery` | girişli | 2FA kurulum (TOTP). `enroll` zaten aktif 2FA'yı ezmez (önce kaldırılmalı). `verify` yanıtı kurtarma kodlarını döndürür. `recovery` **ikinci faktör** ister (aşağıya bkz.) |
| POST | `/me/2fa/email-code` | girişli | TOTP alternatifi: hesabın e-postasına 6 haneli doğrulama kodu gönderir (10 dk, tek kullanım). Hassas işlemlerde **hesap şifresiyle birlikte** kullanılır |
| DELETE | `/me/2fa` | girişli | 2FA kaldır (ikinci faktör zorunlu) |

**İkinci faktör (ortak sözleşme):** Hassas işlemler (`DELETE /me/2fa`, `POST /me/2fa/recovery`, `DELETE /firmalar/:id`, modül tam silme) kimliği şu üç yoldan biriyle doğrular; gövdede en az biri: `{ totpKodu }` (güncel TOTP) **veya** `{ kurtarmaKodu }` (10 hex) **veya** `{ epostaKodu, sifre }` (e-posta kodu + hesap şifresi birlikte). Tümü Redis rate-limit + tek-kullanıma tabidir.

**Bildirim (core, girişli — ek capability gerekmez)**
| Method | Path | Cap/Erişim | Açıklama |
|---|---|---|---|
| GET | `/bildirimler` | girişli | Kendi bildirimleri (sayfalama — §5.3 standart; yalnız kimlik doğrulama + RLS + `user_id` filtresi, ek capability yok) |
| GET | `/bildirimler/okunmamis-sayisi` | girişli | Okunmamış sayaç (Bell rozeti için) |
| PATCH | `/bildirimler/:id/okundu` | girişli | Tek bildirimi okundu işaretle (yalnız kendi `notification_receipt`'i) |
| POST | `/bildirimler/tumunu-okundu` | girişli | Tüm bildirimlerini okundu işaretle |
| POST | `/push/abone` | girişli | Push abonelik kaydet — body: `{ endpoint, keys: { p256dh, auth } }` |
| POST | `/push/abonelik-iptal` | girişli | Push abonelikten çık — body: `{ endpoint }` |

**Platform (platform_admin)**
| Method | Path | Açıklama |
|---|---|---|
| GET/POST | `/firmalar` | Liste / oluştur (slug+logo+limit) |
| GET | `/firmalar/slug-kontrol?slug=` | Uygunluk (benzersiz + yasaklı + DNS) |
| GET/PATCH/DELETE | `/firmalar/:id` | Detay / güncelle / **sil (2FA+ad)** |
| GET/PUT | `/firmalar/:id/entitlements` | Entitlement (modül + iç-özellik) |
| POST | `/firmalar/:id/moduller/:mid/kaldir` | 3 mod (purge/dondur/gizle); purge → 2FA |
| GET/PUT | `/firmalar/:id/moduller/:mid/ayarlar` | Firma-bazlı modül ayar/limit (MODULE-STANDARD §1.15 "Modül Ayar Şeması"); şema manifest `ayarSemasi`'ndan, değer `tenant_module.ayarlar`'dan |
| GET | `/firmalar/:id/moduller/:mid/gunluk` | Firma-modül işlem günlüğü — `audit_log`'tan JENERİK, sayfalı (MODULE-STANDARD §1.16) |
| GET | `/firmalar/:id/moduller/:mid/rapor?aralik=` | Zaman-bazlı işlem raporu (gunluk/aylik/yillik) — `audit_log`'tan JENERİK, sıfır-dolgulu seri + kırılım (MODULE-STANDARD §1.16) |
| GET | `/firmalar/:id/moduller/:mid/kpi` | Firma-ölçekli domain KPI — opsiyonel `ModulRaporProvider` (MODULE-STANDARD §1.16) |
| GET | `/firmalar/:id/moduller/:mid/api` | Modülün dış API'leri — ilan (manifest `firmaModulApiler`) + canlı durum birleşimi; boşsa `{apiler:[]}` (MODULE-STANDARD §1.19) |
| POST | `/firmalar/:id/moduller/:mid/api/:apiId/uret` | API anahtarı üret — ham anahtar **bir kez** döner (§1.19) |
| POST | `/firmalar/:id/moduller/:mid/api/:apiId/yenile` | API anahtarı yenile — eskiyi geçersiz kılar, ham anahtar bir kez döner |
| DELETE | `/firmalar/:id/moduller/:mid/api/:apiId` | API anahtarını iptal et (anında geçersiz) |
| PUT | `/firmalar/:id/moduller/:mid/api/:apiId/originler` | İzinli origin listesini değiştir — yalnız `originDestekli:true` ilan eden API'lerde |
| GET/POST | `/firmalar/:id/kullanicilar` | Firma kullanıcıları / firma_admin oluştur (davet linki döner) |
| DELETE | `/firmalar/:id/kullanicilar/:userId` | Firma kullanıcısı soft-delete (oturum iptali + audit; platform_admin) |
| POST | `/firmalar/:id/kullanicilar/:userId/davet-yenile` | Kurulum linki yenile (yalnız kurulumu tamamlamamış kullanıcı; eski token iptal + yeni 72s link) |
| GET | `/moduller` | Kayıtlı modüller (manifest) |
| GET | `/moduller/:id` | Tek modül detayı (tam manifest + DB kaydı); yoksa 404 |
| GET | `/moduller/:id/ozet` | Modülün platform (sistem geneli) özeti — istatistik + son hareket (MODULE-STANDARD "Modül Özeti") |
| GET | `/audit-log` | Tüm sistem (filtre); append-only |
| GET | `/cop-kutusu` · POST `/cop-kutusu/:id/geri-yukle` | 30 gün + geri yükle |
| GET/PUT | `/ayarlar/baglantilar` | Telegram/uyarı e-postası + test |
| GET/PUT | `/ayarlar/e-posta-sablonlari[/:id]` | DB şablonları |

**Tenant (tenant_admin/user)**
| Method | Path | Cap |
|---|---|---|
| GET/POST | `/kullanicilar` | tenant_admin; çalışan + davet linki |
| GET/PATCH/DELETE | `/kullanicilar/:id` | tenant_admin |
| GET/PUT | `/kullanicilar/:id/grants` | tenant_admin; **yalnız entitlement dahilinde** |
| GET/PATCH | `/firma/profil` | tenant_admin; logo/ad |
| GET | `/firma/moduller/:modulId/nabiz` | girişli (rol değil **capability** kapısı: `AbilityService.hasModul` → modülde hiç yetkisi yoksa 403). Modül ana sayfasının (hub) nabzı — MODULE-STANDARD §1.18. **RLS'li okuma** (`prisma.admin` yasak) → audit'e yazılmaz. Sağlayıcısı olmayan modül boş nabız döner (hata değil). |

**Modül: QR (örnek — capability'li)**
| Method | Path | Cap |
|---|---|---|
| GET/POST/PATCH/DELETE | `/qr/kategoriler[/:id]` | `qr.kategori.yonet` |
| GET/POST/PATCH/DELETE | `/qr/urunler[/:id]` | `qr.urun.*` |
| GET/POST/DELETE | `/qr/masalar[/:id]` | `qr.masa.yonet` |
| GET | `/qr/garson-cagri` · PATCH `/:id/ilgilenildi` | `qr.garson_cagri.yonet` |
| GET/PATCH | `/qr/ayarlar` | `qr.ayarlar.yonet`; misafir açılış animasyonu + garson çağrı sesi **1. katman (firma ana anahtarı)**: `garsonSesliAnonsIzin`, `garsonBildirimSesiIzin`, `garsonBildirimSesiTuru` |
| GET/PATCH | `/qr/garson-cagri/ses-ayarlari` | `qr.garson_cagri.yonet` (bilerek `qr.ayarlar.yonet` DEĞİL — garson panelini kullanan kişi firma ayarlarını yönetme yetkisine sahip olmayabilir). **2. katman (hesap bazlı tercih)** — bkz. SCHEMA.md §4.6 Model B. PATCH gövdesi kısmi (`{ sesliAnons?, bildirimSesi?, bildirimSesiTuru? }`, hepsi nullable — `null` = firma varsayılanına dön); yanıt her iki uçta da `{ firma, kullanici, etkin }` şekli (etkin = Model B gate sonucu, backend'de hesaplanır) |

**Modül: Duyuru**
| Method | Path | Cap |
|---|---|---|
| GET/POST/PATCH/DELETE | `/duyurular[/:id]` | `duyuru.duyuru.*` |

**Modül: Randevu** (kanonik: `prd-randevu.md` v1.9 · API öneki `/randevu`)
| Method | Path | Cap |
|---|---|---|
| GET | `/randevu/ozet` | `randevu.takvim.goruntule` |
| GET | `/randevu/liste?sayfa=&adet=&durum=&kaynak=&siralama=` | `randevu.takvim.goruntule` |
| GET | `/randevu/takvim?ay=` · `/randevu/gun?tarih=` | `randevu.takvim.goruntule` |
| POST | `/randevu` | `randevu.randevu.olustur` |
| GET | `/randevu/:id` | `randevu.takvim.goruntule` |
| PATCH | `/randevu/:id` | `randevu.randevu.duzenle` (tarih/saat dahil tam düzenleme; public'te YOK) |
| POST | `/randevu/:id/iptal` | `randevu.randevu.iptal` |
| GET | `/randevu/talepler?sayfa=&adet=&durum=` | `randevu.takvim.goruntule` (v1.7: manuel mod bekleyen talepler) |
| POST | `/randevu/:id/onayla` · `/randevu/:id/reddet` | onayla → `randevu.randevu.duzenle`; reddet → `randevu.randevu.iptal` (v1.7) |
| POST | `/randevu/:id/tamamla` | `randevu.randevu.duzenle` (v1.8: tamamlama notu şifreli + ops. takip randevusu) |
| POST | `/randevu/:id/gelmedi` | `randevu.randevu.duzenle` (v1.8: no-show + ops. not) |
| GET | `/randevu/rapor/ozet?baslangic=&bitis=` · `/randevu/rapor/detay?...&gruplama=` | `randevu.rapor.goruntule` (**v1.9: takvimden ayrı yetki**) |
| GET | `/randevu/sebepler` · POST/PATCH/DELETE `/randevu/sebepler[/:id]` | goruntule / `randevu.ayarlar.yonet` |
| GET/POST | `/randevu/ayarlar/sebep-ceviriler?sebepId=` | `randevu.ayarlar.yonet` (v1.7: sebep dil çevirileri) |
| GET/POST/PATCH/DELETE | `/randevu/ayarlar/calisanlar[/:id]` | `randevu.ayarlar.yonet` (v1.7) |
| GET/POST/PATCH/DELETE | `/randevu/ayarlar/etiketler[/:id]` | `randevu.ayarlar.yonet` (v1.8) |
| GET/POST/DELETE | `/randevu/ayarlar/diller[/:id]` | `randevu.ayarlar.yonet` (v1.7; en az 1 dil zorunlu) |
| GET/PATCH | `/randevu/ayarlar` · GET/PUT `/randevu/ayarlar/calisma-saatleri` | `randevu.ayarlar.yonet` |
| GET/POST/DELETE | `/randevu/ayarlar/tatiller[/:id]` | `randevu.ayarlar.yonet` |
| GET/POST | `/randevu/ayarlar/kvkk[/:id]?dil=` | `randevu.ayarlar.yonet` (insert-only sürüm; POST yeni değişmez sürüm; v1.7 dil başına) |

> **API key + origin uçları tenant panelinde YOKTUR** — yalnız platform katmanında.
> **v1.9:** `randevu.rapor.goruntule` yeni bir capability'dir (rapor + çalışan performansı;
> takvimi gören her `tenant_user`'a açık değil). `/randevu/ayarlar/*` ayarları
> (`spam_penceresi_gun`, `randevu_onceden_alma_dk` dahil) tenant `randevu_ayar` kolonlarındadır.

**Modül: Randevu — Platform (super_admin)**
| Method | Path | Açıklama |
|---|---|---|
| GET/POST/DELETE/PUT | `/firmalar/:id/moduller/randevu/api/public[/uret\|/yenile\|/originler]` | API key durum/üret/yenile/iptal (ham key bir kez); origin listesi — **jenerik** §5.5'teki `/firmalar/:id/moduller/:mid/api/*` uçları (MODULE-STANDARD §1.19), `RandevuApiProvider` aracılığıyla. **v1.9 konsolidasyonu:** eski bespoke `/admin/randevu/api-key/*` uçları buraya taşındı ve kaldırıldı — tek kanonik yüzey. |
| GET/POST | `/admin/randevu/kvkk-varsayilan` | Platform varsayılan KVKK metni (`tenant_id NULL`, `prisma.admin` audit'li) |

**Public / misafir (auth yok, host'tan tenant)**
| Method | Path | Açıklama |
|---|---|---|
| GET | `/public/menu/:masaKodu` | Yayınlanmış menü (salt-okunur, rate-limit) |
| POST | `/public/garson-cagri/:masaKodu` | Yalnız entitlement açıksa; cooldown; realtime |

**Public — Randevu** (API key + Turnstile + Origin; CORS `*` — bkz. SECURITY.md §5)
Tüm GET uçları ops. `?dil=` alır (v1.7); verilmezse firmanın `varsayilan_dil`'i.
| Method | Path | Açıklama |
|---|---|---|
| GET | `/public/randevu/musait-gunler` · `/musait-saatler?tarih=` · `/sebepler` · `/kvkk-metin` | Rate-limitli (scraping'e karşı GET'ler de). Müsaitlik **beklemede+aktif** slotları "dolu" sayar (v1.9) |
| GET | `/public/randevu/calisanlar` · `/public/randevu/diller` | v1.7: Aktif çalışan (`coklu_calisan_acik` ise) + firma dil listesi |
| POST | `/public/randevu` | Randevu oluştur (v1.7: `calisanId`+`not`+`dil` alanları). Auth zinciri: **Idempotency-Key (varsa mevcut kaydı döner, altındakiler atlanır)** → API key → Origin (yumuşak) → Turnstile → IP rate-limit → telefon blind-index (beklemede+aktif) → slot geçerlilik. `onay_modu`'na göre yanıt: aktif / "talebiniz alındı" |

> **v1.9 (sıra):** `Idempotency-Key` eşleşirse tek-kullanımlık `turnstileToken` yeniden
> doğrulanmaz → retry 403'ü önlenir. Telefon spam penceresi `randevu_ayar.spam_penceresi_gun`;
> **beklemede** kayıtlar da sayılır (manuel modda bot bypass'ı kapalı).
> **v1.6:** `POST /public/randevu/iptal` (müşteri self-servis iptal) **ertelendi** — public iptal yok; iptal yalnız panelden. `randevu` PII envelope encryption (SECURITY.md §13); API key auth (`ApiKeyGuard` + `randevu_api_key`), Turnstile ve çalışan rate-limit guard **bu modülde ilk kez** kurulur (kod tabanında emsali yok).

**n8n / Otomasyon — Randevu** (API key `nk_…` + yetkili-telefon; Turnstile/Origin YOK — prd-randevu-n8n.md)
Güvenilir sunucu-sunucu (WhatsApp/n8n) yüzeyi; **PII döndürebilir**. Guard: `N8nKeyGuard` → `N8nRateLimitGuard` (anahtar-başına). Hassas uçlarda **K1**: `talepEdenTelefon` firmanın `randevu_yetkili_telefon` listesinde olmalı (yoksa 403 `YETKISIZ_TELEFON`) + her erişim **KVKK loglanır** (`randevu.n8n.<op>`, §7.2).
| Method | Path | Açıklama |
|---|---|---|
| POST | `/n8n/randevu/yetki-kontrol` | **Birincil** (K1 muaf): numara yetkili mi? `{ yetkili, ad }`. PII yok |
| POST | `/n8n/randevu` | Randevu oluştur (K1). `kaynak='n8n'`, `created_by=NULL`, KVKK; teyit kodu döner |
| POST | `/n8n/randevu/iptal` | İptal (K1): `id` VEYA `telefon+tarih` (>1 aday → 422 `BELIRSIZ`). `iptal_eden=NULL` |
| GET | `/n8n/randevu/ara?tip=` | Ara (K1): `tarih` / `telefon` / `isim` (isim → tarih penceresi zorunlu). PII çözülü döner |
| POST/DELETE | `/n8n/randevu/gun-blokla` | Gün blokla + o günün verisini döndür; `iptalEt=true` iptal eder (K1). DELETE → bloğu kaldır |
| GET | `/n8n/randevu/rapor` | KPI özeti (K1 muaf; ops. `?detay=true`) |
| GET | `/n8n/randevu/musait-gunler`·`/musait-saatler`·`/sebepler`·`/calisanlar`·`/diller`·`/kvkk-metin` | §5.8 yardımcı okumalar (K1 muaf; public servisi reuse) |

> **Hata taksonomisi (n8n):** `401 N8N_KEY_GECERSIZ` · `403 IP_IZINSIZ`/`YETKISIZ_TELEFON` · `404 RANDEVU_BULUNAMADI`/`BLOK_YOK` · `409 SLOT_DOLU` · `422 TELEFON_FORMAT`/`SLOT_GECERSIZ`/`BELIRSIZ`/`ISIM_ARAMA_PENCERE_ZORUNLU`/`DURUM_UYGUNSUZ`/KVKK/`VALIDATION` · `429 RATE_LIMIT`. Ortak kodlar public/panel ile paylaşılır. OpenAPI: `/public/*` **ve** `/n8n/*` `public.json`'da belgelenir (main.ts).

### 5.6 Realtime (Socket.io)
- Handshake: `auth: { token }` (access JWT). Doğrulanınca `tenant_id` odasına katılır.
- **Olaylar (örnek):** `qr.garson_cagri.yeni`, `qr.garson_cagri.guncellendi`, `qr.urun.degisti`, `duyuru.yeni`. (Modül manifestinde ilan.)
- Oturum iptali → Redis pub-sub `session.revoked` → ilgili soket(ler) zorla `disconnect`.
- **Olaylar (ek — Bildirim Çekirdek Servisi):** `notification.yeni` (yeni bildirim — hedef kullanıcının `user:{userId}` odasına), `notification.okundu` (çok-cihaz senkronizasyonu — okundu işaretlenince aynı kullanıcının diğer açık oturumlarına).
- **Oda genişlemesi:** Handshake doğrulanan her soket, `tenant:{tenantId}` odasına ek olarak **`user:{userId}`** odasına da katılır (`userId` token'dan; istemciye güvenilmez).

### 5.7 Yıkıcı işlem akışı (API)
- Mod 1 tam silme / firma silme: istek gövdesinde `{ onayAdi, totpKodu }`. Sunucu: ad eşleşmesi + TOTP doğrulaması; eksikse `TWO_FA_REQUIRED`/`VALIDATION`. Başarıda → trash_item + audit.

---

## 6. Faz 0 Doğrulama Bağı
BACKEND'in ilk kanıtı Faz 0 PoC'sidir (prd.md): Prisma Client Extension (§3) + fail-closed RLS (SCHEMA.md §0.2) **üç testle** kanıtlanır — bkz. `TESTING.md`. Bu üç test geçmeden Faz 1'e geçilmez.
