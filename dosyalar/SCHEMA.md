# Kodbox — Veri Modeli (SCHEMA.md)

> Sürüm: 1.5 · Tarih: 2026-07-20 · Durum: Onay için taslak
>
> Revizyon 1.5: **Modül Dış API'leri konvansiyonu** (§6.6 not) — MODULE-STANDARD §1.19:
> süper admin API-key yönetim UI'ı jenerikleşti ama veri modülde kalır; yeni bir platform-geneli
> `module_api_key` tablosu **açılmadı**. Şema değişikliği yok, yalnız desen belgelendi.
>
> Revizyon 1.4: **Randevu v1.7→v1.9 senkronu** — §6 **7→12 tablo**: `randevu_calisan` (§6.8),
> `randevu_dil` (§6.9), `randevu_sebep_ceviri` (§6.10), `randevu_etiket` (§6.11),
> `randevu_etiket_iliskisi` (§6.12, join tablosu da `tenant_id`+RLS taşır). Enum **3→4**
> (`randevu_durum` 5 değere çıktı: beklemede/aktif/tamamlandi/gelmedi/iptal; `randevu_onay_modu`
> eklendi — §0.3). `randevu` yeni kolonlar (calisan_id/not_sifreli/tamamlama_*/takip_randevu_id),
> `durum` default `beklemede`, EXCLUDE `beklemede`'yi kapsar. `randevu_ayar` yeni kolonlar
> (coklu_calisan/onay_modu/dil + `spam_penceresi_gun`/`randevu_onceden_alma_dk` — jsonb'den
> taşındı). `hassasAlanlar` **4→6 alan** (`not_sifreli`, `tamamlama_notu_sifreli`). `randevu_kvkk_metin`
> `dil_kodu` (dil başına sürüm).
>
> Revizyon 1.3: **Randevu Modülü** (prd-randevu.md v1.6) — 7 yeni tablo (§6: `randevu_ayar`, `randevu_calisma_saati`, `randevu_tatil`, `randevu_sebep`, `randevu`, `randevu_api_key`, `randevu_kvkk_metin`), 3 enum (§0.3: `randevu_durum`/`randevu_kaynak`/`randevu_kvkk_tur`). İlk PII şifreli iş tablosu (`randevu`, CryptoService), ilk `EXCLUDE`/`btree_gist` constraint, ilk insert-only içerik sürümleme (`randevu_kvkk_metin`). Eski §6/§7 → §7/§8'e kaydı (İlişki Özeti / Migration).
>
> Revizyon 1.1 (doküman denetimi düzeltmeleri): `user` ve `audit_log` RLS açıklamaları netleştirildi — **standart fail-closed politika** + platform erişimi **bypass rolüyle** (ayrı/özel politika yok); `audit_log` örnek RLS SQL'i eklendi. **Rezerve sözcük konvansiyonu** (`user`, `grant` → Prisma `@@map` + raw SQL çift tırnak) eklendi (§0.0). `audit_log.action` capability ile aynı **3-segment** biçime hizalandı.
>
> Bu belge somut veri modelini tanımlar: tablolar, kolonlar, tipler, ilişkiler, indeksler ve **RLS politikaları**. PostgreSQL + Prisma hedeflenir; kod aşamasında `prisma/schema.prisma` + raw SQL (RLS) migration'larına birebir dökülür. Prensipler için bkz. `prd.md` (Çok-Kiracılılık, İki Katmanlı Yetki, Loglama, Güvenlik & Yıkıcı İşlemler, Kimlik & Oturum).

---

## 0. Sözleşmeler (Conventions)

### 0.0 Rezerve sözcükler (`user`, `grant`)
`user` ve `grant` PostgreSQL'de rezerve sözcüktür. Konvansiyon:
- **Prisma:** PascalCase model + `@@map`: `model User { … @@map("user") }`, `model Grant { … @@map("grant") }`.
- **Raw SQL / RLS migration:** her zaman **çift tırnak** — `"user"`, `"grant"` (tırnaksız DDL parse hatası verir).

