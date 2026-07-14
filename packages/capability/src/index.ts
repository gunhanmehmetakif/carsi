/**
 * @kodbox/capability — Capability formatı ve yetki eşleşme motoru.
 *
 * Capability formatı: `<modül>.<kaynak>.<aksiyon>` (SCHEMA.md §2.5)
 * Örn: `qr.urun.olustur`, `qr.garson_cagri.*`, `duyuru.duyuru.sil`
 *
 * Saf, bağımsız paket — DB veya çerçeve bağımlılığı yok.
 * Hem API guard'ları hem web useAbility aynı mantığı kullanır → drift olmaz.
 * Harici yetki kütüphanesi (CASL vb.) kullanılmaz (prd.md Mimari & Stack).
 */

/** Capability tipi — `<modül>.<kaynak>.<aksiyon>` biçiminde string. */
export type Capability = string;

/**
 * Bir pattern'in belirli bir capability'i kapsayıp kapsamadığını kontrol eder.
 *
 * Kural (SCHEMA.md §2.5):
 *   - Segment segment karşılaştırma; ayraç ".".
 *   - `*` segmenti: orta konumda tam bir segmenti eşler.
 *   - Son konumdaki `*` (sonek joker): kalan tüm segmentleri eşler.
 *   - `*` tek başına (platform bağlamı): her şeyi eşler.
 *
 * Örnekler:
 *   matches("qr.*", "qr.urun.olustur")            = true
 *   matches("qr.garson_cagri.*", "qr.urun.sil")   = false
 *   matches("qr.urun.olustur", "qr.urun.olustur") = true
 *   matches("qr.urun.olustur", "qr.urun.sil")     = false
 *   matches("*", "qr.urun.olustur")               = true (platform bağlamı)
 */
export function matches(pattern: Capability, capability: Capability): boolean {
  const patSegs = pattern.split(".");
  const capSegs = capability.split(".");

  for (let i = 0; i < patSegs.length; i++) {
    const ps = patSegs[i];

    if (ps === "*") {
      // Son konumdaki * → sonek joker: kalan tüm cap segmentlerini eşler
      if (i === patSegs.length - 1) {
        // En az bir cap segmenti kalmış olmalı (i pozisyonunda veya sonrasında)
        return i < capSegs.length;
      }
      // Orta konumdaki * → tek bir cap segmentini eşler
      if (i >= capSegs.length) {
        return false;
      }
      // Bu konumdaki herhangi bir cap segmentini kabul et → devam
    } else {
      // Tam segment eşleşmesi
      if (i >= capSegs.length || ps !== capSegs[i]) {
        return false;
      }
    }
  }

  // Tüm pattern segmentleri tükendi → uzunluklar eşit olmalı (tam eşleşme)
  return patSegs.length === capSegs.length;
}

/**
 * Verilen pattern'lerden herhangi biri capability'i eşleyip eşlemediğini kontrol eder.
 */
export function anyMatch(
  patterns: Capability[],
  capability: Capability,
): boolean {
  return patterns.some((p) => matches(p, capability));
}

/**
 * Efektif yetki kontrolü — Entitlement ∩ Grant (SCHEMA.md §2.5).
 *
 * `can = true` olması için:
 *   1. entitlements'tan en az biri capability'i eşlemeli (firma hakkı)
 *   2. grants'tan en az biri capability'i eşlemeli (kullanıcı izni)
 *
 * Yetki token'a gömülmez; her istekte sunucuda hesaplanır.
 * `platform_admin` için AbilityService entitlements=['*'] / can=true döner.
 *
 * @param entitlements Firmanın entitlement key listesi (platform_admin için ['*'])
 * @param grants       Kullanıcının grant key listesi (platform_admin için ['*'])
 * @param capability   Kontrol edilecek capability (`<modül>.<kaynak>.<aksiyon>`)
 */
export function can(
  entitlements: Capability[],
  grants: Capability[],
  capability: Capability,
): boolean {
  return anyMatch(entitlements, capability) && anyMatch(grants, capability);
}

