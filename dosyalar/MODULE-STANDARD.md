# Kodbox — Modül Standardı, Checklist & Şablon (MODULE-STANDARD.md)

> Sürüm: 1.1 · Tarih: 2026-06-30 · Durum: Onay için taslak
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

### 1.9 Şifreleme
- Modüle göre; manifest hangi alanların hassas/şifreli olduğunu ilan eder. İşlevsel/aranan alanlar (menü, duyuru) şifrelenmez; yalnız gerçek PII (envelope encryption).

### 1.10 Tasarım & frontend
- Tüm panel ekranları **DESIGN.md** token'larını kullanır (renk/font **uydurma** — CLAUDE.md). Misafir yüzeyleri Katman 2 (tenant-branded).
- Her sayfa **FRONTEND.md** standart iskeletini izler (PageHeader + aksiyon + veri alanı + loading/empty/error + realtime).

### 1.11 Migration disiplini
- Timestamp-prefixed, tek global sıra. **deprecate-then-delete** (aynı release'te manifest'ten kaldırıp drop etmek yasak). Yeni tablo → fail-closed RLS politikası aynı migration'da.

### 1.12 Test (dışa dönük davranış)
- Yalnız kapı + API sözleşmesi üzerinden test (iç implementasyona bağlanma). En az: yetki kararı, tenant izolasyonu, realtime izolasyonu, (varsa) misafir yüzey kapalı/açık davranışı.

### 1.13 Modül yüzey adlandırması (kanonik — tek kaynak)
Bir modülün katmanlara göre **farklı** string'i olur; bunlar karıştırılmamalıdır. Modül `id` kısa ve tekildir; diğer yüzeyler ondan türer ama birebir aynı olmak zorunda değildir.

| Yüzey | Kural | QR örneği | Duyuru örneği |
|---|---|---|---|
| `id` (manifest) | kısa, tekil, kebab/lowercase | `qr` | `duyuru` |
| Klasör | `modules/<id>` veya açıklayıcı | `modules/qr-menu` | `modules/duyuru` |
| Panel route öneki | Türkçe slug | `/qr-menu` | `/duyurular` |
| **API öneki** | `/api/v1/<api-öneki>` | `/qr` | `/duyurular` |
| Misafir yol öneki | manifest `misafirYuzey.yolOneki` | `/menu` | (yok) |
| Capability öneki | `<id>.` | `qr.*` | `duyuru.*` |

> Diğer belgeler (BACKEND §5.5, FRONTEND §3.1, prd.md URL tablosu) bu eşlemeye işaret eder. Panel route'u API path'i sanma: API her zaman `/api/v1/<api-öneki>/...`.

---

## BÖLÜM 2 — MODÜL CHECKLIST (zorunlu; geçilmeden "bitti" denmez)

> Bir PR/modül bu listenin **tamamı** işaretlenmeden tamamlanmış sayılmaz.

### 2.1 Yapı & Manifest
- [ ] Modül kendi klasöründe; core'a dokunulmadı.
- [ ] Manifest tüm zorunlu alanları ilan ediyor (capability, iç-özellik, menü/route, tablo+RLS, realtime event, hassas alan, dosya görünürlük, misafir yüzey, kapı).
- [ ] Sidebar kaydı doğru (1 sayfa = link / >1 = grup); ikon DESIGN.md uyumlu.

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

### 2.7 Dosya & Şifreleme
- [ ] Dosya görünürlük kararı (public/private) manifestte ve uygulamada uyumlu.
- [ ] Firma izolasyonu dosyada korunuyor.
- [ ] Hassas alan/şifreleme kararı verildi (yoksa "yok" diye ilan edildi).

### 2.8 Frontend & Tasarım
- [ ] Sayfalar FRONTEND.md standart iskeleti (loading/empty/error dahil).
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
├── dto/                         # zod/class-validator şemalar
├── events.ts                    # realtime event tipleri
└── migrations/
    └── <timestamp>_<modul>_init.sql   # tablolar + FAIL-CLOSED RLS

src/modules/<modul>/             # frontend (Next.js)
├── manifest.ts                  # sidebar/route/misafir ilanı
├── pages/                       # sayfa bileşenleri (FRONTEND.md iskeleti)
├── components/
├── hooks/                       # useXQuery / useXMutation (TanStack Query)
└── guest/                       # (varsa) misafir yüzey
```

### 3.2 Manifest şablonu
```ts
export const manifest = {
  id: "<modul>",
  ad: "<Modül Adı>",
  ikon: "<lucide-icon>",
  capabilities: [
    "<modul>.<kaynak>.olustur",
    "<modul>.<kaynak>.duzenle",
    "<modul>.<kaynak>.sil",
  ],
  icOzellikler: [/* "<modul>.<ozellik>.*"  (yoksa boş) */],
  sidebar: { tip: "link" | "grup", sayfalar: [/* {ad, yol, capability} */] },
  tablolar: [/* "<modul>_<tablo>" — her biri fail-closed RLS */],
  realtimeEventler: [/* "<modul>.<kaynak>.<olay>" */],
  hassasAlanlar: [/* yoksa: [] (açıkça yok) */],
  dosyaGorunurluk: "public" | "private" | "yok",
  misafirYuzey: null /* veya { yolOneki, publicVeri, yazmaEylemleri } */,
  kapi: [/* "<fonksiyonAdi>(tenantId, …)" — dışa açılan */],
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

### 3.5 Sayfa iskeleti (frontend — FRONTEND.md ile birebir)
```
PageHeader (H1 + [Aksiyon: can() ile render])
→ filtre/arama (ops.)
→ veri alanı (DataTable / grid)   | loading: skeleton | empty: EmptyState | error: kart
→ useRealtime(<event>) mount/unmount
→ form: react-hook-form + zod
```

### 3.6 "Bitti" tanımı
Modül; **Bölüm 2 Checklist'in tamamı** işaretli, dışa dönük testleri geçmiş ve manifest ile self-register olmuşsa tamamlanmıştır. Aksi halde **bitmemiştir.**