### 0.1 Standart kolonlar
- **PK:** `id` `uuid` (default `gen_random_uuid()`).
- **Tenant bağı:** Firmaya ait **her** tabloda `tenant_id uuid NOT NULL` (FK → `tenant.id`). RLS bu kolona dayanır.
- **Zaman damgaları:** `created_at timestamptz NOT NULL default now()`, `updated_at timestamptz NOT NULL default now()` (uygulama günceller).
- **Denormalize aktör (prd.md):** `created_by uuid`, `updated_by uuid` (FK → `user.id`, `ON DELETE SET NULL` değil — kullanıcı **soft-delete** olduğu için bağ kopmaz). Hızlı listeleme için; "tam tarihçe" `audit_log`'tadır.
- **Soft delete:** Silinebilir kayıtlarda `deleted_at timestamptz NULL`. `NULL` = aktif. Hard delete yalnız 30 gün çöp kutusu temizleme job'ı ile (audit hariç).
- **Şifreli PII kolonları (SECURITY.md §13):** Manifest `hassasAlanlar` ilan eden modüllerde PII, `<alan>_sifreli text` (envelope encryption, `v1:iv:tag:ct` formatı) olarak durur. Eşitlik araması gereken alan ayrıca `<alan>_hmac text` (firma-DEK'inden türetilmiş blind index) taşır. İsim konvansiyonu (`_sifreli`/`_hmac`) ve fiziksel varlık **boot'ta** doğrulanır (`ModulesRegistryService.validateManifests`). Şifreli alanlı tabloda satır `id`'si **uygulamada üretilir** (`CryptoService.yeniSatirId()`) çünkü AAD ona bağlıdır — `gen_random_uuid()` default'u yerinde kalır, yalnız id verilmediğinde devreye girer (§0.1 sapması değil).

### 0.1.1 Benzersizlik (UNIQUE) ↔ soft delete etkileşimi
Düz `UNIQUE`, soft-delete edilmiş satırı da kapsar; bu istenmeyebilir. İki ayrı politika:
- **Yeniden kullanılabilir alanlar → partial unique:** `CREATE UNIQUE INDEX ... WHERE deleted_at IS NULL`. Örn. `user.eposta` — kullanıcı silinince e-posta tekrar atanabilir olmalı.
- **Bilinçli rezerve alanlar → tam unique:** `tenant.slug` **soft-delete'te bile serbest bırakılmaz** (tam UNIQUE). Sebep: slug = misafir subdomain'i + basılı QR adresi; silinen bir firmanın slug'ı yeni firmaya verilirse **eski QR kodları yanlış firmaya gider** (kafa karışıklığı/güvenlik). Slug ancak çöp kutusundan **hard purge** sonrası (satır fiziksel silinince) serbest kalır.

### 0.2 RLS — fail-closed (prd.md Rev 1.4 ile birebir)
Her **tenant-bağlı** tablo için politika:

```sql
ALTER TABLE <tablo> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <tablo> FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON <tablo>
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

- `current_setting(..., true)` → değişken yoksa hata değil **NULL** döner; `tenant_id = NULL` hiçbir satırla eşleşmez → **0 satır** (fail-closed). USING (okuma) **ve** WITH CHECK (yazma) ikisinde de.
- `app.tenant_id`, Prisma Client Extension'ın açtığı interactive transaction'ın ilk komutu `SET LOCAL app.tenant_id = '<id>'` ile set edilir (pool kirliliği yok).
- **super_admin bypass:** Ayrı, denetimli DB rolü/bağlamı; her bypass `audit_log`'a `is_rls_bypass = true` ile yazılır.
- **Public/misafir okuma:** Ayrı, **salt-okunur** politika; yalnız "misafire açık/yayınlanmış" işaretli satırlar (örn. `qr_urun.durum in ('gorunur','tukendi')` — tükendi ürünler misafire silik gösterilir; yalnız `gizli` ve silinmiş saklanır — + firma host'tan çözülen `tenant_id`). PII yazmaz, rate-limitli.

### 0.3 Enum'lar
```
user_rol:        platform_admin | tenant_admin | tenant_user
tenant_durum:    aktif | donduruldu
tenant_module_durum: aktif | donduruldu | gizli | silindi      -- modül kaldırma 3 mod (+aktif)
token_tip:       kurulum | sifirlama
urun_durum:      gorunur | tukendi | gizli
duyuru_durum:    aktif | taslak
cagri_durum:     yeni | ilgilenildi
email_durum:     kuyrukta | gonderildi | basarisiz | dead_letter
alert_severity:  info | uyari | kritik
trash_tur:       firma | modul_veri
notification_onem: info | uyari | kritik
randevu_durum:     beklemede | aktif | tamamlandi | gelmedi | iptal
randevu_kaynak:    panel | api | n8n
randevu_kvkk_tur:  aydinlatma | acik_riza
randevu_onay_modu: otomatik | manuel
```

### 0.4 İndeks kuralı
- Her `tenant_id` kolonuna indeks. Her FK'ye indeks. Sık filtrelenen kolonlara (durum, deleted_at, created_at) gerektiğinde kısmi/bileşik indeks. Benzersizlik kısıtları aşağıda tablo bazında.

---

## 1. Çekirdek — Kimlik & Firma

### 1.1 `tenant` (firma)
RLS: **özel** (platform yönetim bağlamı; tenant kullanıcısı yalnız kendi firmasını JWT ile görür).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| ad | text NOT NULL | Firma görünen adı |
| slug | citext UNIQUE NOT NULL | **Immutable**; misafir subdomain'i + QR. DNS-güvenli (`^[a-z0-9-]+$`), yasaklı listede değil. **Tam unique** (soft-delete'te bile rezerve — bkz. §0.1.1) |
| logo_url | text | R2 |
| kullanici_limiti | int NOT NULL default 5 | Yalnız aktif kullanıcı sayılır |
| durum | tenant_durum NOT NULL default 'aktif' | Dondurma = yazma kilidi |
| created_at / updated_at | timestamptz | |
| created_by / updated_by | uuid | |
| deleted_at | timestamptz NULL | Soft; çöp kutusu |

İndeks: `slug` (unique), `durum`.

### 1.1.1 `tenant_dek` (firma veri şifreleme anahtarı — SECURITY.md §13)

Envelope encryption'ın "zarf" katmanı: her firmanın DEK'i (32 byte rastgele) KEK ile sarılı
saklanır. KEK env'de durur, **DB'de asla bulunmaz** → DB'ye erişen yalnız `dek_sifreli`'yi görür.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid **NULL** UNIQUE → tenant | Firma başına tek DEK. `NULL` = **platform kapsamı** (TOTP gibi firmaya ait olmayan sırlar) — partial unique index ile en fazla tek satır |
| dek_sifreli | text NOT NULL | `AES-256-GCM(KEK, DEK)` — `v1:iv:tag:ct` (hex) |
| kek_versiyon | int NOT NULL | Bu DEK'i saran KEK sürümü; rotasyonda yalnız bu satır yeniden sarılır |
| created_at / updated_at | timestamptz | |

- **`deleted_at` YOK** — bilinçli. DEK silme = crypto-shredding (hard delete); soft-delete edilmiş bir DEK "sildim" denen veriyi çözülebilir bırakırdı.
- **FK `ON DELETE CASCADE`** (kod tabanındaki RESTRICT konvansiyonundan bilinçli sapma): anahtar, koruduğu firmadan uzun yaşamamalı. `TrashProcessor.purgeFirma` DEK'i ayrıca açıkça siler; CASCADE emniyet kemeridir.
- RLS: **standart fail-closed (§0.2)** uygulanır; gerçek erişim yolu `prisma.admin` bypass'ıyla `CryptoService`'tir (kuşak+kemer). `tenant_id NULL` satırı hiçbir tenant bağlamında görünmez (`NULL = <uuid>` → NULL).

### 1.2 `user` (kullanıcı)
RLS: **standart fail-closed politika (§0.2) uygulanır** — başka tenant tablolarından farklı bir politika **yoktur**. Tenant kullanıcıları yalnız kendi firmalarını görür (`tenant_id = current_setting('app.tenant_id', true)::uuid`). `platform_admin` satırları `tenant_id = NULL`'dır ve **standart politikayla erişilemez**; bunlara erişim/oluşturma (bootstrap dahil) ve cross-tenant kullanıcı yönetimi — diğer tüm platform işlemleri gibi — **denetimli bypass rolü** (`DATABASE_URL_ADMIN`; her kullanım `audit_log.is_rls_bypass = true`) üzerinden yapılır. Böylece tek RLS deseni + tek bypass mekanizması korunur.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NULL → tenant | `NULL` = platform_admin |
| eposta | citext NOT NULL | Giriş kimliği; **partial unique** `WHERE deleted_at IS NULL` (silinince tekrar atanabilir) |
| ad | text NOT NULL | |
| rol | user_rol NOT NULL | |
| sifre_hash | text NULL | Davet kurulana kadar NULL |
| profil_resim_url | text | R2 |
| totp_secret | text NULL | Şifrelenmiş (2FA enrollment sonrası) |
| iki_fa_aktif | bool NOT NULL default false | |
| son_giris_at | timestamptz NULL | |
| created_at / updated_at | timestamptz | |
| created_by / updated_by | uuid | |
| deleted_at | timestamptz NULL | **Soft delete** (işlem bağları kopmaz) |

İndeks: `eposta` **partial unique** `WHERE deleted_at IS NULL`, `tenant_id`, `(tenant_id, deleted_at)` (aktif limit sayımı), `rol`.
Kural: **kullanıcı limiti** = `count(*) where tenant_id=? and deleted_at is null`.

### 1.3 `recovery_code` (2FA kurtarma kodları)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| user_id | uuid NOT NULL → user | |
| code_hash | text NOT NULL | Tek kullanım |
| used_at | timestamptz NULL | |
| created_at | timestamptz | |

İndeks: `user_id`.

### 1.4 `auth_token` (davet/kurulum + şifre sıfırlama)
Tek tablo, `tip` ile ayrışır. Tek kullanım + süreli (prd.md: kurulum ~72s, sıfırlama ~1s).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| user_id | uuid NOT NULL → user | |
| tip | token_tip NOT NULL | kurulum / sifirlama |
| token_hash | text NOT NULL | Ham token DB'de tutulmaz |
| expires_at | timestamptz NOT NULL | |
| used_at | timestamptz NULL | Tek kullanım |
| created_at | timestamptz | |

İndeks: `token_hash` (unique), `user_id`, `expires_at`.

### 1.5 `session` (refresh token / cihaz — prd.md Seçenek A)
Refresh token DB'de; uzaktan iptal edilebilir. Access token kısa ömürlü, DB'de tutulmaz.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| user_id | uuid NOT NULL → user | |
| refresh_token_hash | text NOT NULL | Dönen (rotating) |
| user_agent | text | Cihaz/tarayıcı |
| ip | inet | |
| son_aktivite_at | timestamptz | |
| expires_at | timestamptz NOT NULL | |
| revoked_at | timestamptz NULL | Uzak kapatma → soket pub-sub düşürür |
| created_at | timestamptz | |

İndeks: `refresh_token_hash` (unique), `user_id`, `(user_id, revoked_at)`.

---

## 2. Yetkilendirme (İki Katman)

> Efektif yetki = **Entitlement ∩ Grant**, **DB'de tutulmaz**, her istekte sunucuda hesaplanır. Aşağıdaki iki tablo girdileri tutar.

### 2.1 `module` (modül registry — manifest yansıması)
Modüller kodda manifest ile tanımlı; bu tablo süper admin görünürlüğü + entitlement FK bütünlüğü için kayıt tutar (self-register sırasında upsert).

| Kolon | Tip | Not |
|---|---|---|
| id | text PK | Manifest id (örn. `qr`, `duyuru`) |
| ad | text NOT NULL | |
| aktif | bool default true | Kodda kayıtlı mı |
| created_at / updated_at | timestamptz | |

### 2.2 `tenant_module` (firma-modül durumu — kaldırma 3 mod)
Bir firmanın bir modüle dair durumu (prd.md Mod 1/2/3).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| module_id | text NOT NULL → module | |
| durum | tenant_module_durum NOT NULL default 'aktif' | aktif/donduruldu/gizli/silindi |
| removed_at | timestamptz NULL | Kaldırma anı |
| ayarlar | jsonb NULL | Firma-bazlı modül ayar/limit değerleri (MODULE-STANDARD §1.15 "Modül Ayar Şeması"); şema modülün manifestinde (`ayarSemasi`), enforcement modülün kendi servisinde |
| created_at / updated_at | timestamptz | |

Benzersiz: `(tenant_id, module_id)`. İndeks: `tenant_id`. RLS: tenant-bağlı (ek politika gerekmez — mevcut fail-closed politika `ayarlar` kolonunu da kapsar).

### 2.3 `entitlement` (firma hakkı — super_admin verir)
Modül seviyesi + iç-özellik seviyesi tek modelde; `capability_key` ya joker (`qr.*`) ya da spesifik (`qr.garson_cagri.*`).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| capability_key | text NOT NULL | `<modül>.<kaynak>.<aksiyon>` veya joker |
| created_at | timestamptz | |
| created_by | uuid | |

Benzersiz: `(tenant_id, capability_key)`. İndeks: `tenant_id`. RLS: tenant-bağlı.

### 2.4 `grant` (kullanıcı izni — firma_admin verir)
Yalnız firmanın entitlement'ı dahilinde anlamlı (kesişim sunucuda). Entitlement kalkınca grant **silinmez**, inert olur.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | RLS için |
| user_id | uuid NOT NULL → user | |
| capability_key | text NOT NULL | |
| created_at | timestamptz | |
| created_by | uuid | |

Benzersiz: `(user_id, capability_key)`. İndeks: `tenant_id`, `user_id`. RLS: tenant-bağlı.

### 2.5 Capability formatı & joker eşleşme algoritması (yetki motorunun kalbi)
Capability = **3 segment**: `<modül>.<kaynak>.<aksiyon>` (örn. `qr.urun.olustur`). Hem `entitlement.capability_key` hem `grant.capability_key` ya **tam** ya **joker** (`*`) tutabilir.

**Joker kuralları:**
- `qr.*` → tüm `qr.` ile başlayan capability'ler (modül seviyesi entitlement).
- `qr.garson_cagri.*` → o iç-özelliğin tüm aksiyonları.
- `*` (tek başına) yalnız platform bağlamı; tenant entitlement/grant'ta kullanılmaz.

**Eşleşme (`matches(pattern, capability)`):** segment segment karşılaştır; `*` segmenti o segmentte her şeyi karşılar; ayrıca pattern son segmenti `*` ise kalan tüm segmentleri karşılar (sonek joker).
```
matches("qr.*", "qr.urun.olustur")            = true
matches("qr.garson_cagri.*", "qr.urun.sil")   = false
matches("qr.urun.olustur", "qr.urun.olustur") = true
matches("qr.urun.olustur", "qr.urun.sil")     = false
```

**Efektif yetki (`can(user, cap)`):**
```
can = (∃ e ∈ entitlement[tenant] : matches(e.capability_key, cap))
   AND (∃ g ∈ grant[user]       : matches(g.capability_key, cap))
```
- **Entitlement ∩ Grant** (kesişim). Firmanın hakkı olmayan capability'ye grant olsa bile `can=false`.
- **Anlık geri-alma:** entitlement/grant değişince `can` anında değişir (token'a gömülü değil; her istekte hesap).
- **Inert grant:** entitlement kalkınca ilgili grant otomatik etkisizleşir (kesişim sonucu), silinmez.
- **Görünürlük:** modül/sayfa, en az bir capability'sine `can=true` ise menüde belirir; iç-özellik (`qr.garson_cagri.*`) yalnız o aileye `can=true` ise.

> `platform_admin` bu motorun dışındadır: tüm platform yetkilerine sahiptir (RLS bypass loglu).

---

## 3. Denetim, Çöp Kutusu, Bildirim, Operasyon

### 3.1 `audit_log` (append-only — prd.md NFR)
Uygulama üzerinden **UPDATE/DELETE yasak** (yalnız INSERT). Çöp kutusu temizliği dahil hiçbir yıkıcı işlem silmez.

> Firma-modül **İşlem Günlüğü** ve **zaman-bazlı rapor** (günlük/aylık/yıllık — MODULE-STANDARD
> §1.16) bu tablodan `action LIKE '<modul>.%'` + `tenant_id` filtresiyle **jenerik** üretilir;
> yeni kolon/tablo gerekmez. `action`'ın 3-segment biçimde doğru yazılması (aşağıdaki kural)
> bu raporların doğruluğunun ön koşuludur.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NULL | Platform olaylarında NULL |
| actor_user_id | uuid NULL → user | |
| action | text NOT NULL | **Capability ile aynı 3-segment biçim** `<modül/çekirdek>.<kaynak>.<aksiyon>` — örn. `qr.urun.olustur`, `core.firma.sil`, `core.kullanici.olustur` |
| resource_type | text | |
| resource_id | text | |
| old_value | jsonb | |
| new_value | jsonb | |
| ip | inet | |
| is_rls_bypass | bool default false | super_admin bypass izi |
| created_at | timestamptz default now() | |

İndeks: `(tenant_id, created_at)`, `actor_user_id`, `action`, `resource_type`.

**RLS (standart fail-closed deseni — §0.2; ayrı/özel politika yok):**
- **SELECT + INSERT** standart politikaya tabidir: `tenant_admin` yalnız kendi firmasının kayıtlarını görür/yazar (`tenant_id = current_setting('app.tenant_id', true)::uuid`).
- **Platform-kapsamlı erişim** (`platform_admin`'in tüm kayıtları görmesi + `tenant_id IS NULL` platform olaylarının yazılması/okunması) — diğer tüm platform işlemleri gibi **denetimli bypass rolü** (`DATABASE_URL_ADMIN`) üzerinden; `user` tablosuyla **aynı** mekanizma.
- **UPDATE/DELETE politikası tanımlanmaz** → reddedilir (**append-only**). Çöp kutusu temizliği dahil hiçbir yıkıcı işlem audit kaydını silmez.

```sql
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE  ROW LEVEL SECURITY;

CREATE POLICY audit_tenant_select ON audit_log FOR SELECT
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid);
CREATE POLICY audit_tenant_insert ON audit_log FOR INSERT
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
-- UPDATE/DELETE: politika yok → app rolüne kapalı (append-only).
-- Platform geneli okuma + tenant_id IS NULL yazma: DATABASE_URL_ADMIN (bypass, loglu).
```

### 3.2 `trash_item` (30 gün çöp kutusu)
Yıkıcı silmede (firma / modül tam silme) kayıt; BullMQ job `purge_at` geçince hard-siler.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NULL | |
| tur | trash_tur NOT NULL | firma / modul_veri |
| resource_ref | jsonb NOT NULL | Geri yükleme için referans |
| deleted_by | uuid → user | |
| deleted_at | timestamptz default now() | |
| purge_at | timestamptz NOT NULL | +30 gün |
| restored_at | timestamptz NULL | |

İndeks: `purge_at`, `tenant_id`, `tur`.

### 3.3 `email_template` (DB'de, panelden düzenlenebilir — prd.md)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| anahtar | text UNIQUE NOT NULL | örn. `sifre_sifirlama`, `yeni_cihaz` |
| ad | text NOT NULL | |
| subject | text NOT NULL | |
| html | text NOT NULL | Placeholder'lı gövde |
| placeholders | text[] | `{{ad}}`, `{{link}}` … |
| updated_at | timestamptz | |
| updated_by | uuid | |

RLS: platform (global). 

### 3.4 `email_log` (gönderim izi; kuyruk Redis/BullMQ'da)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NULL | Tenant bağlamı korunur |
| alici | citext NOT NULL | `to` |
| subject | text | |
| template_anahtar | text | |
| durum | email_durum NOT NULL default 'kuyrukta' | |
| deneme | int default 0 | Backoff |
| hata | text NULL | dead-letter sebebi |
| created_at / sent_at | timestamptz | |

İndeks: `durum`, `(tenant_id, created_at)`.

### 3.5 `integration_setting` (Bağlantılar — prd.md, platform)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| kanal | text NOT NULL | `telegram` / `uyari_eposta` |
| config | jsonb NOT NULL | Telegram: `{bot_token, chat_id}` (token şifreli/secret) |
| aktif | bool default false | |
| updated_at / updated_by | | |

Benzersiz: `kanal`. RLS: platform.

### 3.6 `system_alert` (operasyonel uyarı merkezi)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| severity | alert_severity NOT NULL | |
| kaynak | text | webhook/queue/security… |
| mesaj | text NOT NULL | |
| acknowledged_at | timestamptz NULL | |
| created_at | timestamptz | |

İndeks: `(acknowledged_at, created_at)`.

### 3.7 `notification` (tenant bildirim merkezi — Bildirim Çekirdek Servisi)
Fan-out-on-write kaynağı: bir olay üretildiğinde bu tabloya bir satır yazılır, ardından hedef her kullanıcı için ayrı bir `notification_receipt` oluşturulur (§3.8). Point-in-time'dır — sonradan yetki alan kullanıcı geçmiş bildirimi almaz (prd.md).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| tur | text NOT NULL | 3-segment, örn. `qr.garson_cagri.yeni` (capability/realtime event formatıyla aynı aile) |
| baslik | text NOT NULL | |
| govde | text | Kısa açıklama metni |
| veri | jsonb | Deep-link / entity referansı (örn. `{ "cagriId": "…" }`) |
| onem | notification_onem NOT NULL default 'info' | `AlertsService` ile aynı sözlük |
| kaynak_modul | text NOT NULL | Üreten modül id'si (örn. `qr`, `core`) |
| created_at | timestamptz NOT NULL default now() | |
| created_by | uuid NULL → user | Misafir-tetiklemeli olaylarda NULL (bkz. §RLS notu) |
| deleted_at | timestamptz NULL | Soft delete; retention purge job'ı doldurur |

İndeks: `tenant_id`, `(tenant_id, created_at)`, `tur`.

**RLS (standart fail-closed — §0.2):**
```sql
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON notification
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```
> Misafir-tetiklemeli (guest-triggered) yazımlar (örn. garson çağrısı) `app.tenant_id` set edilmeden, `DATABASE_URL_ADMIN` (bypass) client + explicit `tenantId` ile yapılır — `AlertsService`'in `system_alert` yazım deseniyle aynı mantık, farkla ki burada `tenant_id` NULL değil, bilinen bir değerdir (§0.2 standart politika satırı geçerlidir, ayrı bir politika yazılmaz).

### 3.8 `notification_receipt` (kullanıcı bazlı okunma kaydı)
Fan-out'ın hedef tarafı: bir `notification` için, hedef çözümlemesinde bulunan **her** kullanıcı için bir satır.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | RLS için (denormalize) |
| notification_id | uuid NOT NULL → notification | |
| user_id | uuid NOT NULL → user | |
| read_at | timestamptz NULL | `NULL` = okunmadı |
| created_at | timestamptz NOT NULL default now() | |

Benzersiz: `(notification_id, user_id)`. İndeks: `tenant_id`, `notification_id`, **kısmi indeks** `(user_id) WHERE read_at IS NULL` (okunmamış sayaç performansı için).

**RLS (standart fail-closed — §0.2):**
```sql
ALTER TABLE notification_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_receipt FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON notification_receipt
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```
> **Kişi izolasyonu** (bir kullanıcının yalnız kendi receipt'ini görmesi) RLS'in kapsamı **değildir** — RLS yalnız tenant sınırını çizer. Kullanıcı filtresi servis katmanında zorunludur (`WHERE user_id = current_user.id`), tıpkı diğer "kendi kaydım" endpoint'leri gibi (örn. `/me/oturumlar`).

### 3.9 `push_subscription` (Web Push abonelikleri)

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| user_id | uuid NOT NULL → user | |
| endpoint | text NOT NULL | Push servis URL'i. **Partial unique** `WHERE deleted_at IS NULL` (§0.1.1 konvansiyonu — soft-delete edilmiş/expired bir abonelik endpoint'i yeniden abone olununca serbest olmalı) |
| p256dh | text NOT NULL | |
| auth | text NOT NULL | |
| user_agent | text | |
| created_at | timestamptz NOT NULL default now() | |
| last_seen_at | timestamptz NULL | |
| deleted_at | timestamptz NULL | 404/410 → soft-delete (expired) |

İndeks: `tenant_id`, `user_id`, `endpoint` (partial unique, yukarıda).

**RLS (standart fail-closed — §0.2):**
```sql
ALTER TABLE push_subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscription FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON push_subscription
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

