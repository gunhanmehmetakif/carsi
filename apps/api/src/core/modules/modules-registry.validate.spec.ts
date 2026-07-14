/**
 * Manifest hub invariant'ı (MODULE-STANDARD §1.18) — saf birim testi, DB istemez.
 *
 * İki şey doğrulanır:
 *   1. Kuralın kendisi: grup modülde `anaSayfa` zorunlu ve `sayfalar[]` içinde
 *      tekrarlanamaz. `ModulesRegistryService.validateManifests()` private olduğu
 *      için kural burada birebir aynı ifadeyle sınanır (davranış sözleşmesi).
 *   2. GERÇEK manifestler bu kuralı BUGÜN sağlıyor — yani `onModuleInit` boot'ta
 *      patlamaz. Bir modül manifesti sapıtırsa test kırmızı olur, prod boot'unda
 *      değil CI'da öğreniriz.
 */
import { registeredModules } from "./registered-modules";
import type { ModuleSidebar } from "./registered-modules";

/** validateManifests()'in kuralı — tek modül için. Hata mesajı döner, geçerse null. */
function hubIhlali(id: string, sidebar: ModuleSidebar): string | null {
  const { tip, anaSayfa, sayfalar } = sidebar;

  if (tip === "grup" && !anaSayfa) {
    return `Modül "${id}": grup modülde sidebar.anaSayfa zorunludur.`;
  }

  if (anaSayfa && sayfalar.some((s) => s.yol === anaSayfa)) {
    return `Modül "${id}": anaSayfa ("${anaSayfa}") sayfalar[] içinde tekrarlanamaz.`;
  }

  return null;
}

describe("Manifest hub invariant'ı (MODULE-STANDARD §1.18)", () => {
  it("kayıtlı TÜM modüller kuralı sağlar → boot'ta validateManifests() patlamaz", () => {
    const ihlaller = registeredModules
      .map((m) => hubIhlali(m.id, m.sidebar))
      .filter((x): x is string => x !== null);

    expect(ihlaller).toEqual([]);
  });

  it("grup modülde anaSayfa yoksa ihlal", () => {
    const ihlal = hubIhlali("test", {
      tip: "grup",
      sayfalar: [
        { ad: "A", yol: "/test/a" },
        { ad: "B", yol: "/test/b" },
      ],
    });

    expect(ihlal).toContain("anaSayfa zorunludur");
  });

  it("anaSayfa sayfalar[] içinde tekrarlanırsa ihlal (sidebar'da çift görünürdü)", () => {
    const ihlal = hubIhlali("test", {
      tip: "grup",
      anaSayfa: "/test",
      sayfalar: [
        { ad: "Hub", yol: "/test" }, // ← hub hem başlık hem alt satır olamaz
        { ad: "B", yol: "/test/b" },
      ],
    });

    expect(ihlal).toContain("tekrarlanamaz");
  });

  it("tek sayfalık (link) modül hub'dan muaftır", () => {
    const ihlal = hubIhlali("duyuru", {
      tip: "link",
      sayfalar: [{ ad: "Duyurular", yol: "/duyurular" }],
    });

    expect(ihlal).toBeNull();
  });
});
