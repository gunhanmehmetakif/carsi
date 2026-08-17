/**
 * hassasAlanlar ↔ şema sözleşmesi (SECURITY.md §13) — DB'siz birim testi.
 *
 * `validateHassasAlanKonvansiyonu()` private olduğu için kuralın kendisi burada
 * birebir aynı ifadeyle sınanır (davranış sözleşmesi — hub-invariant spec'iyle aynı
 * desen). Amaç: "hassasAlanlar artık ölü bir etiket değil, ihlali boot'u durdurur"
 * iddiasını kanıtlamak.
 *
 * DB gerektiren kısım (`information_schema` kolon/tip kontrolü) entegrasyon testine
 * aittir; burada yalnız isim konvansiyonu + tablo tutarlılığı test edilir.
 */
import { registeredModules } from "./registered-modules";
import type { HassasAlan } from "@kodbox/module-contract";

/** validateHassasAlanKonvansiyonu()'nun kuralı — tek alan için. Geçerse null. */
function konvansiyonIhlali(
  tablolar: string[],
  alan: HassasAlan,
): string | null {
  if (!tablolar.includes(alan.tablo)) {
    return `tablo "${alan.tablo}" tablolar[] içinde yok`;
  }
  if (!alan.kolonSifreli.endsWith("_sifreli")) {
    return `kolonSifreli "${alan.kolonSifreli}" "_sifreli" ile bitmeli`;
  }
  if (alan.kolonHmac && !alan.kolonHmac.endsWith("_hmac")) {
    return `kolonHmac "${alan.kolonHmac}" "_hmac" ile bitmeli`;
  }
  return null;
}

describe("hassasAlanlar sözleşmesi (SECURITY.md §13)", () => {
  it("kayıtlı TÜM modüller konvansiyonu sağlar → boot patlamaz", () => {
    const ihlaller = registeredModules.flatMap((m) =>
      m.hassasAlanlar
        .map((a) => konvansiyonIhlali(m.tablolar, a))
        .filter((x): x is string => x !== null)
        .map((msg) => `${m.id}: ${msg}`),
    );
    expect(ihlaller).toEqual([]);
  });

  // --- Kuralın gerçekten AYIRT ettiğini kanıtla (ölü alan olmadığının kanıtı) ---

  it("yanlış sonek (_sifreli değil) → ihlal", () => {
    expect(
      konvansiyonIhlali(["randevu"], {
        tablo: "randevu",
        kolonSifreli: "kisi_telefon", // _sifreli yok
      }),
    ).toMatch(/_sifreli/);
  });

  it("tablo modülün tablolar[]'inde değil → ihlal (kopyala-yapıştır hatası)", () => {
    expect(
      konvansiyonIhlali(["randevu"], {
        tablo: "baska_modul_tablosu",
        kolonSifreli: "telefon_sifreli",
      }),
    ).toMatch(/tablolar\[\] içinde yok/);
  });

  it("hmac kolonu yanlış sonekle → ihlal", () => {
    expect(
      konvansiyonIhlali(["randevu"], {
        tablo: "randevu",
        kolonSifreli: "telefon_sifreli",
        kolonHmac: "telefon_index", // _hmac yok
      }),
    ).toMatch(/_hmac/);
  });

  it("doğru bir bildirim → geçer", () => {
    expect(
      konvansiyonIhlali(["randevu"], {
        tablo: "randevu",
        kolonSifreli: "kisi_telefon_sifreli",
        kolonHmac: "kisi_telefon_hmac",
      }),
    ).toBeNull();
  });

  it("Randevu dışındaki modüllerin hiçbiri hassas alan ilan etmiyor (şema kontrolü tetiklenmez)", () => {
    // Bu bir GERÇEK durum kaydı: musteri_bulma bile [] ilan ediyor (kamuya açık
    // SerpAPI verisi). Randevu, ilk gerçek tüketicidir (R0, SECURITY.md §13) —
    // 6 hassas alan ilan eder (bkz. randevu.manifest.ts). Diğer modüllerde hâlâ yok.
    const digerModuller = registeredModules.filter((m) => m.id !== "randevu");
    const toplam = digerModuller.reduce((n, m) => n + m.hassasAlanlar.length, 0);
    expect(toplam).toBe(0);
  });

  it("Randevu tam olarak 7 hassas alan ilan ediyor (6 randevu PII + n8n yetkili telefon)", () => {
    // R0'da 6 alan (randevu tablosu). n8n yüzeyi (prd-randevu-n8n.md §4.3) 7.'yi ekledi:
    // randevu_yetkili_telefon.telefon_sifreli (+telefon_hmac blind index).
    const randevu = registeredModules.find((m) => m.id === "randevu");
    expect(randevu?.hassasAlanlar.length).toBe(7);
    const yetkili = randevu?.hassasAlanlar.find((a) => a.tablo === "randevu_yetkili_telefon");
    expect(yetkili).toMatchObject({ kolonSifreli: "telefon_sifreli", kolonHmac: "telefon_hmac" });
  });
});