---

## 4. Modül: QR Dijital Menü (`qr_*`)
> Modül-sahipli tablolar; hepsi tenant-bağlı + fail-closed RLS + standart kolonlar. Görseller R2 **public** (misafire açık — manifest ilanı).

### 4.1 `qr_kategori`
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL | |
| ad | text NOT NULL | |
| sira | int default 0 | |
| gorunur | bool default true | Misafire açık mı |
| created/updated/deleted_at, created_by/updated_by | | standart |

İndeks: `tenant_id`, `(tenant_id, sira)`.

### 4.2 `qr_urun`
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL | |
| kategori_id | uuid NOT NULL → qr_kategori | |
| ad | text NOT NULL | |
| aciklama | text | |
| fiyat | numeric(10,2) NOT NULL | |
| gorsel_url | text | R2 public |
| durum | urun_durum default 'gorunur' | gorunur/tukendi/gizli |
| sira | int default 0 | |
| created/updated/deleted_at, by | | standart |

İndeks: `tenant_id`, `kategori_id`, `(tenant_id, durum)`.
**Public okuma politikası:** `durum in ('gorunur','tukendi')` (tükendi silik gösterilir; `gizli` saklı) + `deleted_at is null` + kategori görünür.

### 4.3 `qr_masa`
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL | |
| ad | text NOT NULL | "Masa 5" |
| masa_kodu | text NOT NULL | **Stabil/immutable** (QR kırılmasın); URL'de |
| created/updated/deleted_at, by | | standart |

