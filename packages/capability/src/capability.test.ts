/**
 * @kodbox/capability — birim testleri (SCHEMA.md §2.5 örnekleri)
 *
 * API jest konfigürasyonu ile de koşulabilir (standart export; ts-jest).
 */

import { matches, anyMatch, can, grantsAnyUnder, visibleFor } from "./index";

// ---------------------------------------------------------------------------
// matches() — segment segment eşleşme + sonek joker
// ---------------------------------------------------------------------------

describe("matches()", () => {
  // SCHEMA.md §2.5 örnekleri
  test("qr.* — qr.urun.olustur → true (modül seviyesi joker)", () => {
    expect(matches("qr.*", "qr.urun.olustur")).toBe(true);
  });

  test("qr.garson_cagri.* — qr.urun.sil → false (farklı kaynak)", () => {
    expect(matches("qr.garson_cagri.*", "qr.urun.sil")).toBe(false);
  });

  test("qr.urun.olustur — qr.urun.olustur → true (tam eşleşme)", () => {
    expect(matches("qr.urun.olustur", "qr.urun.olustur")).toBe(true);
  });

  test("qr.urun.olustur — qr.urun.sil → false (aksiyon farkı)", () => {
    expect(matches("qr.urun.olustur", "qr.urun.sil")).toBe(false);
  });

  // Ek joker senaryoları
  test("qr.garson_cagri.* — qr.garson_cagri.yonet → true", () => {
    expect(matches("qr.garson_cagri.*", "qr.garson_cagri.yonet")).toBe(true);
  });

  test("duyuru.* — duyuru.duyuru.sil → true", () => {
    expect(matches("duyuru.*", "duyuru.duyuru.sil")).toBe(true);
  });

  test("duyuru.* — qr.urun.olustur → false (farklı modül)", () => {
    expect(matches("duyuru.*", "qr.urun.olustur")).toBe(false);
  });

  // Platform bağlamı
  test("* — qr.urun.olustur → true (platform joker)", () => {
    expect(matches("*", "qr.urun.olustur")).toBe(true);
  });

  test("* — duyuru.duyuru.sil → true (platform joker)", () => {
    expect(matches("*", "duyuru.duyuru.sil")).toBe(true);
  });

  // Uzunluk eşitsizliği durumları
  test("qr.urun.olustur — qr.urun → false (capability daha kısa)", () => {
    expect(matches("qr.urun.olustur", "qr.urun")).toBe(false);
  });

  test("qr.urun — qr.urun.olustur → false (pattern daha kısa, joker değil)", () => {
    expect(matches("qr.urun", "qr.urun.olustur")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// anyMatch() — birden fazla pattern
// ---------------------------------------------------------------------------

describe("anyMatch()", () => {
  test("Herhangi biri eşleşirse true döner", () => {
    expect(anyMatch(["duyuru.*", "qr.*"], "qr.urun.olustur")).toBe(true);
  });

  test("Hiçbiri eşleşmezse false döner", () => {
    expect(anyMatch(["duyuru.*", "qr.masa.yonet"], "qr.urun.olustur")).toBe(
      false,
    );
  });

  test("Boş dizi → false (entitlement/grant yoksa yetki yok)", () => {
    expect(anyMatch([], "qr.urun.olustur")).toBe(false);
  });

  test("Tam eşleşme listede varsa true", () => {
    expect(
      anyMatch(["qr.urun.olustur", "qr.urun.guncelle"], "qr.urun.olustur"),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// can() — Entitlement ∩ Grant kesişim
// ---------------------------------------------------------------------------

describe("can()", () => {
  test("Her iki katman da eşleşiyor → true", () => {
    expect(can(["qr.*"], ["qr.urun.olustur"], "qr.urun.olustur")).toBe(true);
  });

  test("Entitlement eşleşiyor, grant eşleşmiyor → false", () => {
    expect(can(["qr.*"], ["qr.garson_cagri.*"], "qr.urun.olustur")).toBe(
      false,
    );
  });

  test("Grant eşleşiyor, entitlement eşleşmiyor → false (cross-module)", () => {
    expect(can(["duyuru.*"], ["qr.*"], "qr.urun.olustur")).toBe(false);
  });

  test("İkisi de eşleşmiyor → false", () => {
    expect(can(["duyuru.*"], ["duyuru.duyuru.guncelle"], "qr.urun.olustur")).toBe(
      false,
    );
  });

  test("Platform bağlamı — ['*'] entitlement + grant → true", () => {
    expect(can(["*"], ["*"], "qr.urun.olustur")).toBe(true);
  });

  test("Platform bağlamı — ['*'] entitlement + ['*'] grant → duyuru için true", () => {
    expect(can(["*"], ["*"], "duyuru.duyuru.sil")).toBe(true);
  });

  test("Entitlement boş → false", () => {
    expect(can([], ["qr.*"], "qr.urun.olustur")).toBe(false);
  });

  test("Grant boş → false", () => {
    expect(can(["qr.*"], [], "qr.urun.olustur")).toBe(false);
  });

  test("İkisi de boş → false", () => {
    expect(can([], [], "qr.urun.olustur")).toBe(false);
  });

  test("Modül joker entitlement + iç-özellik grant → true", () => {
    expect(
      can(["qr.*"], ["qr.garson_cagri.*"], "qr.garson_cagri.yonet"),
    ).toBe(true);
  });

  test("Inert grant — entitlement kalkınca false (kesişim 0)", () => {
    // Grant var ama entitlement yok → inert (SCHEMA.md §2.4)
    expect(can([], ["qr.urun.olustur"], "qr.urun.olustur")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// grantsAnyUnder() — joker-query yönü (pattern manifest'ten, ability somut)
// ---------------------------------------------------------------------------

describe("grantsAnyUnder()", () => {
  test("Somut ability, joker pattern altında → true", () => {
    expect(grantsAnyUnder(["qr.urun.olustur"], "qr.urun.*")).toBe(true);
  });

  test("Somut ability, farklı modül joker pattern altında → false", () => {
    expect(grantsAnyUnder(["qr.urun.olustur"], "duyuru.*")).toBe(false);
  });

  test("Birden fazla ability, biri joker pattern altında → true", () => {
    expect(
      grantsAnyUnder(["duyuru.duyuru.sil", "qr.masa.yonet"], "qr.*"),
    ).toBe(true);
  });

  test("Boş ability listesi → false", () => {
    expect(grantsAnyUnder([], "qr.urun.*")).toBe(false);
  });

  test("Platform joker pattern ('*') her ability'i kapsar → true", () => {
    expect(grantsAnyUnder(["qr.urun.olustur"], "*")).toBe(true);
  });

  test("Tam eşleşme (joker olmayan pattern) → true", () => {
    expect(grantsAnyUnder(["qr.urun.olustur"], "qr.urun.olustur")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// visibleFor() — simetrik görünürlük (her iki yönde joker denenir)
// ---------------------------------------------------------------------------

describe("visibleFor()", () => {
  test("Somut ability, joker capOrPattern altında → true (menü pattern'i)", () => {
    expect(visibleFor(["qr.urun.olustur"], "qr.urun.*")).toBe(true);
  });

  test("Joker ability ('*' — platform_admin), somut capOrPattern → true", () => {
    expect(visibleFor(["*"], "qr.urun.olustur")).toBe(true);
  });

  test("Her iki taraf da somut ve farklı → false", () => {
    expect(visibleFor(["qr.urun.olustur"], "qr.urun.sil")).toBe(false);
  });

  test("Farklı modül joker pattern → false", () => {
    expect(visibleFor(["qr.urun.olustur"], "duyuru.*")).toBe(false);
  });

  test("Boş ability listesi → false", () => {
    expect(visibleFor([], "qr.urun.*")).toBe(false);
  });

  test("Tam eşleşme → true", () => {
    expect(visibleFor(["qr.urun.olustur"], "qr.urun.olustur")).toBe(true);
  });
});
