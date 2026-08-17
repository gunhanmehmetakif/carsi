# Kodbox — Modül Standardı, Checklist & Şablon (MODULE-STANDARD.md)

> Sürüm: 1.9 · Tarih: 2026-08-11 · Durum: Onay için taslak
>
> Revizyon 1.9: **Modül Dış Bağlantıları** bölümü eklendi (§1.20) — bir modülün bir firmayı
> harici bir sağlayıcı kaynağına (WhatsApp numarası, Instagram hesabı, ileride Telegram botu /
> e-posta alanı) bağladığı **süper admin** akışı artık jenerik bir sekmede yönetilir. Sebep:
> Sohbet modülünde numara bağlama, §1.15'in `ayarSemasi`'ndan **üretilemiyordu** — değer statik
> değil, sağlayıcıdan **canlı çekilen** bir listeden seçiliyor ve listeyi çekmek için önce bir
> **kimlik kaynağı** (platform hesabı mı, firmanın kendi hesabı mı) seçilmesi gerekiyor. Çözüm
> §1.19'un (`ModulApiProvider`) birebir ikizi: modül bağlantılarını manifestinde **veri** olarak
> ilan eder (`firmaModulBaglantilar`) + bir `ModulBaglantiProvider` sağlar; core render eder,
> modülü isimle bilmez. **Kilit karar — veri modülde kalır:** core bir "bağlantı" tablosu AÇMAZ;
> her modül kendi kimlik/secret modelini korur (§1.19 ile aynı gerekçe). Ayrıca §1.14/§1.16
> DTO'larına opsiyonel **`ModulTablo`** eklendi: özet/rapor ekranları artık etiket-değer
> kartlarının yanında **satırlı tablo** (örn. "firma başına ücretli mesaj ve tutarı")
> gösterebilir — bu da modülden bağımsız, jeneriktir.
>
> Revizyon 1.8: **Modül Dış API'leri** bölümü eklendi (§1.19) — bir modülün entegratöre
> (firma web sitesi vb.) açtığı API-key'li dış API'ler artık süper admin firma-modül
> detayında (`/admin/firmalar/[firmaId]/moduller/[modulId]`) jenerik bir **4. sekmede**
> ("API'ler") yönetilir. Sebep: Randevu modülünün (R4) public API-key/origin backend'i
> bitmişti ama yönetim UI'ı yoktu — mevcut tek emsal, `/admin/moduller/[modulId]`'de
> hardcoded `modulId === 'randevu'` bloğuydu (sözleşme değildi, tekrar etmezdi). §1.16
> `ModulRaporProvider`'ın **birebir ikizi**: modül API'lerini manifestinde **veri** olarak
> ilan eder (`firmaModulApiler`) + bir `ModulApiProvider` sağlar; core render eder, modülü
> isimle bilmez. **Kilit karar — veri modülde kalır:** core yeni bir API-key tablosu
> AÇMAZ; her modül kendi veri modelini (hash/origin/OAuth/webhook — ne olursa) korur, yalnız
> ortak davranış (durum/üret/yenile/iptal/origin) standartlaşır. Randevu ilk tüketici —
> mevcut `randevu_api_key` tablosu/servisi değişmeden `RandevuApiProvider` ile sarıldı;
> eski bespoke `/admin/randevu/api-key/*` uçları kaldırıldı (konsolidasyon, tek kanonik
> yüzey). Opsiyonel ortak `core/api-key` kripto kiti eklendi (hash/maskele/doğrula) — yeni
> modüller için önerilen yol, zorunlu değil; randevu'ya dokunulmadı.
>
> Revizyon 1.7: **Modül Ana Sayfası (Hub) & Nabız** bölümü eklendi (§1.18) — artık her
> **grup** modülünün (sidebar'da >1 sayfa) bir **ana sayfası** vardır (örn. `/qr-menu`):
> modülün nabzı (istatistik kartları) + alt sayfalarına açılan kısayollar. Navigasyon
> böylece **iki yönlü** olur: kullanıcı modüle hem sidebar'dan hem hub'dan girer; sidebar
> grup başlığı artık tıklanabilir bir link (hub'a gider **ve** grubu açar), chevron ise
> yalnız açıp kapatır. Manifest'e `sidebar.anaSayfa` alanı eklendi (grup modüllerde
> **zorunlu**, boot'ta doğrulanır). Hub'ın verisi jenerik `ModulNabizProvider` sözleşmesiyle
> gelir — §1.14 (`ModulOzetProvider`, platform) ve §1.16 (`ModulRaporProvider`, firma-KPI
> ama super_admin ekranı) desenlerinin **tenant ölçekli üçüncü ikizi**; kritik farkı:
> **RLS bypass yok** (`prisma.forTenant`, `prisma.admin` yasak) ve bu yüzden **audit'e
> yazılmaz**. Tek sayfalık modüller (Duyurular) hub'dan **muaftır**. Somut örnek: QR modülü
> `qr-menu.nabiz.ts` + Müşteri Bulma `musteri-bulma.nabiz.ts` (kök route'u hub olduğu için
> "Yeni Arama" formu `/musteri-bulma/yeni-arama`'ya taşındı).
>
> Revizyon 1.6 (gerçek hata düzeltmesi): **§1.13'e capability karakter kısıtı** eklendi.
> `musteri-bulma` modülü eklenirken `id: "musteri-bulma"` ve action `"disari-aktar"` kullanıldı;
> bu, `firmalar.zod.ts`'teki `CAPABILITY_PATTERN` regex'ini (`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*(\.\*)?$`
> — segment içinde yalnız harf/rakam/alt çizgi, **tire yasak**) ihlal etti ve `PUT
> /firmalar/:id/entitlements` **422** ile reddetti (ilk çok-kelimeli id/action olduğu için önceki
> modüllerde hiç ortaya çıkmamıştı). `id`/`kaynak`/`aksiyon` içindeki tire artık açıkça yasaklanmış,
> çok-kelimeli segmentler alt çizgi kullanır (`musteri_bulma`, `disari_aktar`) — **route/klasör
> tireli kalabilir**, yalnız capability/audit-action string'leri etkilenir.
>
> Revizyon 1.5: **Modül Platform Ayarları & Kota** bölümü eklendi (§1.17) — §1.15'in
> (firma-bazlı ayar) **platform (ana) ikizi**. Super_admin artık `/admin/moduller/[modulId]`
> ekranından bir modülün genel ayarını (`platformAyarSemasi`) ve **kota** tavanını
> (`kotaSemasi`) belirleyebilir; kota aylık/yıllık/toplam (takvim-bazlı) olabilir ve firma
> değerini **aşamayan bir tavandır** (efektif = min(firma, platform)). Kota kullanımı ya
> `audit_log` sayacından (§1.16 deseninin tekrar kullanımı) ya modülün canlı satır sayımından
> gelir. Kota dolunca/eşik aşılınca `AlertsService.raise` ile **Sistem Uyarıları**'na düşer.
> Somut örnek: QR modülü `urunLimiti` (canlı sayım) + `aylikUrunEkleme` (audit sayacı).
>
> Revizyon 1.4: **Modül İşlem Günlüğü & Raporları** bölümü eklendi (§1.16) —
> `/admin/firmalar/[firmaId]/moduller/[modulId]` sekmeli hale geldi (Ayarlar · Kullanım &
> Rapor · İşlem Günlüğü). İşlem günlüğü + günlük/aylık/yıllık zaman-bazlı rapor `audit_log`'tan
> **JENERİKTİR** — modül başına kod gerekmez (checklist §2.6 zaten zorunlu kıldığı için).
> Domain KPI (aktif ürün/masa gibi "güncel durum" göstergeleri) **opsiyoneldir**:
> `ModulRaporProvider` sözleşmesi — `ModulOzetProvider`'ın firma-ölçekli ikizi. Somut örnek:
> QR modülü `firmaKpi()`.
>
> Revizyon 1.3: **Modül Ayar Şeması** bölümü eklendi (§1.15) — her modülün firma-bazlı
> ayar/limit alanlarını (`ayarSemasi`) manifestinde ilan etmesi için standart sözleşme;
> değerler jenerik `tenant_module.ayarlar` (jsonb) kolonunda saklanır; admin formu
> `/admin/firmalar/[firmaId]/moduller/[modulId]` ekranında şemadan **otomatik** üretilir.
> Enforcement (limitin uygulanması) modülün kendi servisinin sorumluluğudur — core yalnız
> depolar/formu üretir. Somut örnek: QR modülü `urunLimiti`.
>
> Revizyon 1.2: **Modül Özeti** bölümü eklendi (§1.14) — her modülün platform (sistem geneli) operasyonel özetini (`ModulOzetProvider`) self-register etmesi için standart sözleşme; `/admin/moduller/[modulId]` detay ekranını besler. Manifest şablonuna (§3.2) `aciklama`/`surum`/`kategori` kimlik alanları eklendi. Checklist'e (§2.1) karşılık gelen kalem eklendi.
>
> Revizyon 1.1 (doküman denetimi düzeltmeleri): **Modül yüzey adlandırma** kuralı (§1.13) kanonik kaynak olarak eklendi; migration şablonuna rezerve sözcük (`"user"`/`"grant"`) tırnak notu eklendi.
>
> Bu belge, yeni bir modülün **çatıya (core) dokunmadan**, izole ve standart şekilde nasıl ekleneceğini tanımlar. Üç bölümden oluşur:
> 1. **Modül Standardı** — uyulması zorunlu kurallar.
> 2. **Modül Checklist** — bir modül "bitti" sayılmadan önce geçilmesi **zorunlu** kalemler.
> 3. **Modül Şablon** — yeni modül iskeleti (kopyala-başla).
>
> Bu belge `prd.md`'nin merkezindeki endişeyi karşılar: **AI/geliştirici modül eklerken tenant izolasyonu, RLS, iki katmanlı yetki, realtime ve cross-module gizlemeyi unutuyor.** Checklist geçilmeden modül tamamlanmış sayılamaz (prd.md KK#11). İlgili belgeler: `prd.md`, `SCHEMA.md`, `DESIGN.md`, `FRONTEND.md`.

---

## BÖLÜM 1 — MODÜL STANDARDI (Kurallar)

### 1.1 İzolasyon & klasör
- Modül **kendi klasöründe** yaşar: `modules/<modul>/` (backend) + `src/modules/<modul>/` (frontend). Kendi route'ları, servisleri, bileşenleri, DB tabloları ve **manifest**'i.
- Modül core'a **dokunmaz**; kendini **manifest ile self-register** eder. Core, modüle isimle değil manifest sözleşmesiyle bağlanır.

### 1.2 Manifest (self-registering)
Manifest en az şunları ilan eder (prd.md + SCHEMA.md + FRONTEND.md ile uyumlu):
- Modül kimliği (`id`), adı, ikonu.
- Sağladığı **capability'ler**: `<modül>.<kaynak>.<aksiyon>` listesi.
- **İç-özellikler** (toggle'lanabilir entitlement'lar, örn. `qr.garson_cagri.*`).
- **Menü/route kayıtları** → sidebar (1 sayfa = düz link, >1 = açılır grup).
- **Tablolar + RLS politikaları** (fail-closed; raw SQL).
- **Realtime event tipleri**.
- **Şifrelenecek hassas alanlar** (varsa; yoksa açıkça "yok").
- **Dosya/medya görünürlük politikası** (public/private).
- **Misafir yüzey ilanı** (varsa: `yolOneki`, public veri kapsamı, izinli yazma eylemleri).
- Dışa açılan **kapı (public interface)**.

### 1.3 Tenant izolasyonu & RLS (kritik)
- Modülün **her** tablosu `tenant_id` taşır ve **fail-closed RLS** politikasıyla korunur (SCHEMA.md §0.2): `USING` **ve** `WITH CHECK`.
- RLS Prisma migration'ıyla otomatik gelmez → **raw SQL migration** ile yazılır (timestamp-prefixed).
- Servis katmanında ayrıca tenant guard (kuşak + kemer). super_admin bypass yalnız loglu bağlamda.

### 1.4 İki katmanlı yetki
- Her aksiyon bir capability'ye bağlanır. Efektif yetki = **Entitlement ∩ Grant**, **sunucuda** hesaplanır (token'a gömülmez) — bu kesişim yalnız `tenant_user` için geçerlidir. **`tenant_admin` grant'tan muaftır:** firmasının sahip olduğu tüm entitlement'lara otomatik sahiptir (2026-07 kararı, `AbilityService`).
- **Üç katman gizleme aynı yetkiyi uygular:** UI (menü/buton render), route guard, API. Yetkisiz öğe UI'da hiç görünmez; API reddeder (son söz API).
- İç-özellik entitlement'ı kapalıysa ilgili capability hiç verilemez ve UI'da hiç görünmez.

#### 1.4.1 Üçüncü kapı — modül durumu (`tenant_module.durum`)

Entitlement ∩ Grant kesişiminin **üstünde**, firmanın o modüldeki durumu uygulanır. Kapı tek yerdedir: **`AbilityService`** (`can`, `getEffectiveCapabilities`, `hasModul`). `RequireCapGuard` ve modül hub'ı bunun üzerinden geçtiği için endpoint'lere ayrı kontrol serpilmez.

| `tenant_module.durum` | Davranış |
|---|---|
| `aktif` (veya **satır yok**) | Kısıt yok — kapı entitlement'tır. Satırın yokluğu bir kısıtlama beyanı değildir. |
| `donduruldu` | **Salt-okunur.** Okuma capability'leri geçer, **yazma capability'leri 403**. Kullanıcı hub'ı ve okuma sayfalarını görür; yazma butonları UI'da hiç basılmaz. |
| `gizli` / `silindi` | **Tam kapalı.** Modülün hiçbir capability'si geçmez; capability'ler `/me/abilities` listesinden **düşürülür** → modül sidebar'da hiç görünmez, hub 403 verir. |

**Okuma/yazma ayrımı** `@kodbox/capability`de tek yerde durur (`yazmaCapabilityMi`) — API ve web aynı kuralı kullanır, drift olmaz:
- **Okuma:** `goruntule`, `disari_aktar` (dondurulmuş firma bile kendi verisini dışa aktarabilmelidir — veri taşınabilirliği).
- **Yazma:** `olustur`, `duzenle`, `sil`, `yonet`, `istek` — ve **listede olmayan her aksiyon** (fail-closed: yeni bir aksiyon eklendiğinde varsayılan olarak kısıtlı tarafta kalır).

`tenant_admin` grant'tan muaftır ama **modül durumundan muaf DEĞİLDİR**: dondurulmuş modülde o da yazamaz.

UI tarafı: `/me/abilities` yanıtı `dondurulmusModuller: string[]` taşır; `useAbility().can/gorunur` bu modüllerin yazma capability'lerini gizler. Bu bir güvenlik katmanı değil, **tutarlılık** katmanıdır — son söz yine API'dedir (403).

> **Açık soru (karar verilmedi):** Misafir yüzeyi (`PublicQrController` gibi public route'lar) yetki katmanından geçmez; dondurulmuş/gizli bir firmanın **public menüsünün** müşterilere servis edilmeye devam edip etmeyeceği ayrı bir ürün kararıdır. Bugünkü davranış: servis edilmeye **devam eder**.

### 1.5 Realtime
- Modül, yaydığı event tiplerini manifest'te ilan eder.
- Olaylar **yalnız ilgili firmanın odasına** yayılır (tenant izolasyonu realtime'da da). İstemcinin bildirdiği firma kimliğine güvenilmez; oda token'daki `tenant_id`'den.
- Frontend: sayfa mount'ta abone, unmount'ta temizle; olay → TanStack Query cache senk.

### 1.6 Cross-module kapı (public interface)
- Modüller birbirine **yalnız ilan edilen kapıdan** dokunur; iç detay gizli kalır. Kapı sabit kaldıkça iç serbestçe değişir.
- Başka modülün verisine ihtiyaç → yalnız onun kapısını çağır (iç fonksiyon/tabloya bağımlı olma).

### 1.7 Loglama & soft delete
- Her ekleme/değiştirme/silme + hassas erişim `audit_log`'a (append-only) yazılır.
- Kayıtlarda `created_by/updated_by/created_at/updated_at` denormalize kolonları dolar.
- Silinebilir kayıtlar **soft delete** (`deleted_at`); hard delete yalnız 30 gün çöp kutusu job'ı.

### 1.8 Dosya/medya
- Görünürlük modüle göre (manifest): public (örn. QR ürün görseli, misafire açık) veya private (imzalı/süreli URL / proxy). Firma izolasyonu her iki modelde korunur (Firma A, Firma B dosyasına erişemez).

### 1.9 Şifreleme (PII — SECURITY.md §13 kanonik)
- Modül, şifrelenecek gerçek PII alanlarını manifest `hassasAlanlar: HassasAlan[]` ile ilan eder
  (`{tablo, kolonSifreli, kolonHmac?}`). İşlevsel/aranan alanlar (menü, duyuru metni) şifrelenmez.
- **Bu ilan dekoratif DEĞİLDİR:** boot'ta `information_schema`'ya karşı doğrulanır (kolon var mı,
  `text` mi, `_sifreli`/`_hmac` konvansiyonuna uyuyor mu). İhlal → uygulama açılmaz (fail-fast,
  hub kuralıyla aynı disiplin). "Telefon şifreli" deyip kolonu yanlış adlandırmak/oluşturmamak,
  prod'da bir PII sızıntısıyla değil boot'ta bir hatayla öğrenilir.
- **Şifreleme ŞEFFAF DEĞİLDİR:** modülün servisi `CryptoService.sifrele(tenantId, {tablo, kolon,
  satirId}, duzMetin)` / `.coz(...)`'ü **açıkça** çağırır. Prisma extension'ına gömülmedi çünkü
  rastgele IV'li AES-GCM ile şifreli kolonda `where` eşitliği ve `orderBy` çalışmaz (sessizce
  bozulur). Eşitlik gereken PII için `CryptoService.hmacHesapla(tenantId, amaç, duzMetin)` → `_hmac`
  blind index.
- **Satır id'si INSERT'ten önce `CryptoService.yeniSatirId()` ile üretilir** (AAD ona bağlı);
  bu id hem `sifrele()`'ye hem `create({data:{id}})`'ye verilir.
- Yeni modül geliştirirken referans implementasyon: ilk PII-şifreleyen modül (Randevu). Tüm kural
  ve gerekçe SECURITY.md §13'te.

### 1.10 Tasarım & frontend
- Tüm panel ekranları **DESIGN.md** token'larını kullanır (renk/font **uydurma** — CLAUDE.md). Misafir yüzeyleri Katman 2 (tenant-branded).
- Her sayfa **FRONTEND.md** standart iskeletini izler (PageHeader + aksiyon + veri alanı + loading/empty/error + realtime).

### 1.11 Migration disiplini
- Timestamp-prefixed, tek global sıra. **deprecate-then-delete** (aynı release'te manifest'ten kaldırıp drop etmek yasak). Yeni tablo → fail-closed RLS politikası aynı migration'da.

### 1.12 Test (dışa dönük davranış)
- Yalnız kapı + API sözleşmesi üzerinden test (iç implementasyona bağlanma). En az: yetki kararı, tenant izolasyonu, realtime izolasyonu, (varsa) misafir yüzey kapalı/açık davranışı.

### 1.13 Modül yüzey adlandırması (kanonik — tek kaynak)
Bir modülün katmanlara göre **farklı** string'i olur; bunlar karıştırılmamalıdır. Modül `id` kısa ve tekildir; diğer yüzeyler ondan türer ama birebir aynı olmak zorunda değildir.

| Yüzey | Kural | QR örneği | Duyuru örneği | Müşteri Bulma örneği |
|---|---|---|---|---|
| `id` (manifest) | kısa, tekil, `^[a-z][a-z0-9_]*$` — **tire yasak** (bkz. altındaki kutu) | `qr` | `duyuru` | `musteri_bulma` |
| Klasör | `modules/<id>` veya açıklayıcı, **kebab-case serbest** | `modules/qr-menu` | `modules/duyuru` | `modules/musteri-bulma` |
| Panel route öneki | Türkçe slug, **kebab-case serbest** | `/qr-menu` | `/duyurular` | `/musteri-bulma` |
| Ana sayfa (hub, §1.18) | panel route önekinin **kökü**; grup modülde zorunlu | `/qr-menu` | (muaf — tek sayfa) | `/musteri-bulma` |
| **API öneki** | `/api/v1/<api-öneki>`, **kebab-case serbest** | `/qr` | `/duyurular` | `/musteri-bulma` |
| Misafir yol öneki | manifest `misafirYuzey.yolOneki` | `/menu` | (yok) | (yok) |
| Capability öneki | `<id>.` | `qr.*` | `duyuru.*` | `musteri_bulma.*` |

> Diğer belgeler (BACKEND §5.5, FRONTEND §3.1, prd.md URL tablosu) bu eşlemeye işaret eder. Panel route'u API path'i sanma: API her zaman `/api/v1/<api-öneki>/...`.

> ⚠️ **Capability karakter kısıtı (kritik — 2026-07 gerçek hata):** `id` **ve** capability'nin
> `<kaynak>`/`<aksiyon>` segmentleri `firmalar.zod.ts` → `CAPABILITY_PATTERN`
> (`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*(\.\*)?$`) ile doğrulanır — her segment yalnız
> **küçük harf, rakam, alt çizgi**; **TİRE YASAK**. Çok kelimeli bir id/kaynak/aksiyon
> gerekiyorsa alt çizgi kullan: `musteri_bulma`, `disari_aktar` (❌ `musteri-bulma`,
> `disari-aktar`). Bu kural yalnız `id` **ve capability string'lerine** uygulanır — **klasör
> adı, panel route'u ve API öneki kebab-case (tireli) kalabilir**, `id`'den kasıtlı olarak
> farklıdır (bu tablonun amacı zaten budur). İhlal edilirse hata geç ortaya çıkar: manifest'te
> ve typecheck'te sorunsuz görünür, yalnız `PUT /firmalar/:id/entitlements` veya
> `PUT /moduller/:id/ayarlar` çağrıldığında **422** ile patlar (ilk kez o capability bir
> firmaya/platforma yazılmaya çalışıldığında). Yeni modül eklerken id'yi seçer seçmez bu kutuyu
> kontrol et.

### 1.14 Modül Özeti (platform sağlayıcı)

`/admin/moduller/[modulId]` detay ekranı, bir modülün manifest'ini (kimlik, capability, tablo) değil, **operasyonel verisini** gösterir: "şu ne kadar oldu" (istatistik) ve "nerede ne oldu" (son hareket). Bu veri modülden modüle tamamen farklıdır — bu yüzden **tek bir standart sözleşme** ile self-register edilir; core hiçbir modülü isimle bilmez (cross-module gate deseninin — §1.6 — birebir aynısı: injection token + self-register).

**Sözleşme** (`@kodbox/module-contract`):
```ts
interface ModulOzetIstatistik {
  etiket: string;                          // "Bugünkü garson çağrısı"
  deger: number | string;
  ikon?: string;                            // lucide adı
  sinyal?: "notr" | "iyi" | "uyari";       // semantic renk sinyali
}
interface ModulOzetHareket {
  zaman: string;                            // ISO
  baslik: string;                           // "Masa 5 garson çağırdı"
  aciklama?: string;
  firma?: string;                           // "nerede" — platform görünümü
}
interface ModulOzetDto {
  istatistikler: ModulOzetIstatistik[];
  sonHareketler: ModulOzetHareket[];
  tablolar?: ModulTablo[];                  // ops. — satırlı döküm (bkz. altındaki tip)
}
interface ModulOzetProvider {
  readonly modulId: string;                 // manifest id ile birebir
  ozet(): Promise<ModulOzetDto>;
}
```

**`ModulTablo` (§1.14 + §1.16 ortak tipi — 1.9'da eklendi).** Etiket-değer kartı bazı soruları
cevaplayamaz: "hangi firma ne kadar harcadı" bir sayı değil, bir **listedir**. Bunu istatistik
kartlarına top-N olarak sıkıştırmak (ya da modüle özel ekran yazmak) yerine tek jenerik tip:

```ts
interface ModulTabloKolon {
  key: string;                              // satır nesnesindeki anahtar
  ad: string;                               // "Firma"
  tip?: "metin" | "sayi" | "para" | "tarih";  // varsayılan "metin"; "sayi"/"para" sağa yaslanır
  paraBirimi?: string;                      // tip="para" için ISO kod ("USD") — sabit değil,
                                            // sağlayıcı ne ile faturalıyorsa o
}
interface ModulTablo {
  baslik: string;                           // "Firma Başına Ücretli Mesaj (bu ay)"
  kolonlar: ModulTabloKolon[];
  satirlar: Record<string, string | number | null>[];
  toplam?: Record<string, string | number | null>;  // ops. — tabloda kalın "Toplam" satırı
  bosMesaj?: string;                        // ops. — satır yoksa gösterilecek metin
}
```

**Kurallar:** Tablo **salt-okunur bir dökümdür** — sıralama/filtre/sayfalama core'da yoktur;
sağlayıcı zaten sıralanmış ve **makul boyutta** (öneri ≤50 satır) döner, kırptıysa `baslik`'te
belirtir (§1.17'nin "sessiz kırpma yok" disiplini). Para değerleri **tamsayı minor birimde
saklanır** (kuruş/cent) ama tabloya **biçimlenmiş** gelir; kayan noktalı para hiçbir katmanda
tutulmaz.

**Kurallar:**
- Her modül isterse kendi `<modul>.ozet.ts` dosyasında bir `ModulOzetProvider` sağlar (`@Injectable`), kendi `*.module.ts`'inde `providers`+`exports`'a ekler.
- Platform katmanı (`core/platform/moduller`) modülün Nest modülünü import eder, sağlayıcıyı `MODUL_OZET_PROVIDERS` token'ı altında toplar (bkz. `moduller.module.ts`, `modul-ozet.service.ts`). **Yeni modül eklerken bu üç satır dışında hiçbir core dosyası değişmez.**
- Sorgular **agrege ve salt-okunur**; sistem geneli (platform) görünümü olduğundan `prisma.admin` (RLS bypass) ile okunur — tenant'a özel mutasyon yapılmaz.
- Platform bypass okuması olduğundan her çağrı **audit_log**'a yazılır (`core.modul.ozet_goruntule`, `tenantId: null`, `isRlsBypass: true` — §1.3 ile aynı disiplin).
- Sağlayıcı yoksa (henüz `ozet()` yazılmamış modül) detay ekranı boş özet + "bu modül henüz platform özeti sağlamıyor" EmptyState'i gösterir; hata değildir.

> Bu sözleşme yalnız **platform (super_admin)** görünümü içindir. Tenant'a özel "modül nabzı" (FRONTEND §6.D) ayrı bir konudur ve bu sözleşmeyi kullanmaz.

### 1.15 Modül Ayarları (firma bazlı — "Modül Ayar Şeması")

`/admin/firmalar/[firmaId]/moduller/[modulId]` ekranı, super_admin'in **o firmaya özel**
modül ayar/limitlerini düzenlediği yerdir (örn. "QR modülünde en fazla 10 ürün"). Bu,
§1.14'teki platform özetinden **farklıdır** — burada firma-bazlı, yazılabilir konfigürasyon
söz konusudur.

**Jenerik depolama, jenerik form:** Yeni bir modül yeni bir ayar eklerken migration/şema
gerekmez. Modül, ayarlarını manifestinde **veri olarak** ilan eder; admin formu bu ilandan
otomatik üretilir; değerler tek bir jenerik kolonda saklanır.

Sözleşme (`@kodbox/module-contract`):
```ts
interface ModulAyarAlani {
  key: string;                         // "urunLimiti" — ayarlar objesindeki anahtar
  ad: string;                          // "Ürün Limiti" — görünen ad
  tip: "sayi" | "switch" | "metin";
  varsayilan: number | boolean | string | null;   // örn. sayı için null = sınırsız
  aciklama?: string;
  min?: number; max?: number;          // tip="sayi" için
}
// ModuleManifest'e opsiyonel alan:
ayarSemasi?: ModulAyarAlani[];
```

**Kurallar:**
- Değerler `tenant_module.ayarlar` (jsonb, nullable) kolonunda, firma+modül başına
  saklanır. Yeni tablo/RLS gerekmez — `tenant_module`'ün mevcut fail-closed RLS'i
  (§1.3) aynen geçerlidir.
- Admin uçları (`GET`/`PUT /firmalar/:id/moduller/:mid/ayarlar`) platform katmanındadır;
  **semantik doğrulama** (tip, min/max, bilinmeyen key reddi) manifest `ayarSemasi`'na göre
  sunucuda yapılır — jsonb'nin gevşekliği yalnız kablo seviyesindedir.
- `PUT` yalnız `ayarlar` + `updatedAt`'ı günceller; `durum`'a (aktif/donduruldu/gizli/silindi)
  **dokunmaz** — entitlement/kaldırma akışından (§1.15 farklı, bağımsız) izole kalır.
- **Enforcement modülün kendi sorumluluğudur:** core yalnız depolar ve formu üretir; "limit
  doldu mu" kararını yalnız o modülün kendi servisi verebilir (yalnız o, kendi sayımını
  bilir). Modül, kendi yazma işleminden önce `tenant_module.ayarlar`'dan ilgili değeri okur
  ve iş kuralını uygular (örn. `qr-menu.service.ts` → `olusturUrun`, ürün sayımı + limit
  karşılaştırması, `forbidden(...)` ile reddeder — kullanıcı-limiti reddiyle aynı desen).
- Ayar şeması boş/tanımsız modülde (`ayarSemasi` yok) admin ekranı "Bu modülün ayarı yok"
  gösterir; hata değildir.
- Değişiklikler **audit_log**'a yazılır (`core.firma.modul_ayar_guncelle`,
  `tenantId: null`, `isRlsBypass: true`).

### 1.16 Modül İşlem Günlüğü & Raporları

`/admin/firmalar/[firmaId]/moduller/[modulId]` ekranı **üç sekme**dir: **Ayarlar** (§1.15),
**Kullanım & Rapor**, **İşlem Günlüğü**. Son ikisi, modülün "o firmada ne kadar kullanıldığı"
ve "kim ne zaman ne yaptı" sorularına cevap verir.

**Kilit ilke — jenerik taban, opsiyonel domain KPI:**
- **İşlem günlüğü** ve **zaman-bazlı rapor** (günlük/aylık/yıllık) `audit_log`'tan
  `action LIKE '<modul>.%'` + `tenant_id` filtresiyle **JENERİKTİR**. Modül başına **hiçbir
  ek kod gerekmez** — modül, checklist §2.6'nın zaten zorunlu kıldığı gibi her
  ekleme/değiştirme/silmeyi `<modül>.<kaynak>.<aksiyon>` formatında audit'e yazdığı sürece
  bu sekmeler otomatik dolar. Yeni modül eklendiğinde bu iş bedavadır.
- **Domain KPI** ("aktif ürün sayısı", "toplam masa" gibi o modülün kendine özgü
  güncel-durum göstergeleri) **opsiyoneldir** ve `ModulRaporProvider` sözleşmesiyle sağlanır
  — `ModulOzetProvider`in (§1.14, platform geneli) **firma-ölçekli ikizi**:

```ts
interface ModulRaporKpi {
  etiket: string; deger: number | string; ikon?: string;
  sinyal?: "notr" | "iyi" | "uyari";
}
interface ModulRaporProvider {
  readonly modulId: string;
  /** O firmanın güncel-durum domain KPI'ları (tenant'a filtreli, salt-okunur). */
  firmaKpi(tenantId: string): Promise<ModulRaporKpi[]>;
  /** Ops. (1.9) — o firmaya ait satırlı döküm (§1.14'teki `ModulTablo` ile aynı tip).
   *  Örn. "aya göre ücretli mesaj adedi ve tutarı". Uygulamayan modülde sekme yalnız
   *  KPI kartlarını gösterir; hata değildir. */
  firmaTablolar?(tenantId: string): Promise<ModulTablo[]>;
}
```

**Kurallar:**
- Sağlayıcı, cross-module gate deseniyle aynı yaklaşımla (`MODUL_RAPOR_PROVIDERS` token'ı,
  platform katmanı ilgili modülü import eder) toplanır; core hiçbir modülü isimle bilmez.
  Bkz. `firma-modul-rapor.service.ts`, `firmalar.tokens.ts`.
- Sağlayıcısı olmayan modülde "Kullanım & Rapor" sekmesinin KPI kısmı boş kalır (hata değil);
  zaman-bazlı rapor + işlem günlüğü yine de çalışır (jenerik oldukları için).
- Zaman-bazlı rapor **sıfır-dolgulu sürekli seri** döner (Postgres `generate_series` ile
  boş dönemler de gösterilir) — mini grafik kesintisiz olsun diye.
- Platform bypass okuması olduğundan KPI görüntüleme **audit_log**'a yazılır
  (`core.firma.modul_rapor_goruntule`, `tenantId: null`, `isRlsBypass: true` — §1.3 disiplini).
  İşlem günlüğü/zaman-bazlı rapor salt-okunur sorgu olduğundan ayrıca loglanmaz.
- İşlem günlüğünde aktör adları (`actorUserId` → `user.ad`) tek ek sorguda çözülür (N+1 önlenir).

> Bu bölüm de yalnız **platform (super_admin)** görünümü içindir; tenant'a özel kullanım
> raporu (varsa) ayrı bir konudur ve bu sözleşmeyi kullanmaz.

### 1.17 Modül Platform Ayarları & Kota (platform ikizi)

`/admin/moduller/[modulId]` ekranına — Modül Özeti'nin (§1.14) yanına — bir **Ayarlar**
sekmesi eklenir. Bu, §1.15'teki **firma-bazlı** ayar/limit şemasının **platform (ana)
ikizidir**: super_admin burada bir modülün genelini/tavanını belirler (örn. "QR modülü en
fazla 3 firmaya verilebilir" gibi bir switch/sayı ayarı, ya da "sistemde toplam en fazla N
ürün" gibi bir kota). Aynı jenerik-depolama/jenerik-form ilkesi geçerlidir: yeni bir platform
ayarı/kotası eklemek **migration/şema gerektirmez** — modül bunu manifestinde veri olarak
ilan eder, form otomatik üretilir.

**İki alt-kavram, tek sözleşme ailesi:**

- **Platform ayarı** (`platformAyarSemasi`) — §1.15'teki `ModulAyarAlani` tipiyle **birebir
  aynı şekil**; kota-olmayan genel ayarlar içindir (switch/sayı/metin). Değerler `module.ayarlar`
  (jsonb, global — RLS yok) kolonunda saklanır.
- **Kota** (`kotaSemasi`) — sayısal bir üst sınır tanımı; hem platform hem firma seviyesinde
  **aynı anahtar** üzerinden set edilebilir. **Efektif limit = min(firma, platform)**, `null`
  = sınırsız — firma değeri platform tavanını **hiçbir zaman aşamaz**.

```ts
interface ModulKotaTanimi {
  key: string;                              // "aylikUrunEkleme" — ayarlar objesindeki anahtar
  ad: string;                               // "Aylık Ürün Ekleme" — görünen ad
  pencere: "aylik" | "yillik" | "toplam";   // takvim-bazlı: bu ay / bu yıl / penceresiz
  kaynak: "sayac" | "mevcut";
  // "sayac"  → audit_log'ta bu `action`'ın pencere içi sayımı (§1.16 deseninin tekrar kullanımı)
  // "mevcut" → modülün canlı satır sayısı (stok kotası; core tabloyu bilmez, modül
  //            KotaService'e callback ile sayımı verir — §1.6 cross-module gizleme)
  action?: string;                          // kaynak="sayac" için sayılacak audit action
  aciklama?: string;
  uyariEsigi?: number;                      // 0..1 — kullanım/limit bunu geçince bilgi uyarısı
}
// ModuleManifest'e opsiyonel alanlar:
platformAyarSemasi?: ModulAyarAlani[];      // §1.15 ModulAyarAlani ile aynı tip
kotaSemasi?: ModulKotaTanimi[];
```

**Kilit ilke — kota limit değeri, ayar değeriyle AYNI düz isim alanında saklanır:** Her kota,
hem platform (`module.ayarlar`) hem firma (`tenant_module.ayarlar`) tarafında kendi `key`'i ile
**tip="sayi" bir ayar alanıymış gibi** ele alınır (min=0 sentezlenir) — ayrı bir "kotalar"
alt-nesnesi **yoktur**. Bu sayede §1.15'in mevcut depolama/doğrulama/UI altyapısı **hiç
değiştirilmeden** kota alanlarını da taşır; firma tarafındaki Ayarlar sekmesi (§1.15) kota
alanlarını da otomatik gösterir (pencere/kaynak etiketiyle).

**Kurallar:**

- Takvim penceresi: `aylik` = içinde bulunulan takvim ayı (`date_trunc('month', now())`),
  `yillik` = içinde bulunulan takvim yılı, `toplam` = penceresiz (tüm zaman). Ay/yıl başında
  sayaç otomatik sıfırlanır — ayrı bir reset job'ı gerekmez.
- Admin uçları (`GET`/`PUT /moduller/:id/ayarlar`, `GET /moduller/:id/kota-durum`) platform
  katmanındadır; semantik doğrulama (tip, min/max, bilinmeyen key reddi) manifest'e göre
  sunucuda yapılır — §1.15 ile birebir aynı desen (`ModulAyarService`, `FirmalarService`'in
  platform ikizi).
- **Enforcement modülün kendi sorumluluğudur** — core yalnız depolar, formu üretir ve
  hesaplamayı sağlar. Modül, yazma işleminden **önce** paylaşılan `KotaService`'i çağırır:
  `kotaKontrolVeUyar(tenantId, modulId, kotaKey, mevcutSayim?)`. `kaynak="mevcut"` kotalarda
  `mevcutSayim` callback'i **zorunludur** (core modülün tablosunu bilmez).
- **Sistem Uyarıları entegrasyonu:** Kota dolduğunda (`kullanim >= limit`) `KotaService`
  `AlertsService.raise({severity:"uyari", kaynak: modulId, ...})` çağırır — `/admin` panosundaki
  **Sistem Uyarıları** kartına anlık düşer (realtime `sistem.uyarisi`, `platform` odası) ve
  (aktifse) e-posta/Telegram'a gider. `uyariEsigi` aşılan ama dolmayan durumda `severity:"info"`
  uyarısı üretilir (fırlatmaz, yalnız bildirir).
- Platform ayar yazmaları **audit_log**'a `core.modul.platform_ayar_guncelle`
  (`tenantId: null`, `isRlsBypass: true`) ile düşer — §1.15 disiplini.
- Şeması boş modülde (`platformAyarSemasi`/`kotaSemasi` yok) Ayarlar sekmesi "Bu modülün
  platform ayarı yok" EmptyState gösterir; hata değildir.

> `KotaService` (`core/kota/`) `@Global`'dir — `AlertsService` gibi modül servislerine
> import'suz enjekte edilir. `kotaDurumPlatform(modulId)` sistem geneli (tüm firmalar
> toplamı) görünümü döner — `kaynak="mevcut"` kotalarda toplam sayım YOKTUR (core modülün
> tablosunu bilmediğinden), yalnız platform tavanı gösterilir.

### 1.18 Modül Ana Sayfası (Hub) & Nabız

Bir modüle **yalnız sidebar'dan** girilip doğrudan bir alt sayfaya düşmek yanlıştır:
kullanıcı modülün bütününü hiç görmez. Her **grup** modülünün (sidebar'da >1 sayfa) bir
**ana sayfası (hub)** vardır — panel route önekinin kökü (örn. `/qr-menu`,
`/musteri-bulma`). Hub iki şey yapar:

1. **Modülün nabzı** — o firmadaki güncel durum (istatistik kartları), tek istekte.
2. **Alt sayfalara kapı** — kısayol kartları.

Böylece navigasyon **iki yönlüdür**: kullanıcı modüle sidebar'dan da hub'dan da girer.

**Sidebar tıklama semantiği (kanonik):** Grup başlığı bir **link**'tir — tıklanınca hem
modülün hub'ına gider **hem** grubu açar. Chevron **ayrı bir düğmedir** (`aria-expanded`)
— yalnız açar/kapatır, navigasyon yapmaz. Bunlar bilinçli olarak iki ayrı kontroldür: tek
bir elemente hem "her zaman git" hem "her zaman aç/kapa" semantiğini yüklemek klavye ve
ekran okuyucu için belirsizdir (link mi düğme mi?). Hub, `sidebar.sayfalar` içinde **ayrı
bir "Genel Bakış" satırı olarak tekrarlanmaz** — başlığın kendisidir.

**Geri dönüş ve kardeş geçiş (zorunlu — 2026-07 gerçek eksik):** Hub'a giden yol tek
başına yetmez; kullanıcı alt sayfaya indiğinde **çıkış yolu görmeli**. Kural:

- Hub'ı olan bir modülün **her alt sayfası** `PageHeader`'a `geri` verir ve
  **hiyerarşik üstüne** döner (alt sayfa → hub, detay → kendi listesi).
- `geri` bir **yol** alır, `router.back()` **kullanılmaz**: tarayıcı geçmişi kullanıcının
  nereden geldiğine bağlıdır (harici linkten gelmiş olabilir), hiyerarşi ise
  deterministiktir ve her zaman aynı yeri gösterir.
- Alt sayfanın **kardeşine** birincil bir geçiş varsa `PageHeader.aksiyon`'da **kalıcı**
  durur (Geçmiş → [Yeni Arama], Yeni Arama → [Geçmiş]). Kalıcı = yalnız boş durumda
  değil: Müşteri Bulma'da "Yeni Arama" yalnız `DataTable`'ın `emptyAksiyon`'undaydı, ilk
  aramadan sonra kaybolup kullanıcıyı sidebar'a mecbur bırakıyordu.
- Geri düğmesi `PageHeader`'ın **kendi prop'udur**, `aksiyon` slotuna elle gömülmez —
  desen bileşende yaşar, her sayfada aynı görünür ve unutulamaz.

**Muafiyet:** Alt sayfası olmayan **tek sayfalık** modüller (`sidebar.tip: "link"`, örn.
Duyurular) hub'dan **muaftır** — tek sayfa zaten kendi hub'ıdır; sidebar'da düz link
kalır ve `/duyurular` doğrudan liste sayfasıdır. Kural yalnız grup modülleri bağlar.

**Manifest alanı:**
```ts
// ModuleSidebar'a eklenen alan:
anaSayfa?: string;   // örn. "/qr-menu" — tip="grup" ise ZORUNLU
```
Hub yolu `sayfalar[]`'dan **türetilmez** (türetme güvenli değil: bir modülde kök yol
listede hiç olmayabilir, başka bir modülde `sayfalar[0]` kök yol ama hub olmayabilir).
Bu yüzden **açıkça ilan edilir** ve **boot'ta doğrulanır**
(`ModulesRegistryService.validateManifests`, fail-fast):
- `tip="grup"` ama `anaSayfa` yok → uygulama açılışta hata verir.
- `anaSayfa` aynı zamanda `sayfalar[]` içinde de var → hata (sidebar'da aktif vurgu
  çakışırdı: hem başlık hem alt satır aynı yolu gösterir).

Bu, §1.13'teki tire/alt-çizgi hatasının doğurduğu tuzağın (manifest'te sorunsuz görünür,
yalnız kullanımda patlar) tekrarını önlemek içindir.

**Nabız sözleşmesi** (`@kodbox/module-contract`) — §1.14/§1.16'nın **tenant ölçekli üçüncü
ikizi**:
```ts
interface ModulNabizIstatistik {
  etiket: string;                          // "Bugün Garson Çağrısı"
  deger: number | string;
  ikon?: string;                            // lucide adı
  sinyal?: "notr" | "iyi" | "uyari";
  capability?: string;                      // kart bazlı ince gizleme (§1.4)
  icOzellik?: string;
}
interface ModulNabizHareket {               // ops. — "bugünün randevuları" gibi
  zaman: string; baslik: string; aciklama?: string; yol?: string;
}
interface ModulNabizDto {
  istatistikler: ModulNabizIstatistik[];
  sonHareketler?: ModulNabizHareket[];
}
interface ModulNabizProvider {
  readonly modulId: string;                 // manifest id ile birebir
  nabiz(tenantId: string): Promise<ModulNabizDto>;
}
```

**Üç sözleşmenin farkı (karıştırılmamalı):**

| | §1.14 `ModulOzetProvider` | §1.16 `ModulRaporProvider` | §1.18 `ModulNabizProvider` |
|---|---|---|---|
| Kimin ekranı | super_admin | super_admin | **firma kullanıcısı (kendi paneli)** |
| Kapsam | sistem geneli (tüm firmalar) | tek firma | **tek firma (kendi firması)** |
| DB istemcisi | `prisma.admin` (RLS **bypass**) | `prisma.admin` (RLS bypass) | **`prisma.forTenant()` (RLS'li)** |
| Audit | **yazılır** (bypass → §1.3) | **yazılır** (bypass → §1.3) | **yazılmaz** (bypass yok) |
| Beslediği ekran | `/admin/moduller/[id]` | `/admin/firmalar/[fid]/moduller/[mid]` | **`/<modül-route>` (hub)** |

**Kurallar:**
- Sağlayıcı **`prisma.forTenant(tenantId)`** kullanır. **`prisma.admin` bu yolda YASAKTIR** —
  tenant izolasyonu veritabanı katmanında zorlanır, servis filtresine güvenilmez (§1.3
  kuşak+kemer). §1.14/§1.16 bypass'lıydı çünkü onlar platform görünümüdür; bu değil.
- **Audit'e yazılmaz.** §1.14/§1.16'daki loglama zorunluluğu **bypass'tan** doğuyordu
  (§1.3 — "bypass yalnız loglu bağlamda"). Hub, kullanıcının kendi verisini okuduğu sıradan
  bir tenant GET'idir; §1.7 yalnız yazma + hassas erişimi loglatır. Aksi halde her sidebar
  tıklaması `audit_log`'a satır atardı.
- **Yetki:** Uç, modül-seviyesi **kaba kapı** tutar (`AbilityService.hasModul` → Entitlement
  ∩ Grant); yetkisiz ise **403** (fail-closed, boş DTO değil — §1.4: son söz API'nin).
  **Kart bazlı ince gizleme** istemcide `visibleFor()` ile yapılır: `capability`/`icOzellik`
  ilan eden istatistik kartı yetkisizse **DOM'a hiç basılmaz** (iç-özellik kapalıysa örn.
  "Bugün Garson Çağrısı" kartı hiç görünmez). Üç katman (UI + route + API) hub'da da geçerli.
- **Endpoint:** `GET /api/v1/firma/moduller/:modulId/nabiz` — tenant-app namespace'inde.
  ⚠️ `/moduller/:id/...` **platform** (super_admin) yüzeyidir (§1.14); tenant ucu onunla
  aynı prefix'i paylaşamaz.
- Guard yalnız `JwtAuthGuard`'dır — **`@Roles("tenant_admin")` KULLANILMAZ**: `tenant_user`
  da sidebar'ında gördüğü modülün hub'ına girebilmelidir. Kapı rol değil, capability'dir.
- **Kısayollar DTO'da YOKTUR** — manifest `sidebar.sayfalar`'dan türetilir (capability
  filtresi bedavaya gelir; backend'in panel route'larını bilmesine gerek yoktur). Sayfa
  başına opsiyonel `ikon` alanı kısayol kartının ikonunu verir.
- **Sağlayıcısı olmayan modül:** boş DTO döner → hub, EmptyState + kısayollar gösterir;
  **hata değildir** (§1.14 deseni).
- **Frontend jeneriktir:** modül başına hub iskeleti yazılmaz. Route dosyası yalnız
  paylaşılan `ModulNabizSayfasi` bileşenini `modulId` ile render eder. Realtime: manifest'in
  `realtimeEventler` listesinin **tamamına** abone olunur (modüle özel olay adı hub'da
  hardcode edilmez) — herhangi bir olay gelince nabız tazelenir.

### 1.19 Modül Dış API'leri

Bazı modüller entegratöre (firma web sitesi, üçüncü parti sistem) API-key ile korunan bir
**dış API** açar (örn. Randevu'nun Public Randevu API'si, R4). Bu API'lerin **yönetimi**
(anahtar üret/yenile/iptal + origin allowlist), `/admin/firmalar/[firmaId]/moduller/[modulId]`
ekranında jenerik bir **4. sekme** ("API'ler") ile yapılır — §1.16'nın (`ModulRaporProvider`)
**birebir ikizi**: modül API'lerini manifestinde **veri** olarak ilan eder + bir
`ModulApiProvider` sağlar; core render eder, modülü isimle bilmez.

**Kilit ilke — veri modülde kalır:** Core bir API-key/hash/origin **tablosu tutmaz**. Bir
modülün "API-key + origin allowlist" modeli, başka bir modülün yarın ihtiyaç duyacağı
"OAuth client + scope" veya "webhook secret" modeliyle **aynı olmak zorunda değildir** —
core yalnız ortak **davranışı** (durum/üret/yenile/iptal/origin) standartlaştırır, veri
modelini değil. Bu, §1.14/§1.16/§1.17'nin "jenerik depolama" ilkesinden **bilinçli bir
sapmadır**: oralarda değer tipleri (sayı/switch/metin) sonsuz çeşitlilikte değildir ve tek
bir jsonb şemasına sığar; API-key modelleri sığmaz.

**Sözleşme** (`@kodbox/module-contract`):
```ts
interface ModulApiTanimi {
  id: string;                 // modül içinde benzersiz, örn. "public"
  ad: string;                 // "Public Randevu API"
  aciklama?: string;
  capability?: string;        // gerekli iç-özellik/entitlement, örn. "randevu.public_api.*"
  originDestekli?: boolean;   // origin allowlist editörü gösterilsin mi
  dokumanUrl?: string;        // (ops.) OpenAPI/entegratör dokümanı
}
// ModuleManifest'e opsiyonel alan:
firmaModulApiler?: ModulApiTanimi[];

interface ModulApiKeyDurum {
  apiId: string;
  durum: "yok" | "aktif" | "iptal";
  maskeliAnahtar?: string | null;   // ham anahtar ASLA burada dönmez
  izinliOriginler?: string[];
  createdAt?: string | null;
  revokedAt?: string | null;
  sonKullanim?: string | null;        // (ops.) yönetişim — ileride rotasyon/expiry kapısı
  sonKullanmaTarihi?: string | null;
}
interface ModulApiProvider {
  readonly modulId: string;                 // manifest id ile birebir
  durum(tenantId: string, apiId: string): Promise<ModulApiKeyDurum>;
  uret(tenantId: string, apiId: string, actor: {userId: string}, ip: string | null): Promise<{apiKey: string}>;
  yenile(tenantId: string, apiId: string, actor: {userId: string}, ip: string | null): Promise<{apiKey: string}>;
  iptal(tenantId: string, apiId: string, actor: {userId: string}, ip: string | null): Promise<void>;
  originlerGuncelle(tenantId: string, apiId: string, izinliOriginler: string[], actor: {userId: string}, ip: string | null): Promise<void>;
}
```

**Kurallar:**
- Sağlayıcı, cross-module gate deseniyle aynı yaklaşımla (`MODUL_API_PROVIDERS` token'ı,
  `FirmalarModule` ilgili modülü import edip factory'nin `inject` listesine ekler) toplanır
  — `MODUL_RAPOR_PROVIDERS` ile birebir aynı desen. Bkz. `firma-modul-api.service.ts`.
- Admin uçları (`GET`/`POST`/`DELETE`/`PUT /firmalar/:id/moduller/:mid/api/*`) platform
  katmanındadır (`FirmaModulApiService`); origin regex + `.max(20)` doğrulaması core DTO'da
  (kablo seviyesi, modülden bağımsız).
- **Audit ayrımı (çift kayıt önlenir):** `durum`/liste okuması SALT-OKUNUR bir `prisma.admin`
  bypass okumasıdır → core burada bypass audit'i yazar (`firmaModulKpi` ile aynı desen, §1.3
  disiplini). `uret`/`yenile`/`iptal`/`originlerGuncelle` birer YAZMADIR — bunların audit'ini
  **modülün kendi servisi** yazar (`<modül>.<kaynak>.<aksiyon>` formatında — checklist §2.6'nın
  zaten var olan genel kuralı); core burada **tekrar loglamaz**.
- Manifest API ilan etmiyorsa (`firmaModulApiler` yok/boş) "API'ler" sekmesi **hiç
  render edilmez** — hata değil, sessiz atlama (çoğu modülün varsayılan durumu).
- Manifest ilan ediyor ama provider bağlanmamışsa (kurulum hatası) core 404 döner
  ("Bu modül için API sağlayıcı tanımlı değil") — sessizce boş dönmez, fail-fast.
- Ham anahtar yalnız `uret`/`yenile` dönüşünde, **bir kez** görünür; frontend'de
  kopyala-ve-kapat dialoğuyla gösterilir, ikinci kez asla.
- **Opsiyonel ortak kripto kiti** (`core/api-key/api-key.util.ts`, tablo değil — saf
  fonksiyonlar): `uretHamKey`/`hashle`/`dogrula`/`maskele`. Yeni modüller için **önerilen**
  yoldur (güvenlik invariant'ı tek yerde durur); zorunlu değildir. Randevu bu kite
  geçirilmedi — mevcut, test edilmiş kriptosu korundu (migrasyon riski = 0).
- Bot-koruma katmanları (Turnstile/rate-limit/origin-guard) bu sözleşmenin **dışındadır**
  — modülün kendi public guard'larında kalır (randevu'da `public/` guard'ları, R4).

### 1.20 Modül Dış Bağlantıları

Bazı modüller çalışabilmek için firmayı **harici bir sağlayıcıdaki bir kaynağa** bağlamak
zorundadır: Sohbet'te bir **WhatsApp numarası**, yarın bir Instagram hesabı, bir Telegram botu,
bir e-posta gönderim alanı. Bu bağlama işi **süper admin** tarafından
`/admin/firmalar/[firmaId]/moduller/[modulId]` ekranında yapılır — firmadan teknik bir adım
beklenmez.

**Neden §1.15 yetmiyor:** `ayarSemasi` statik alanlar üretir (`sayi`/`switch`/`metin`). Bağlantı
ise iki aşamalıdır ve ikinci aşama **canlıdır**:

1. **Kimlik kaynağı** seçilir — "kimin hesabı": platformun (KodBox'ın) hesabı mı, firmanın kendi
   hesabı mı. Firmanın kendi hesabıysa süper admin o hesabın kimlik alanlarını girer.
2. **Seçenek** seçilir — o kimlikle sağlayıcıdan **o an çekilen** listeden (örn. hesaba bağlı
   telefon numaraları) biri işaretlenir.

Statik bir şema bunu ifade edemez; core'a `modulId === "sohbet"` bloğu koymak ise §1.1'i kırar
(bu, §1.19'un doğuşundaki hatanın birebir aynısıdır — orada da `/admin/moduller/[modulId]` içinde
hardcode `modulId === 'randevu'` bloğu vardı ve sözleşme değildi).

**Kilit ilke — veri modülde kalır (§1.19 ile aynı gerekçe):** Core bir "bağlantı/kimlik" tablosu
**tutmaz**. Bir modülün "access token + phone_number_id" modeli, başka bir modülün yarın ihtiyaç
duyacağı "OAuth refresh token + scope" veya "SMTP kimliği" modeliyle aynı olmak zorunda değildir.
Core yalnız ortak **davranışı** (kaynak seç → listele → bağla → kaldır → durum) standartlaştırır.

**Sözleşme** (`@kodbox/module-contract`):
```ts
/** Kimlik kaynağı — "kimin hesabı". */
interface ModulBaglantiKimlikAlani {
  key: string; ad: string;
  tip: "metin" | "sifre";      // "sifre" → maskeli girilir ve YANITTA ASLA geri dönmez
  zorunlu?: boolean; aciklama?: string;
}
interface ModulBaglantiKaynagi {
  id: string;                  // "platform" | "firma"
  ad: string;                  // "KodBox Hesabı" / "Firmanın Kendi Hesabı"
  aciklama?: string;
  /** Boş/yoksa: platform kimliği kullanılır, süper adminden hiçbir şey istenmez. */
  kimlikAlanlari?: ModulBaglantiKimlikAlani[];
}

/** Sağlayıcıdan CANLI çekilen, seçilebilir kaynak. */
interface ModulBaglantiSecenek {
  deger: string;               // kaydedilecek teknik id
  etiket: string;              // insan-okunur ad
  aciklama?: string;           // yardımcı bilgi (durum/kalite vb.)
  secilebilir: boolean;        // false → listede GÖRÜNÜR ama seçilemez
  secilemezSebep?: string;     // "Başka bir firmaya atanmış" — sessizce gizlemek yanlıştır
}

/** Manifest ilanı. */
interface ModulBaglantiTanimi {
  id: string;                  // modül içinde benzersiz, örn. "whatsapp"
  ad: string;                  // "WhatsApp Numarası"
  aciklama?: string;
  icOzellik?: string;          // kapalıysa bu bağlantı hiç render edilmez (§1.4)
  secimEtiketi?: string;       // "Numara" — seçim kutusunun etiketi
  kaynaklar: ModulBaglantiKaynagi[];
  coklu?: boolean;             // birden çok eşzamanlı bağlantı olabilir mi (varsayılan false)
}
// ModuleManifest'e opsiyonel alan:
firmaModulBaglantilar?: ModulBaglantiTanimi[];

interface ModulBaglantiDurum {
  baglantiId: string;
  kayitId?: string | null;                             // coklu=true ise kaldırma anahtarı
  bagli: boolean;
  kaynakId?: string | null;
  secim?: { deger: string; etiket: string } | null;
  uyari?: string | null;                               // "Sağlayıcı bu kaynağı askıya aldı"
  guncellendiAt?: string | null;
}
interface ModulBaglantiProvider {
  readonly modulId: string;                            // manifest id ile birebir
  durum(tenantId: string, baglantiId: string): Promise<ModulBaglantiDurum[]>;
  /** Canlı liste. `kimlik`, seçilen kaynağın `kimlikAlanlari` değerleridir (yoksa boş nesne). */
  secenekler(tenantId: string, baglantiId: string, kaynakId: string,
             kimlik: Record<string, string>): Promise<ModulBaglantiSecenek[]>;
  bagla(tenantId: string, baglantiId: string, kaynakId: string, secim: string,
        kimlik: Record<string, string>, actor: {userId: string}, ip: string | null): Promise<void>;
  kaldir(tenantId: string, baglantiId: string, kayitId: string,
         actor: {userId: string}, ip: string | null): Promise<void>;
}
```

**Kurallar:**

- Sağlayıcı, §1.19 ile **birebir aynı** desenle toplanır (`MODUL_BAGLANTI_PROVIDERS` token'ı,
  `FirmalarModule` ilgili modülü import edip factory'nin `inject` listesine ekler). Core modülü
  isimle bilmez.
- **Sekme sırası:** Bağlantı ilan eden modülde bu sekme **ilk** sekmedir (Bağlantı · Ayarlar ·
  Kullanım & Rapor · İşlem Günlüğü · API'ler) — bağlantı, diğer her şeyin ön koşuludur; kurulmadan
  ayar/rapor anlamsızdır. İlan etmeyen modülde sekme **hiç render edilmez** ve mevcut sıra
  değişmez (§1.19 deseni: sessiz atlama, hata değil).
- Manifest ilan ediyor ama provider bağlanmamışsa core **404** döner ("Bu modül için bağlantı
  sağlayıcı tanımlı değil") — sessizce boş dönmez, fail-fast (§1.19 ile aynı).
- **Secret hijyeni:** `tip:"sifre"` alanları modülün kendi servisinde `CryptoService` ile şifreli
  saklanır (platform kapsamı için `tenant_dek.tenant_id = NULL` — SECURITY.md §13.2) ve
  `durum`/`secenekler` yanıtlarında **hiçbir biçimde** geri dönmez (maskeli bile). Süper admin
  değeri değiştirmek isterse yeniden girer.
- **Audit ayrımı (§1.19 ile aynı, çift kayıt önlenir):** `durum`/`secenekler` platform yetkisiyle
  yapılan **ayrıcalıklı okumalardır** — core burada bypass audit'i yazar
  (`core.firma.modul_baglanti_listele`, `isRlsBypass: true`). `bagla`/`kaldir` birer **yazmadır**;
  audit'ini **modülün kendi servisi** `<modül>.<kaynak>.<aksiyon>` formatında yazar, core tekrar
  loglamaz.
- **Dış çağrı disiplini:** `secenekler` bir üçüncü-taraf API çağrısıdır. Sağlayıcı kısa süreli
  cache uygulayabilir (öneri ≤60 sn) ve **hata durumunda anlamlı bir mesajla** yükselir — core
  boş liste göstermez, çünkü "hesapta numara yok" ile "token süresi doldu" aynı şey değildir.
- **Tekillik modülün sorumluluğudur:** Aynı harici kaynağın iki firmaya bağlanmaması gerekiyorsa
  bunu modül kendi tablosunda benzersizlikle zorlar ve listede `secilebilir: false` +
  `secilemezSebep` ile gösterir. Core global bir tekillik bilmez.
- İç-özellik (`icOzellik`) kapalıysa ilgili bağlantı UI'da **hiç görünmez** ve API reddeder
  (§1.4 üç katman).

---

## BÖLÜM 2 — MODÜL CHECKLIST (zorunlu; geçilmeden "bitti" denmez)

> Bir PR/modül bu listenin **tamamı** işaretlenmeden tamamlanmış sayılmaz.

### 2.1 Yapı & Manifest
- [ ] Modül kendi klasöründe; core'a dokunulmadı.
- [ ] Manifest tüm zorunlu alanları ilan ediyor (capability, iç-özellik, menü/route, tablo+RLS, realtime event, hassas alan, dosya görünürlük, misafir yüzey, kapı).
- [ ] `id` ve tüm capability'lerin `<kaynak>`/`<aksiyon>` segmentleri `CAPABILITY_PATTERN`'e uygun — yalnız küçük harf/rakam/alt çizgi, **tire yok** (§1.13 uyarı kutusu; aksi halde `PUT /firmalar/:id/entitlements` 422 verir).
- [ ] Sidebar kaydı doğru (1 sayfa = link / >1 = grup); ikon DESIGN.md uyumlu.
- [ ] Grup modülse `sidebar.anaSayfa` ilan edildi (§1.18) ve `sayfalar[]` içinde **tekrarlanmadı**; hub route dosyası `ModulNabizSayfasi` ile kuruldu. Tek sayfalık modülse muaf (gerekçe: alt sayfası yok).
- [ ] Modül bir `ModulNabizProvider` sağlıyor (§1.18) — hub'ın nabzı doluyor; sağlayıcı `prisma.forTenant()` (RLS'li) kullanıyor, `prisma.admin` **kullanmıyor** (yoksa gerekçe: henüz gösterilecek güncel-durum verisi yok, hub boş nabız + kısayol gösterir).
- [ ] Modül bir `ModulOzetProvider` sağlıyor (§1.14) — `/admin/moduller/[modulId]` detay ekranı otomatik doluyor (sağlamıyorsa gerekçe: örn. henüz operasyonel veri yok).
- [ ] Firma-bazlı ayar/limit varsa `ayarSemasi` manifestte ilan edildi (§1.15) + enforcement modülün kendi servisinde uygulanıyor (yoksa gerekçe: bu modülün firma-bazlı ayarı yok).
- [ ] Platform ayarı/kotası varsa `platformAyarSemasi`/`kotaSemasi` manifestte ilan edildi (§1.17) + enforcement `KotaService.kotaKontrolVeUyar` ile modülün kendi servisinde uygulanıyor (yoksa gerekçe: bu modülün platform ayarı/kotası yok).
- [ ] Harici sağlayıcıya bağlanıyorsa `firmaModulBaglantilar` manifestte ilan edildi (§1.20) + bir `ModulBaglantiProvider` sağlanıp `FirmalarModule`'ün `MODUL_BAGLANTI_PROVIDERS` factory'sine bağlandı; `bagla`/`kaldir` kendi audit'ini `<modül>.<kaynak>.<aksiyon>` formatında yazıyor; `tip:"sifre"` alanları `CryptoService` ile şifreli ve yanıtta dönmüyor (yoksa gerekçe: bu modül harici bir kaynağa bağlanmıyor).
- [ ] Dış API'si varsa `firmaModulApiler` manifestte ilan edildi (§1.19) + bir `ModulApiProvider` sağlanıp `FirmalarModule`'ün `MODUL_API_PROVIDERS` factory'sine bağlandı; `uret`/`yenile`/`iptal`/`originlerGuncelle` kendi audit'ini `<modül>.<kaynak>.<aksiyon>` formatında yazıyor (yoksa gerekçe: bu modülün dış API'si yok).

### 2.2 Tenant İzolasyonu & RLS
- [ ] Her tablo `tenant_id NOT NULL` + FK.
- [ ] Her tablo için **fail-closed RLS** (raw SQL): `ENABLE`+`FORCE`, `USING` **ve** `WITH CHECK` = `current_setting('app.tenant_id', true)::uuid`.
- [ ] `app.tenant_id` set edilmeden sorgu **0 satır** döndürüyor (test).
- [ ] Servis katmanında tenant guard var.
- [ ] (Public veri varsa) ayrı salt-okunur public politika + yalnız yayınlanmış/görünür satır.

### 2.3 Yetki (İki Katman)
- [ ] Tüm aksiyonlar capability'ye bağlı (`<modül>.<kaynak>.<aksiyon>`).
- [ ] Efektif yetki sunucuda (Entitlement ∩ Grant); token'a gömülmedi.
- [ ] UI + route + API üç katmanda da aynı yetki uygulanıyor; yetkisiz öğe DOM'da yok.
- [ ] İç-özellik kapalıyken capability verilemiyor ve UI'da görünmüyor.

### 2.4 Realtime
- [ ] Event tipleri manifest'te ilan edildi.
- [ ] Olaylar yalnız ilgili firma odasına yayılıyor (farklı firma almıyor — test).
- [ ] Frontend mount'ta abone / unmount'ta temizlik / cache senk.

### 2.5 Cross-module
- [ ] Dışa yalnız kapı açıldı; iç detay gizli.
- [ ] Başka modüle bağımlılık yalnız onun kapısı üzerinden.

### 2.6 Loglama & Soft Delete
- [ ] Ekleme/değiştirme/silme audit_log'a yazılıyor (eski/yeni değer).
- [ ] `created_by/updated_by/created_at/updated_at` doğru doluyor.
- [ ] Soft delete (`deleted_at`); hard delete yok (çöp kutusu hariç).
- [ ] `action` alanı `<modul>.<kaynak>.<aksiyon>` formatında doğru yazılıyor — bu sayede
      firma-modül İşlem Günlüğü + zaman-bazlı rapor (§1.16) otomatik doğru çalışır.
- [ ] Domain KPI isteniyorsa `ModulRaporProvider`/`firmaKpi()` sağlandı (§1.16, opsiyonel —
      yoksa gerekçe: bu modülün firma-ölçekli güncel-durum göstergesi yok).

### 2.7 Dosya & Şifreleme
- [ ] Dosya görünürlük kararı (public/private) manifestte ve uygulamada uyumlu.
- [ ] Firma izolasyonu dosyada korunuyor.
- [ ] Hassas alan/şifreleme kararı verildi (yoksa `hassasAlanlar: []` — açıkça yok).
- [ ] İlan edilen her `hassasAlan` için `<alan>_sifreli text` kolonu migration'da var; eşitlik gerekiyorsa `<alan>_hmac text` de var (SECURITY.md §13).
- [ ] Servis, PII yazarken `CryptoService.sifrele()` / okurken `.coz()` çağırıyor; satır id'si `yeniSatirId()` ile INSERT'ten önce üretiliyor.
- [ ] Şifreli alanda `where`/`orderBy` KULLANILMIYOR; eşitlik `_hmac` blind index ile (`hmacHesapla`, değer normalize edilmiş).
- [ ] Gerçek üçüncü-taraf PII işleniyorsa (firmanın kendi müşterisine ait veri), `KVKK.md`
      (platform-geneli retention/purge/veri-sahibi-talebi/DPA açık maddeleri) kontrol edildi —
      canlıya çıkmadan önce oradaki maddeler yeniden açılmaz, mevcut platform kararına uyulur.
- [ ] PII, `audit_log.old_value/new_value`'ya düz metin yazılmıyor.

### 2.8 Frontend & Tasarım
- [ ] Hub sayfası (§1.18) jenerik `ModulNabizSayfasi` ile kuruldu — modüle özel iskelet **yazılmadı**; nabız kartları ve kısayollar capability'ye göre süzülüyor (yetkisiz kart/kısayol DOM'da yok).
- [ ] Sayfalar FRONTEND.md standart iskeleti (loading/empty/error dahil).
- [ ] Her alt sayfa `PageHeader.geri` ile hiyerarşik üstüne dönüyor (§1.18); kardeş sayfaya birincil geçiş `aksiyon`'da **kalıcı** (yalnız boş durumda değil). `router.back()` kullanılmadı.
- [ ] DESIGN.md token'ları; renk/font uydurulmadı; light+dark kontrol.
- [ ] Misafir yüzey (varsa): Katman 2 brand token + rate-limit/cooldown.
- [ ] PWA sürüm/cache uyumlu (özel cache hard-code yok).
- [ ] Responsive + a11y (≥44px, focus ring, kontrast AA).

### 2.9 Migration & Test
- [ ] Migration timestamp-prefixed; deprecate-then-delete uygulandı.
- [ ] RLS politikası migration'da (tablo ile birlikte).
- [ ] Dışa dönük testler: yetki, tenant izolasyonu, realtime izolasyonu, (varsa) misafir davranışı.

---

## BÖLÜM 3 — MODÜL ŞABLON (yeni modül iskeleti)

> `<modul>` yerine modül id'sini yaz (örn. `randevu`). Kopyala, doldur, checklist'i geç.

### 3.1 Klasör iskeleti
```
modules/<modul>/                 # backend (NestJS)
├── <modul>.module.ts            # NestJS module
├── <modul>.manifest.ts          # self-register manifest
├── <modul>.controller.ts        # route'lar (capability guard'lı)
├── <modul>.service.ts           # iş mantığı (tenant guard)
├── <modul>.gate.ts              # dışa açılan KAPI (public interface)
├── <modul>.ozet.ts              # (ops.) platform Modül Özeti sağlayıcı (§1.14)
├── <modul>.rapor.ts             # (ops.) firma-KPI sağlayıcı, super_admin ekranı (§1.16)
├── <modul>.nabiz.ts             # (ops.) TENANT hub nabzı — RLS'li (§1.18)
├── dto/                         # zod/class-validator şemalar
├── events.ts                    # realtime event tipleri
└── migrations/
    └── <timestamp>_<modul>_init.sql   # tablolar + FAIL-CLOSED RLS

src/modules/<modul>/             # frontend (Next.js)
├── manifest.ts                  # sidebar/route/misafir ilanı (+ sidebar.anaSayfa)
├── pages/                       # sayfa bileşenleri (FRONTEND.md iskeleti)
├── components/
├── hooks/                       # useXQuery / useXMutation (TanStack Query)
└── guest/                       # (varsa) misafir yüzey
```

### 3.2 Manifest şablonu
> `<modul>` çok kelimeli ise alt çizgi kullan (`musteri_bulma`), **tire kullanma** — `id` capability
> önekine dönüşür ve `CAPABILITY_PATTERN` tireye izin vermez (§1.13 uyarı kutusu). Klasör/route
> ayrı bir string olduğundan orada tire serbesttir (örn. klasör `modules/musteri-bulma`).
```ts
export const manifest = {
  id: "<modul>",
  ad: "<Modül Adı>",
  ikon: "<lucide-icon>",
  aciklama: "<kısa açıklama — modül ne işe yarar>",
  surum: "1.0.0",
  kategori: "<gruplama, örn. Restoran>",
  capabilities: [
    "<modul>.<kaynak>.olustur",
    "<modul>.<kaynak>.duzenle",
    "<modul>.<kaynak>.sil",
  ],
  icOzellikler: [/* "<modul>.<ozellik>.*"  (yoksa boş) */],
  sidebar: {
    tip: "link" | "grup",
    // Hub — tip="grup" ise ZORUNLU (§1.18); sayfalar[] içinde TEKRARLANMAZ.
    // tip="link" (tek sayfalık modül) ise bulunmaz — muaf.
    anaSayfa: "/<panel-route>",
    sayfalar: [/* {ad, yol, capability?, icOzellik?, ikon?} */],
  },
  tablolar: [/* "<modul>_<tablo>" — her biri fail-closed RLS */],
  realtimeEventler: [/* "<modul>.<kaynak>.<olay>" */],
  hassasAlanlar: [/* yoksa: [] (açıkça yok). Örn: { tablo, kolonSifreli: "*_sifreli", kolonHmac?: "*_hmac" } — SECURITY.md §13, boot'ta şemaya karşı doğrulanır */],
  dosyaGorunurluk: "public" | "private" | "yok",
  misafirYuzey: null /* veya { yolOneki, publicVeri, yazmaEylemleri } */,
  kapi: [/* "<fonksiyonAdi>(tenantId, …)" — dışa açılan */],
  ayarSemasi: [/* {key, ad, tip, varsayilan, min?, max?} — firma-bazlı ayar/limit (§1.15, yoksa boş) */],
  platformAyarSemasi: [/* ModulAyarAlani[] — platform (ana) ayarı (§1.17, yoksa boş) */],
  kotaSemasi: [/* {key, ad, pencere, kaynak, action?, uyariEsigi?} — kota (§1.17, yoksa boş) */],
  firmaModulApiler: [/* {id, ad, aciklama?, capability?, originDestekli?} — dış API (§1.19, yoksa boş) */],
  firmaModulBaglantilar: [/* {id, ad, icOzellik?, secimEtiketi?, kaynaklar[], coklu?} — harici sağlayıcı bağlantısı (§1.20, yoksa boş) */],
};
```

### 3.3 Migration şablonu (her tablo için — FAIL-CLOSED RLS zorunlu)
> Rezerve sözcük notu (SCHEMA.md §0.0): `"user"` ve `"grant"` raw SQL'de **çift tırnaklı** yazılır (aşağıdaki `REFERENCES "user"(id)` gibi); tırnaksız DDL parse hatası verir.
```sql
-- <timestamp>_<modul>_init.sql
CREATE TABLE <modul>_<tablo> (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenant(id),
  -- ... modüle özel kolonlar ...
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid REFERENCES "user"(id),
  updated_by  uuid REFERENCES "user"(id),
  deleted_at  timestamptz
);
CREATE INDEX ON <modul>_<tablo> (tenant_id);

ALTER TABLE <modul>_<tablo> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <modul>_<tablo> FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON <modul>_<tablo>
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- (Public/misafir veri gerekiyorsa ayrı salt-okunur politika + ayrı rol)
```

### 3.4 Kapı (public interface) şablonu
```ts
// <modul>.gate.ts — dışa açılan TEK yüzey; iç detay gizli
export const <Modul>Gate = {
  async aktifKayitlariGetir(tenantId: string) { /* yalnız yayınlanmış/aktif */ },
};
```

### 3.4.1 Modül Özeti şablonu (§1.14 — platform sağlayıcı)
```ts
// <modul>.ozet.ts — platform (sistem geneli) özet sağlayıcı; agrege + salt-okunur
@Injectable()
export class <Modul>OzetProvider implements ModulOzetProvider {
  readonly modulId = "<modul>";
  constructor(private readonly prisma: PrismaService) {}

  async ozet(): Promise<ModulOzetDto> {
    // prisma.admin ile agrege sayımlar (RLS bypass — platform görünümü)
    return {
      istatistikler: [{ etiket: "…", deger: 0 }],
      sonHareketler: [{ zaman: new Date().toISOString(), baslik: "…" }],
    };
  }
}
// <modul>.module.ts: providers/exports'a ekle; platform moduller.module.ts
// import edip MODUL_OZET_PROVIDERS factory'sinin inject listesine ekler.
```

### 3.4.2 Modül Ayarı enforcement şablonu (§1.15 — firma bazlı)
```ts
// <modul>.manifest.ts
ayarSemasi: [
  { key: "ornekLimiti", ad: "Örnek Limiti", tip: "sayi", varsayilan: null,
    aciklama: "Boş bırakılırsa sınırsız.", min: 1 },
],

// <modul>.service.ts — yazma işleminden ÖNCE, modülün kendi sorumluluğu
async olustur(dto, user) {
  const limit = await this.modulAyari<number>(user.tenantId!, "<modul>", "ornekLimiti");
  if (limit != null) {
    const mevcutSayi = await db.<kayit>.count({ where: { deletedAt: null } });
    if (mevcutSayi >= limit) throw forbidden(`Limite ulaşıldı (${limit}).`);
  }
  // ...create...
}
// Admin GET/PUT /firmalar/:id/moduller/:mid/ayarlar uçları JENERİKTİR (core sağlar);
// yalnız enforcement (limit kontrolü) modülün kendi servisinde yazılır.
```

### 3.4.3 Modül Raporu şablonu (§1.16 — opsiyonel domain KPI)
```ts
// <modul>.rapor.ts — firma-ölçekli domain KPI; ModulOzetProvider'ın (platform geneli)
// firma-ölçekli ikizi. İşlem günlüğü + zaman-bazlı rapor bu dosya OLMADAN da çalışır
// (audit_log'tan jenerik) — bu yalnız "güncel durum" göstergeleri içindir.
@Injectable()
export class <Modul>RaporProvider implements ModulRaporProvider {
  readonly modulId = "<modul>";
  constructor(private readonly prisma: PrismaService) {}

  async firmaKpi(tenantId: string): Promise<ModulRaporKpi[]> {
    // prisma.admin ile tenantId'ye filtreli sayımlar (RLS bypass — platform görünümü)
    return [{ etiket: "…", deger: 0 }];
  }
}
// <modul>.module.ts: providers/exports'a ekle; firmalar.module.ts import edip
// MODUL_RAPOR_PROVIDERS factory'sinin inject listesine ekler.
```

### 3.4.4 Platform ayarı/kota enforcement şablonu (§1.17)
```ts
// <modul>.manifest.ts
kotaSemasi: [
  { key: "ornekLimiti", ad: "Örnek Limiti", pencere: "toplam", kaynak: "mevcut",
    aciklama: "Boş bırakılırsa sınırsız." },
  { key: "aylikOrnekEkleme", ad: "Aylık Örnek Ekleme", pencere: "aylik", kaynak: "sayac",
    action: "<modul>.<kaynak>.olustur", uyariEsigi: 0.9 },
],

// <modul>.service.ts — yazma işleminden ÖNCE, KotaService @Global (import gerekmez)
constructor(/* … */ private readonly kota: KotaService) {}

async olustur(dto, user) {
  // kaynak="mevcut" → canlı sayım callback ile verilir (core modülün tablosunu bilmez)
  await this.kota.kotaKontrolVeUyar(user.tenantId!, "<modul>", "ornekLimiti", () =>
    db.<kayit>.count({ where: { deletedAt: null } }),
  );
  // kaynak="sayac" → audit_log'tan otomatik sayılır, callback gerekmez
  await this.kota.kotaKontrolVeUyar(user.tenantId!, "<modul>", "aylikOrnekEkleme");
  // ...create... (audit action manifest'teki `action` ile birebir aynı olmalı)
}
// Aşımda kotaKontrolVeUyar forbidden(...) fırlatır + AlertsService.raise ile Sistem
// Uyarıları'na düşer. Admin GET/PUT /moduller/:id/ayarlar uçları JENERİKTİR (core sağlar);
// yalnız enforcement modülün kendi servisinde yazılır — §3.4.2 (firma ayarı) ile aynı desen.
```

### 3.4.5 Modül Nabzı şablonu (§1.18 — TENANT hub sağlayıcı)
```ts
// <modul>.nabiz.ts — modülün ana sayfasını (hub) besler. §3.4.1'in (platform özeti)
// tenant ikizi ama KRİTİK FARKLA: RLS bypass YOK.
@Injectable()
export class <Modul>NabizProvider implements ModulNabizProvider {
  readonly modulId = "<modul>";
  constructor(private readonly prisma: PrismaService) {}

  async nabiz(tenantId: string): Promise<ModulNabizDto> {
    const db = this.prisma.forTenant(tenantId);   // RLS'li — prisma.admin YASAK (§1.18)
    // RLS zaten tenant'a kısıtlar; where'de tenantId tekrarına gerek yok.
    const [a, b] = await Promise.all([
      db.<kayit>.count({ where: { deletedAt: null } }),
      db.<digerKayit>.count({ where: { deletedAt: null } }),
    ]);
    return {
      istatistikler: [
        { etiket: "…", deger: a, ikon: "…", capability: "<modul>.<kaynak>.<aksiyon>" },
        // iç-özellik kapılı kart: kapalıysa UI'da HİÇ görünmez (§1.4)
        { etiket: "…", deger: b, ikon: "…", icOzellik: "<modul>.<ozellik>.*" },
      ],
    };
  }
}
// <modul>.module.ts: providers/exports'a ekle.
// core/tenant-app/moduller/moduller.module.ts: modülü import et + factory'nin
// inject listesine ekle (bu üç satır dışında hiçbir core dosyası değişmez).
//
// Hub route dosyası (frontend) — modüle özel iskelet YAZILMAZ:
//   // app/(panel)/<panel-route>/page.tsx
//   export default function <Modul>AnaSayfa() {
//     return <ModulNabizSayfasi modulId="<modul>" />;
//   }
```

### 3.4.6 Modül Dış API'si şablonu (§1.19 — süper admin API-key yönetimi)
```ts
// <modul>.manifest.ts
firmaModulApiler: [
  { id: "public", ad: "Public <Modul> API", capability: "<modul>.public_api.*", originDestekli: true },
],

// <modul>-api.provider.ts — ince uyarlayıcı; iş mantığı modülün KENDİ servisinde kalır
// (audit dahil — core burada TEKRAR loglamaz, bkz. §1.19 audit ayrımı).
@Injectable()
export class <Modul>ApiProvider implements ModulApiProvider {
  readonly modulId = "<modul>";
  constructor(private readonly service: <Modul>Service) {}

  durum(tenantId: string, apiId: string) { return this.service.apiKeyDurumGetir(tenantId); }
  uret(tenantId: string, apiId: string, actor: {userId: string}, ip: string | null) {
    return this.service.apiKeyUret(tenantId, actor, ip);
  }
  yenile(tenantId: string, apiId: string, actor: {userId: string}, ip: string | null) {
    return this.service.apiKeyYenile(tenantId, actor, ip);
  }
  iptal(tenantId: string, apiId: string, actor: {userId: string}, ip: string | null) {
    return this.service.apiKeyIptal(tenantId, actor, ip);
  }
  originlerGuncelle(tenantId: string, apiId: string, originler: string[], actor: {userId: string}, ip: string | null) {
    return this.service.apiKeyOriginlerGuncelle(tenantId, originler, actor, ip);
  }
}
// <modul>.module.ts: providers/exports'a ekle.
// firmalar.module.ts: modülü import et + MODUL_API_PROVIDERS factory'sinin inject
// listesine ekle (bu üç satır dışında hiçbir core dosyası değişmez).
//
// <modul>.service.ts — kendi kriptonu yazabilir YA DA opsiyonel kiti kullan:
//   import { uretHamKey, hashle, dogrula, maskele } from "core/api-key/api-key.util";
// Audit ("<modul>.api_key.uret" vb.) mutasyon metodunun İÇİNDE, sen yazarsın — core yazmaz.
```

### 3.4.7 Modül Bağlantısı şablonu (§1.20 — süper admin harici kaynak bağlama)
```ts
// <modul>.manifest.ts
firmaModulBaglantilar: [
  {
    id: "<baglanti>", ad: "<Görünen Ad>", icOzellik: "<modul>.<kanal>", secimEtiketi: "<Seçim>",
    kaynaklar: [
      { id: "platform", ad: "KodBox Hesabı" },                    // kimlikAlanlari YOK → platform kimliği
      { id: "firma",    ad: "Firmanın Kendi Hesabı", kimlikAlanlari: [
          { key: "hesapId",     ad: "Hesap ID",     tip: "metin",  zorunlu: true },
          { key: "erisimToken", ad: "Erişim Token", tip: "sifre",  zorunlu: true },
      ]},
    ],
  },
],

// <modul>-baglanti.provider.ts — ince uyarlayıcı; iş mantığı + audit modülün KENDİ servisinde
@Injectable()
export class <Modul>BaglantiProvider implements ModulBaglantiProvider {
  readonly modulId = "<modul>";
  constructor(private readonly service: <Modul>Service) {}

  durum(tenantId: string, baglantiId: string) {
    return this.service.baglantiDurum(tenantId);
  }
  /** Üçüncü-taraf API çağrısı. Hata YUTULMAZ — "kaynak yok" ile "token geçersiz" ayrı şeydir. */
  secenekler(tenantId: string, baglantiId: string, kaynakId: string, kimlik: Record<string,string>) {
    return this.service.baglantiSecenekleri(tenantId, kaynakId, kimlik);
  }
  bagla(tenantId, baglantiId, kaynakId, secim, kimlik, actor, ip) {
    return this.service.baglantiKur(tenantId, kaynakId, secim, kimlik, actor, ip);  // audit BURADA
  }
  kaldir(tenantId, baglantiId, kayitId, actor, ip) {
    return this.service.baglantiKaldir(tenantId, kayitId, actor, ip);               // audit BURADA
  }
}
// <modul>.module.ts: providers/exports'a ekle.
// firmalar.module.ts: modülü import et + MODUL_BAGLANTI_PROVIDERS factory'sinin inject
// listesine ekle (bu üç satır dışında hiçbir core dosyası değişmez).
//
// Secret'lar: kimlik `tip:"sifre"` alanları CryptoService ile şifreli saklanır ve
// `durum`/`secenekler` yanıtlarında ASLA geri dönmez (maskeli bile) — §1.20.
```

### 3.5 Sayfa iskeleti (frontend — FRONTEND.md ile birebir)
```
PageHeader (H1 + [Aksiyon: can() ile render])
→ filtre/arama (ops.)
→ veri alanı (DataTable / grid)   | loading: skeleton | empty: EmptyState | error: kart
→ useRealtime(<event>) mount/unmount
→ form: react-hook-form + zod
```
> Bu iskelet **alt sayfalar** içindir. Modülün **ana sayfası (hub, §1.18)** bu iskeleti
> elle kurmaz — jenerik `ModulNabizSayfasi` bileşeni kullanılır (bkz. §3.4.5).

### 3.6 "Bitti" tanımı
Modül; **Bölüm 2 Checklist'in tamamı** işaretli, dışa dönük testleri geçmiş ve manifest ile self-register olmuşsa tamamlanmıştır. Aksi halde **bitmemiştir.**