Benzersiz: `(tenant_id, masa_kodu)`. İndeks: `tenant_id`.

### 4.4 `qr_garson_cagri`
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL | |
| masa_id | uuid NOT NULL → qr_masa | |
| durum | cagri_durum default 'yeni' | yeni/ilgilenildi |
| handled_by | uuid NULL → user | |
| created_at / handled_at | timestamptz | |

İndeks: `tenant_id`, `(tenant_id, durum)`.
**Public yazma:** yalnız `qr.garson_cagri.*` entitlement açıksa kabul; sadece INSERT (durum='yeni'); realtime `qr.garson_cagri.yeni` olayı firma odasına.

### 4.5 `qr_menu_ayarlari` (tenant başına tek satır)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid UNIQUE NOT NULL | |
| acilis_animasyonu_aktif | boolean default false | Misafir açılış animasyonu |
| acilis_animasyonu_turu | text default 'coffee-love' | |
| garson_sesli_anons_izin | boolean default false | **1. katman (firma ana anahtarı).** Kapalıysa hiçbir kullanıcı `qr_garson_ses_tercihi.sesli_anons`'u açamaz (bkz. 4.6). |
| garson_bildirim_sesi_izin | boolean default true | 1. katman. Kapalıysa garson çağrısında hiçbir kullanıcıda bildirim sesi çalmaz. |
| garson_bildirim_sesi_turu | text default 'bildirim' | Firma varsayılan bildirim sesi (`bildirim`\|`yumusak`\|`dikkat`) — kilit değil, yalnız miras. |
| created/updated_at, updated_by | | standart |

