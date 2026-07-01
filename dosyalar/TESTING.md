# Kodbox — Test Stratejisi (TESTING.md)

> Sürüm: 1.0 · Tarih: 2026-06-30 · Durum: Onay için taslak
>
> Bu belge test araçlarını, katmanlarını ve **Faz 0 RLS PoC**'sinin somut testlerini tanımlar. İlke (prd.md): yalnız **dışa dönük davranışı** test et (girdi→sonuç, yetki kararı, izolasyon), iç implementasyonu değil.

---

## 1. Araçlar

| Katman | Araç | Kapsam |
|---|---|---|
| API unit/integration | **Jest** + Supertest | Servis, guard, RLS, API sözleşmesi |
| Web unit/component | **Vitest** + Testing Library | Hook, bileşen, ability gizleme |
| Uçtan uca (e2e) | **Playwright** | Kritik akışlar (giriş, davet, firma/yetki, misafir) |
| DB (RLS) | Jest + gerçek Postgres (test DB) | Fail-closed RLS, izolasyon, pool sızıntı |

> RLS testleri **gerçek Postgres** ister (mock değil) — politikalar DB'de. CI'da docker Postgres; lokalde `docker-compose` test DB'si.

---

## 2. Test DB Stratejisi (RLS için kritik)
- Ayrı test veritabanı; her test takımı öncesi `prisma migrate deploy` (şema + raw SQL RLS).
- **İki bağlantı:** (a) RLS'e tabi `app` rolü (normal); (b) `admin` rolü (super_admin bypass testleri). Politikaların gerçekten devrede olması için `app` rolü **BYPASSRLS olmamalı** ve tablo sahibinde `FORCE ROW LEVEL SECURITY` açık.
- Testler arası izolasyon: her testte transaction rollback veya truncate.

---

## 3. Faz 0 PoC — Üç RLS Testi (prd.md KK#4; geçmeden Faz 1 yok)

**Test A — Concurrent pool sızıntısı yok**
- İki farklı `tenant_id` ile **eşzamanlı** istek (Promise.all, connection pool altında).
- Her sorgu Prisma Client Extension ile kendi transaction'ında `SET LOCAL app.tenant_id` set eder.
- Beklenen: Firma A isteği yalnız A verisini, B yalnız B'yi görür. Pool'dan gelen bağlantıda **eski tenant sızmaz**.

**Test B — Set edilmemiş tenant → 0 satır (fail-closed)**
- `app.tenant_id` set etmeden (extension'ı bypass eden ham sorgu) bir tenant tablosundan SELECT.
- Beklenen: **0 satır** (hata değil, "her şey" değil). INSERT denemesi `WITH CHECK` ile reddedilir.

**Test C — super_admin bypass çalışır + loglanır**
- `admin` bağlamında çok-tenant sorgu → tüm satırlar gelir.
- Beklenen: veri döner **ve** `audit_log`'a `is_rls_bypass=true` kaydı yazılır.

```ts
// İskelet
describe("RLS fail-closed PoC", () => {
  it("A: concurrent pool — sızıntı yok", async () => { /* Promise.all(A,B) → ayrışık */ });
  it("B: tenant set edilmedi → 0 satır", async () => { /* raw select → [] ; insert → reddedilir */ });
  it("C: super_admin bypass + audit", async () => { /* admin select → hepsi ; audit_log.is_rls_bypass */ });
});
```

---

## 4. Test Edilecek Derin Modüller (prd.md öncelik sırası)
1. **Yetki motoru** (`packages/capability` `matches`/`can` + guard): entitlement∩grant; firmanın hakkı olmayan capability grant ile bile reddedilir; UI+route+API üç katman.
2. **Tenant izolasyonu (RLS):** §3 + her modül tablosu.
3. **Yıkıcı işlem & 3 mod:** ad-yazma + TOTP olmadan reddedilir; Mod 1/2/3 davranışı; 30 gün çöp kutusu + geri yükleme.
4. **Audit log & soft delete:** her CRUD loglanır; `created_by/updated_by` dolu; kullanıcı silinince bağ kopmaz; partial-unique e-posta tekrar atanabilir.
5. **QR modülü:** ürün CRUD yetkiye göre; garson çağrı entitlement kapalı→yok / açık→yalnız o firmaya realtime; misafir menü anonim okur, yazamaz.
6. **Duyuru & cross-module kapı:** CRUD yetkiye göre; realtime yalnız aynı firma; QR, Duyuru kapısını çağırınca veri gelir (içe bağımlı olmadan).
7. **E-posta/bildirim:** olay → kuyruk → webhook `{to,subject,html}`; hata→retry; sıfırlama tek kullanım+süreli; enumeration koruması (kayıtsız e-postada da aynı yanıt).

**Realtime testi:** aynı firmadan iki oturum — biri değişince diğeri güncellenir; **farklı firma almaz**.

---

## 5. e2e Akışları (Playwright)
- Giriş → role göre yönlenme; yanlış rol soft-redirect.
- Davet linki → şifre belirleme → ilk giriş.
- Firma oluştur → entitlement → firma_admin → davet linki (KK#2 uçtan uca).
- Çalışan + grant; entitlement dışı capability verilemez/görünmez.
- Yıkıcı silme: ad + TOTP modalı; eksikse reddedilir; veri çöp kutusunda.
- Misafir: QR menü görünür; garson çağır → çalışan ekranına realtime düşer.

---

## 6. CI & Eşik
- PR'da: `lint` + `typecheck` + `test` (turbo). RLS testleri docker Postgres ile.
- **Birleştirme kuralı:** Faz 0 üç RLS testi + ilgili modülün `MODULE-STANDARD.md` §2 checklist testleri yeşil olmadan merge yok.
- Kapsam hedefi: kritik yollar (yetki, izolasyon, yıkıcı işlem) %100; genel oran ikincil (davranış testi > satır kapsamı).

> Not: Projede henüz test yok (sıfırdan); bu belge ilk test standardıdır (prd.md).