/**
 * Kullanıcının (somut) ability listesinden, verilen bir pattern'in ALTINDA
 * en az bir capability'e sahip olup olmadığını kontrol eder.
 *
 * `matches(pattern, capability)`'de joker YALNIZ pattern (1. argüman) tarafında
 * çalışır. Menü/görünürlük hesabı sıklıkla tersini yapmak ister: manifest'ten
 * gelen pattern (`qr.urun.*` gibi) joker olabilirken, kullanıcının somut
 * ability'leri (`qr.urun.olustur` gibi) pattern DEĞİLDİR. Bu yüzden doğru
 * çağrı `matches(pattern, ability)`'dir — `grantsAnyUnder` bunu sarmalar.
 *
 * @param abilities Kullanıcının somut (joker olmayan) ability listesi
 * @param pattern   Manifest capability/icOzellik pattern'i (joker olabilir)
 */
export function grantsAnyUnder(
  abilities: Capability[],
  pattern: Capability,
): boolean {
  return abilities.some((a) => matches(pattern, a));
}

/**
 * Bir capability'nin modül id'si — formatın ilk segmenti (`<modül>.<kaynak>.<aksiyon>`).
 * Registry reconcile'ın "firma modüle sahip = entitlement'ın ilk segmenti modül id'sine
 * eşit" konvansiyonuyla aynı kural (SCHEMA.md §2.5).
 */
export function modulIdOf(cap: Capability): string {
  return cap.split(".")[0];
}

/**
 * Salt-okunur aksiyonlar. Bu kümede OLMAYAN her aksiyon YAZMA sayılır — bilinmeyen
 * ya da joker (`*`) aksiyon dahil (fail-closed; yeni bir aksiyon eklendiğinde
 * varsayılan olarak kısıtlı tarafta kalır).
 *
 * `disari_aktar` bilinçli olarak OKUMA'dır: modülü dondurulmuş bir firma bile kendi
 * verisini dışa aktarabilmelidir (veri taşınabilirliği).
 */
export const OKUMA_AKSIYONLARI: ReadonlySet<string> = new Set([
  "goruntule",
  "disari_aktar",
]);

/**
 * Bu capability bir YAZMA işlemi mi? (`<modül>.<kaynak>.<aksiyon>` → aksiyon bakılır.)
 *
 * Dondurulmuş modül (tenant_module.durum = 'donduruldu') salt-okunurdur: okuma
 * capability'leri geçer, yazma capability'leri reddedilir. Kural burada, saf pakette
 * durur ki API (AbilityService) ve web (useAbility) aynı mantığı kullansın — drift olmaz.
 */
export function yazmaCapabilityMi(cap: Capability): boolean {
  const aksiyon = cap.split(".")[2];
  return aksiyon === undefined || !OKUMA_AKSIYONLARI.has(aksiyon);
}

/**
 * Bir menü/UI öğesinin görünür olup olmadığını simetrik biçimde kontrol eder.
 *
 * Hem `capOrPattern` hem de her bir `ability` joker içerebilir; hangi tarafın
 * joker olduğu belli değilse (örn. hem manifest hem ability pattern olabilir)
 * her iki yönde de `matches` denenir:
 *   - `matches(ability, capOrPattern)`: ability joker ise (örn. platform_admin
 *     bağlamında somut olmayan geniş yetkiler) capOrPattern'i kapsar mı?
 *   - `matches(capOrPattern, ability)`: capOrPattern joker ise (manifest'teki
 *     `qr.urun.*` gibi) ability'i kapsar mı?
 *
 * @param abilities   Kullanıcının ability listesi (somut olabilir veya joker
 *                    içerebilir; platform_admin => ['*'])
 * @param capOrPattern Kontrol edilecek capability veya pattern
 */
export function visibleFor(
  abilities: Capability[],
  capOrPattern: Capability,
): boolean {
  return abilities.some(
    (a) => matches(a, capOrPattern) || matches(capOrPattern, a),
  );
}