RLS: fail-closed (migration `0004_qr_menu_ayarlari`, kolonlar `0006_qr_garson_ses`).

### 4.6 `qr_garson_ses_tercihi` (2. katman — hesap bazlı kullanıcı tercihi)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| user_id | uuid NOT NULL → user | |
| sesli_anons | boolean NULL | `NULL` = firma varsayılanını miras al (kapalı) |
| bildirim_sesi | boolean NULL | `NULL` = firma varsayılanını miras al (açık) |
| bildirim_sesi_turu | text NULL | `NULL` = firma varsayılan sesini miras al |
| created_at / updated_at | timestamptz | |

Benzersiz: `(tenant_id, user_id)`. İndeks: `tenant_id`. RLS: fail-closed (`0006_qr_garson_ses`).

**Model B — etkin değer hesabı** (qr-menu.service.ts `getirGarsonSesAyarlari`, hesap bazlı — cihaz/localStorage DEĞİL):
```
etkin.anons  = firma.garson_sesli_anons_izin   ? (kullanici.sesli_anons ?? false) : false
etkin.can    = firma.garson_bildirim_sesi_izin ? (kullanici.bildirim_sesi ?? true) : false
etkin.sesTuru= kullanici.bildirim_sesi_turu ?? firma.garson_bildirim_sesi_turu
```
Firma izni kapalıyken 2. katman hiç devreye girmez — kullanıcı tercihi DB'de saklanır ama etkin değeri değiştirmez (kilit).

---

## 5. Modül: Duyuru (`duyuru`)

### 5.1 `duyuru`
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL | |
| baslik | text NOT NULL | |
| icerik | text | Zengin metin |
| durum | duyuru_durum default 'taslak' | aktif/taslak |
| created/updated/deleted_at, by | | standart |

İndeks: `tenant_id`, `(tenant_id, durum)`.
**Cross-module kapı:** `aktifDuyurulariGetir(tenant_id)` → `durum='aktif' and deleted_at is null` (QR misafir menüsü çağırır; iç yapıya bağımlı olmaz).

---

## 6. Modül: Randevu (`randevu_*`)

> Kanonik ürün kararı: `prd-randevu.md` (v1.9). Bu bölüm o PRD'nin veri modelini yansıtır.
> **14 tablo:** `randevu_ayar`, `randevu_calisma_saati`, `randevu_tatil`, `randevu_sebep`,
> `randevu_sebep_ceviri`, `randevu`, `randevu_api_key`, `randevu_kvkk_metin`, `randevu_calisan`,
> `randevu_dil`, `randevu_etiket`, `randevu_etiket_iliskisi`, `randevu_n8n_key` (§6.13),
> `randevu_yetkili_telefon` (§6.14 — n8n/otomasyon yüzeyi, prd-randevu-n8n.md). Enum: `randevu_durum`
> (5 değer), `randevu_kaynak` (**panel/api/n8n**), `randevu_kvkk_tur`, `randevu_onay_modu` (§0.3).
> **PII şifreleme:** `randevu` tablosu core `CryptoService`'in (SECURITY.md §13) **ilk gerçek
> tüketicisi**; ad/soyad/telefon/diğer-sebep/not/tamamlama-notu envelope encryption ile şifreli
> (6 hassas alan), telefon ayrıca per-tenant blind index (HMAC) ile. Manifest `hassasAlanlar`
> boot'ta `information_schema`'ya karşı doğrulanır — kolon yoksa/yanlış tipse **veya `_sifreli`/
> `_hmac` soneki taşımıyorsa** boot durur.

