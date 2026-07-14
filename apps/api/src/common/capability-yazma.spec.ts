/**
 * @kodbox/capability — okuma/yazma ayrımı (dondurulmuş modül kapısının temeli).
 *
 * Bu kural fail-closed olmak ZORUNDA: bilinmeyen bir aksiyon yazma sayılmalı ki
 * yarın bir modül yeni bir aksiyon (örn. `arsivle`) ilan ettiğinde, kimse listeyi
 * güncellemeyi unutsa bile dondurulmuş modülde o aksiyon sızmasın.
 */
import { yazmaCapabilityMi, modulIdOf } from "@kodbox/capability";

describe("yazmaCapabilityMi — dondurulmuş modül salt-okunurluğu", () => {
  it("okuma aksiyonları yazma DEĞİLDİR", () => {
    expect(yazmaCapabilityMi("qr.urun.goruntule")).toBe(false);
    expect(yazmaCapabilityMi("musteri_bulma.arama.disari_aktar")).toBe(false);
  });

  it("yazma aksiyonları yazmadır", () => {
    expect(yazmaCapabilityMi("qr.urun.olustur")).toBe(true);
    expect(yazmaCapabilityMi("qr.urun.duzenle")).toBe(true);
    expect(yazmaCapabilityMi("qr.urun.sil")).toBe(true);
    expect(yazmaCapabilityMi("qr.ayarlar.yonet")).toBe(true);
    expect(yazmaCapabilityMi("musteri_bulma.arama.istek")).toBe(true);
  });

  it("BİLİNMEYEN aksiyon yazma sayılır (fail-closed)", () => {
    expect(yazmaCapabilityMi("qr.urun.arsivle")).toBe(true);
    expect(yazmaCapabilityMi("qr.urun.her_ne_ise")).toBe(true);
  });

  it("joker aksiyon yazma sayılır (okuma+yazmayı kapsar → kısıtlı tarafta kalır)", () => {
    expect(yazmaCapabilityMi("qr.urun.*")).toBe(true);
    expect(yazmaCapabilityMi("qr.*")).toBe(true);
  });
});

describe("modulIdOf", () => {
  it("capability'nin ilk segmenti modül id'sidir", () => {
    expect(modulIdOf("qr.urun.olustur")).toBe("qr");
    expect(modulIdOf("musteri_bulma.arama.goruntule")).toBe("musteri_bulma");
    expect(modulIdOf("qr.*")).toBe("qr");
  });
});