### 6.1 `randevu_ayar` (firma randevu ayarları — tenant başına tek satır)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid UNIQUE NOT NULL → tenant | Firma başına tek satır |
| randevu_suresi_dk | int NOT NULL default 30 | 15/30/45/60 |
| coklu_calisan_acik | bool NOT NULL default false | v1.7: Çoklu çalışan/hizmet özelliği açık/kapalı |
| onay_modu | randevu_onay_modu NOT NULL default 'otomatik' | v1.7: `otomatik` (direkt aktif) / `manuel` (beklemede → personel onayı) |
| varsayilan_dil | text NOT NULL default 'tr' | v1.7: Public formda varsayılan dil |
| spam_penceresi_gun | int NOT NULL default 7 | **v1.9:** Aynı telefon bu kadar günde 1 aktif/beklemede randevu. 0 = kapalı |
| randevu_onceden_alma_dk | int NOT NULL default 0 | **v1.9:** Minimum önceden alma (dk). 0 = kısıt yok |
| created/updated_at, updated_by | | standart |

> **v1.9:** `spam_penceresi_gun` ve `randevu_onceden_alma_dk` firma operasyonel tercihidir →
> `randevu_ayar` **kolonu**dur; firma (tenant_admin) kendi `/randevu/ayarlar` Genel tab'ından
> yönetir. (Önceki v1.6 sürümünde bunlar `tenant_module.ayarlar` jsonb'sindeydi; taşındı,
> manifest `ayarSemasi` boşaldı.) Modül `kotaSemasi` ilan etmez (MODULE-STANDARD §1.17 muaf).

### 6.2 `randevu_calisma_saati` (gün bazlı çalışma saatleri — gün başına ÇOK aralık)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| gun | int NOT NULL | 0=Pazar … 6=Cumartesi (JS getDay) |
| baslangic | time NOT NULL | |
| bitis | time NOT NULL | `bitis > baslangic` (CHECK) |
| created/updated_at | | standart |

**UNIQUE(tenant_id, gun) YOKTUR** — öğle arası için gün başına çok satır (09:00–12:00 + 13:00–18:00). Aynı gün aralıklarının çakışmaması uygulama katmanında doğrulanır. Güne satır yoksa gün kapalı. İndeks: `(tenant_id, gun)`.

### 6.3 `randevu_tatil` (özel tatil/izin günleri)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| tarih | date NOT NULL | |
| aciklama | text | |
| created_at, created_by | | standart |

Benzersiz: `(tenant_id, tarih)`.

### 6.4 `randevu_sebep` (randevu sebepleri listesi)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| ad | text NOT NULL | |
| sira | int NOT NULL default 0 | |
| aktif | bool NOT NULL default true | |
| ozel_nitelikli | bool NOT NULL default false | **KVKK özel nitelikli (sağlık)** — seçilirse randevuda açık rıza zorunlu |
| created/updated_at, by | | standart |
| deleted_at | timestamptz NULL | **Soft delete** — geçmiş randevular bozulmasın |

### 6.5 `randevu` (randevu kaydı — PII şifreli)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | Şifreli tablo → id **uygulamada** `CryptoService.yeniSatirId()` ile üretilir, AAD'ye girer (SECURITY.md §13.3); `gen_random_uuid()` default kalır |
| tenant_id | uuid NOT NULL → tenant | RLS |
| kisi_ad_sifreli | text NOT NULL | `sifrele()` PII; `v1:iv:tag:ct` |
| kisi_soyad_sifreli | text NOT NULL | `sifrele()` PII |
| kisi_telefon_sifreli | text NOT NULL | `sifrele()` PII — firma tam numarayı çözüp görür/arar |
| kisi_telefon_hmac | text NOT NULL | `hmacHesapla(tenantId,"randevu.telefon",normalize)` — spam blind index, indeksli, per-tenant (HKDF) |
| randevu_tarih | date NOT NULL | Istanbul yerel |
| randevu_saat | time NOT NULL | Istanbul yerel |
| randevu_bitis_saat | time NOT NULL | `saat` + `randevu_suresi_dk` (snapshot) |
| sebep_id | uuid NULL → randevu_sebep | Silinirse soft-delete |
| sebep_ad | text NULL | **Snapshot** — oluşturma anındaki sebep adı |
| diger_sebep_sifreli | text NULL | "Diğer" açık metni — `sifrele()` PII |
| durum | randevu_durum NOT NULL default 'beklemede' | beklemede/aktif/tamamlandi/gelmedi/iptal (v1.8). `onay_modu=otomatik` → aktif; `manuel` → beklemede; gün gelince personel tamamlandi/gelmedi işaretler |
| kaynak | randevu_kaynak NOT NULL | panel/api |
| cakismaya_izin | bool NOT NULL default false | true = panelde bilinçli çakışma; `EXCLUDE`'dan muaf |
| teyit_kodu | text NULL | Public randevularda; ≥128-bit entropi. **UNIQUE(tenant_id, teyit_kodu)** |
| aydinlatma_onay | bool NOT NULL default false | Her randevuda zorunlu true |
| aydinlatma_onay_tarihi | timestamptz NULL | |
| aydinlatma_metin_id | uuid NULL → randevu_kvkk_metin | Onaylanan değişmez satır (ispat) |
| acik_riza_onay | bool NULL | NULL = gerekmedi; true = alındı |
| acik_riza_onay_tarihi | timestamptz NULL | |
| acik_riza_metin_id | uuid NULL → randevu_kvkk_metin | `acik_riza_onay=true` ise dolu |
| created_by | uuid NULL → user | NULL = API; dolu = panel |
| iptal_eden | uuid NULL → user | NULL + durum=iptal = müşteri iptali |
| iptal_tarihi | timestamptz NULL | |
| calisan_id | uuid NULL → randevu_calisan | v1.7: Randevu kime alındı. `coklu_calisan_acik` kapalıysa NULL (genel) |
| not_sifreli | text NULL | v1.7: Randevu notu — `sifrele()` (serbest metin, PII/hassas olabilir) |
| tamamlayan_id | uuid NULL → user | v1.8: Kim tamamladı/gelmedi işaretledi |
| tamamlama_tarihi | timestamptz NULL | v1.8: Tamamlanma/gelmeme anı |
| tamamlama_notu_sifreli | text NULL | v1.8: Hizmet sonrası not — `sifrele()`. **`_sifreli` soneki zorunlu** — soneksiz kolon boot doğrulamasını düşürür (§13) |
| takip_randevu_id | uuid NULL → randevu | v1.8: Self-ref — bu randevunun takibi olarak açılan randevu |
| created/updated_at | | standart |
| deleted_at | timestamptz NULL | Soft delete (iptal ≠ silme, §0.1) |

**Çakışma önleme — `EXCLUDE` constraint (atomik, `btree_gist` gerekir):**
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE randevu ADD CONSTRAINT randevu_slot_cakisma
  EXCLUDE USING gist (
    tenant_id WITH =,
    tsrange((randevu_tarih + randevu_saat), (randevu_tarih + randevu_bitis_saat)) WITH &&
  )
  WHERE (durum IN ('beklemede','aktif') AND deleted_at IS NULL AND cakismaya_izin = false);
```
Gerçek zaman-aralığı çakışmasını DB düzeyinde atomik engeller (süre değişse de doğru). `cakismaya_izin=true` muaf. Public API her zaman `false` → ikinci INSERT 409. **Not (v1.9):** Constraint `beklemede`'yi de kapsar (manuel mod talebi slotu kilitler). Muafiyet yalnız yazma düzeyinde; müsaitlik/okuma hesabı **beklemede + aktif** randevuları "dolu" sayar (okuma=yazma kümesi — prd-randevu.md).

İndeks: `(tenant_id, randevu_tarih)`, `(tenant_id, kisi_telefon_hmac)`, `(tenant_id, created_by)`, `(tenant_id, calisan_id)`, **UNIQUE(tenant_id, teyit_kodu)**, `durum`.

**Manifest `hassasAlanlar` (boot doğrulaması — 6 alan):** `kisi_ad_sifreli`, `kisi_soyad_sifreli`, `kisi_telefon_sifreli`(+`kisi_telefon_hmac`), `diger_sebep_sifreli`, `not_sifreli`, `tamamlama_notu_sifreli`.

### 6.6 `randevu_api_key` (firma public API key — super_admin yönetir)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid UNIQUE NOT NULL → tenant | Firma başına tek key |
| api_key_hash | text NOT NULL | SHA-256(ham key); ham key üretimde bir kez gösterilir |
| izinli_originler | text[] NOT NULL default '{}' | Sunucu-tarafı yumuşak kontrol (CORS değil) |
| aktif | bool NOT NULL default true | |
| created_at, created_by | | super_admin |
| revoked_at | timestamptz NULL | |

> **MODULE-STANDARD §1.19 "Modül Dış API'leri" — konvansiyon notu:** Bu tablo modülün
> **kendi** dış API-key verisidir; süper admin yönetim uçları (`/firmalar/:id/moduller/:mid/api/*`)
> **jeneriktir** (core, `RandevuApiProvider` sözleşmesi üzerinden delege eder) ama veri **core'a
> taşınmaz** — yeni bir platform-geneli `module_api_key` tablosu **AÇILMAZ**. Sebep: bir
> modülün API-key+origin modeli, başka bir modülün yarın ihtiyaç duyacağı OAuth/webhook-secret
> modeliyle aynı olmak zorunda değildir. Yeni bir modül dış API açarsa kendi tablosunu bu
> desenle (§6.6 birebir) kurar.

### 6.7 `randevu_kvkk_metin` (aydınlatma / açık rıza — insert-only sürüm geçmişi)
`audit_log`'un append-only mantığını izleyen **içerik sürümleme** tablosu. Her kaydet eskiyi silmeden yeni satır ekler; içerik kolonları asla UPDATE edilmez (yalnız `yayinda` toggle); DELETE yok.

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | Randevu bu id'ye referans verir (onaylanan tam satır) |
| tenant_id | uuid **NULL** → tenant | Dolu = firma; **NULL = platform varsayılanı** (super_admin) |
| tur | randevu_kvkk_tur NOT NULL | aydinlatma / acik_riza |
| versiyon_no | int NOT NULL | `(tenant_id, tur, dil_kodu)` başına artan |
| icerik | text NOT NULL | Düz metin (PII değil → şifrelenmez) |
| icerik_hash | text NOT NULL | `sha256(icerik)` — tamper kanıtı |
| yayinda | bool NOT NULL default false | `(tenant_id, tur, dil_kodu)` başına tek yayında |
| dil_kodu | text NOT NULL default 'tr' | **v1.7:** Çoklu dil (`tr`, `en`, `ar`…). Metin dil başına ayrı sürümlenir |
| created_at, created_by | | firma tenant_admin veya (platform) super_admin |

**Değişmezlik & RLS:** İçerik kolonları hiç UPDATE edilmez (ops. BEFORE UPDATE trigger ile kilitlenir); DELETE politikası yok. Standart `tenant_isolation` RLS (§0.2); `tenant_id IS NULL` platform satırları app rolüne görünmez, `prisma.admin` (audit'li bypass) ile okunur. **Yeni RLS deseni EKLENMEZ.** İndeks: `(tenant_id, tur, dil_kodu, yayinda)`, `(tenant_id, tur, dil_kodu, versiyon_no)`.

### 6.8 `randevu_calisan` (v1.7: çoklu çalışan / hizmet sağlayıcı)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| ad | text NOT NULL | Çalışan/hizmet adı ("Ahmet Bey", "Saç Kesimi") |
| sira | int NOT NULL default 0 | |
| aktif | bool NOT NULL default true | |
| created/updated_at | | standart |
| deleted_at | timestamptz NULL | **Soft delete** — geçmiş randevular korunur |

İndeks: `(tenant_id, aktif)`. Standart `tenant_isolation` RLS (§0.2).

### 6.9 `randevu_dil` (v1.7: firma çoklu dil desteği)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| dil_kodu | text NOT NULL | ISO 639-1: `tr`, `en`, `ar`, `de`… |
| ad | text NOT NULL | Görünen ad: "Türkçe", "English"… |
| aktif | bool NOT NULL default true | |
| varsayilan | bool NOT NULL default false | `(tenant_id)` başına tek varsayılan (uygulama katmanı doğrular) |
| created/updated_at | | standart |

Benzersiz: `(tenant_id, dil_kodu)`. Standart `tenant_isolation` RLS (§0.2).

### 6.10 `randevu_sebep_ceviri` (v1.7: sebep çoklu dil çevirileri)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | **RLS için zorunlu** (join değil, ama tenant-bağlı — §0.2) |
| sebep_id | uuid NOT NULL → randevu_sebep | |
| dil_kodu | text NOT NULL | `tr`, `en`, `ar`… |
| ad | text NOT NULL | O dilde sebep adı |
| created/updated_at | | standart |

Benzersiz: `(sebep_id, dil_kodu)`. `randevu_sebep.ad` varsayılan dildeki addır (geriye dönük uyum). İndeks: `(tenant_id, sebep_id)`. Standart `tenant_isolation` RLS (§0.2).

### 6.11 `randevu_etiket` (v1.8: randevu etiketleri)
| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid NOT NULL → tenant | |
| ad | text NOT NULL | "VIP", "Acil", "Kronik" |
| renk | text NULL | Badge rengi (hex; preset paletten veya `#RRGGBB`) |
| sira | int NOT NULL default 0 | |
| aktif | bool NOT NULL default true | |
| created/updated_at | | standart |
| deleted_at | timestamptz NULL | **Soft delete** — geçmiş randevu etiketleri korunur |

İndeks: `(tenant_id, aktif)`. Standart `tenant_isolation` RLS (§0.2).

### 6.12 `randevu_etiket_iliskisi` (v1.8: randevu-etiket çoka-çok)
| Kolon | Tip | Not |
|---|---|---|
| tenant_id | uuid NOT NULL → tenant | **v1.9: RLS için zorunlu** — join tablosu da `tenant_id` taşır (MODULE-STANDARD §1.3/§2.2). Uygulama INSERT'te randevunun tenant'ından doldurur |
| randevu_id | uuid NOT NULL → randevu | |
| etiket_id | uuid NOT NULL → randevu_etiket | |

**PK:** composite `(randevu_id, etiket_id)` (benzersizliği de sağlar). İndeks: `(tenant_id, etiket_id)`. Standart `tenant_isolation` RLS (§0.2, `USING` + `WITH CHECK`, `ENABLE`+`FORCE`).

### 6.13 `randevu_n8n_key` (firma n8n/otomasyon API key — super_admin yönetir)
`randevu_api_key` (§6.6) ile **birebir aynı desen** (§1.19 — veri core'a taşınmaz). Tek fark:
Origin allowlist yerine opsiyonel IP allowlist (n8n tarayıcı değil → Turnstile/Origin YOK).
PII **döndüren** güvenilir sunucu-sunucu yüzeyinin anahtarı; hassas uçlarda ayrıca yetkili-telefon (K1) zorlar (prd-randevu-n8n.md §4.2).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | |
| tenant_id | uuid UNIQUE NOT NULL → tenant | Firma başına tek n8n key |
| api_key_hash | text NOT NULL | SHA-256(ham key `nk_…`); ham key üretimde bir kez gösterilir |
| izinli_ipler | text[] NOT NULL default '{}' | Opsiyonel IP allowlist (boş = tümü). Origin/CORS DEĞİL |
| aktif | bool NOT NULL default true | |
| created_at, created_by | | super_admin |
| revoked_at | timestamptz NULL | |

İndeks: `api_key_hash`, `tenant_id`. Standart `tenant_isolation` RLS. Yönetim: süper admin, firma modül detayı (§1.19 jenerik "API'ler" sekmesi, `RandevuApiProvider` `apiId="n8n"`).

### 6.14 `randevu_yetkili_telefon` (firma yetkili personel numaraları — PII şifreli, firma yönetir)
n8n/WhatsApp hassas uçlarında **K1 auth**: `talepEdenTelefon` bu listede olmalı, yoksa 403 `YETKISIZ_TELEFON`. Telefon **şifreli + hmac** (`hassasAlanlar`'a ilan edilir; `id` uygulamada `yeniSatirId()`). Firma **kendi** Randevu > Ayarlar'ından yönetir (prd-randevu-n8n.md §4.3).

| Kolon | Tip | Not |
|---|---|---|
| id | uuid PK | Uygulamada üretilir (`yeniSatirId()`) |
| tenant_id | uuid NOT NULL → tenant | RLS |
| telefon_sifreli | text NOT NULL | `sifrele()` — E.164, PII; `v1:iv:tag:ct` |
| telefon_hmac | text NOT NULL | `hmacHesapla(tenantId,"randevu.kisi_telefon",e164)` — K1 eşleşme blind index'i (randevu telefonuyla **aynı** info-string) |
| ad | text NULL | Personel etiketi ("Dr. Ayşe") — düz metin |
| aktif | bool NOT NULL default true | Pasifleştir = yetkiyi kaldır |
| created_at, updated_at, created_by, updated_by | | standart |
| deleted_at | timestamptz NULL | Soft delete |

**Benzersiz:** `UNIQUE(tenant_id, telefon_hmac) WHERE deleted_at IS NULL` (partial). İndeks: `(tenant_id, telefon_hmac)`. Standart `tenant_isolation` RLS.

---

## 7. İlişki Özeti (ER — metinsel)

```
tenant 1───* user
tenant 1───* entitlement
tenant 1───* tenant_module ──* module
user   1───* grant
user   1───* session
user   1───* auth_token
user   1───* recovery_code
tenant 1───* qr_kategori 1───* qr_urun
tenant 1───* qr_masa 1───* qr_garson_cagri
tenant 1───* duyuru
tenant 1───* randevu_ayar (1:1) · randevu_calisma_saati · randevu_tatil · randevu_sebep · randevu_calisan · randevu_dil · randevu_etiket
tenant 1───* randevu ──* randevu_sebep (sebep_id) · randevu_calisan (calisan_id) · randevu_kvkk_metin (aydinlatma/acik_riza_metin_id)
randevu 1───0/1 randevu (takip_randevu_id, self-ref) · randevu *───* randevu_etiket (randevu_etiket_iliskisi)
randevu_sebep 1───* randevu_sebep_ceviri (dil başına ad)
tenant 1───1 randevu_api_key
tenant 1───1 randevu_n8n_key            (n8n/otomasyon anahtarı; §6.13)
tenant 1───* randevu_yetkili_telefon   (n8n K1 yetkili personel; PII şifreli+hmac; §6.14)
tenant 0/1─* randevu_kvkk_metin  (platform varsayılanı tenant_id NULL; dil_kodu başına sürüm)
tenant 0/1─* audit_log   (platform olayları tenant_id NULL)
tenant 0/1─* trash_item
(global) email_template · email_log · integration_setting · system_alert
user   1───* notification_receipt
user   1───* push_subscription
tenant 1───* notification 1───* notification_receipt
```

---

## 8. Migration & RLS Kuralları (prd.md Riskler #4 ile uyumlu)

- Migration dosyaları **zaman damgalı**, tek global sırada. Core, modül-özel mantık bilmez.
- **RLS politikaları Prisma migration'ıyla otomatik gelmez** → her tenant-bağlı tablo için **raw SQL migration** (ENABLE+FORCE RLS + fail-closed USING/WITH CHECK). Modül şablonunda zorunlu (bkz. `MODULE-STANDARD.md`).
- **deprecate-then-delete:** bir capability/kolon aynı release'te hem manifest'ten kaldırılıp hem drop edilemez; önce "deprecated", sonraki release'de silinir.
- Yeni tablo eklemek = **"tablo → fail-closed RLS politikası (USING+WITH CHECK)"** checklist kalemi (atlanırsa modül "bitti" sayılmaz).
- Public/misafir erişimi gereken tablolarda **ayrı public okuma politikası** (yalnız yayınlanmış/görünür satır) + ayrı DB rolü.
- **Randevu modülü — Postgres extension:** `randevu` tablosunun `EXCLUDE` constraint'i için migration **`CREATE EXTENSION IF NOT EXISTS btree_gist;`** içermeli (§6.5). `randevu_kvkk_metin` insert-only: içerik kolonları UPDATE edilmez (yalnız `yayinda`), DELETE politikası yok (audit_log gibi).
- **Prisma model karşılığı (Bildirim Çekirdek Servisi):** `notification`, `notification_receipt`, `push_subscription` rezerve sözcük değildir → düz `model notification { … }` şeklinde (PascalCase zorunluluğu yalnız `user`/`grant` gibi rezerve isimler için — §0.0); Prisma proje kuralı gereği PascalCase model adı tercih edilirse `model Notification { … @@map("notification") }` / `model NotificationReceipt { … @@map("notification_receipt") }` / `model PushSubscription { … @@map("push_subscription") }` biçiminde, `notification_onem` enum'u `enum NotificationOnem { info uyari kritik }` olarak eklenir.
