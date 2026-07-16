/**
 * Bölge filtresi — SerpAPI sonucunun adresinden il/ilçe çıkarır ve aramanın
 * hedef bölgesiyle eşleştirir.
 *
 * NEDEN VAR: SerpAPI `ll` parametresindeki zoom, Google'a verilen bir ODAK
 * ipucudur, sert bir yarıçap sınırı DEĞİLDİR — Bandırma koordinatıyla yapılan
 * bir arama pekâlâ Bursa/İstanbul sonucu döndürür (doğrulanmış: 120 sonuçluk
 * gerçek bir Bandırma aramasında 14 kayıt başka ildendi). Bu yüzden coğrafi
 * kısıt burada, adres üzerinden uygulanır.
 *
 * Google Maps TR adreslerinde son virgül-segmenti daima "<posta kodu?> <İlçe>/<İl>"
 * biçimindedir:
 *   "İhsaniye, Hal Cd. No:12, 10200 Bandırma/Balıkesir"        → Bandırma / Balıkesir
 *   "Yalı, Okul Cd. No:18, 10500 Erdek/Balıkesir"               → Erdek / Balıkesir
 *   "Bandırma/Balıkesir"                                        → Bandırma / Balıkesir (posta kodu yok)
 *   "Sunullah, Ordu Cd. No:2, 10200 Balıkesir/Bandırma/Balıkesir" → Bandırma / Balıkesir (3 parça)
 * Bu yüzden "/" ile bölüp SONDAN ikinci parça ilçe, son parça il alınır.
 *
 * Adresi olmayan / bu kalıba uymayan kayıt bölgede olduğu DOĞRULANAMAZ sayılır
 * ve elenir (ürün kararı: listede ne varsa bölgededir).
 */

/**
 * Karşılaştırma için normalize eder: aksanları düşürür, Türkçe'ye özgü i/ı
 * ayrımını kapatır, boşlukları sadeleştirir.
 *
 * Aksan düşürme şart — Google adreslerinde "Nilüfer" bazen "Ni̇lüfer" (i + U+0307
 * birleşik nokta) olarak gelir; ham string karşılaştırması bunu kaçırır.
 * "İ" (U+0130) NFD ile "I" + U+0307'ye ayrışıp noktası düştüğü için otomatik
 * çözülür; "ı" (U+0131) ayrışmadığından elle eşlenir.
 */
export function konumNormalize(deger: string): string {
  return deger
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface AdresKonum {
  ilce: string;
  il: string;
}

/** Adresin son segmentinden "<İlçe>/<İl>" çıkarır. Kalıba uymuyorsa null. */
export function adresKonumCikar(adres: string | null): AdresKonum | null {
  if (!adres) return null;

  const sonSegment = adres.split(",").pop()?.trim();
  if (!sonSegment) return null;

  const parcalar = sonSegment
    .split("/")
    .map((p) => p.replace(/^\d{5}\s*/, "").trim())
    .filter(Boolean);
  if (parcalar.length < 2) return null;

  return { ilce: parcalar[parcalar.length - 2], il: parcalar[parcalar.length - 1] };
}

/**
 * İlçe adını karşılaştırılabilir hale getirir: Google "Yalova Merkez" derken
 * konum tablosu "Merkez" diyebilir — il adı öneki varsa atılır.
 */
function ilceKarsilastirmaAnahtari(ilce: string, il: string): string {
  const normalIlce = konumNormalize(ilce);
  const normalIl = konumNormalize(il);
  return normalIlce.startsWith(`${normalIl} `) ? normalIlce.slice(normalIl.length + 1) : normalIlce;
}

export interface HedefBolge {
  il: string;
  /** null → il geneli arama; yalnız il eşleşmesi aranır. */
  ilce: string | null;
}

/**
 * Sonuç hedef bölgede mi? İl geneli aramada yalnız il tutması yeter — Bandırma
 * koordinatından dönen bir Erdek sonucu "Balıkesir geneli" araması için geçerlidir.
 */
export function bolgeEslesiyorMu(adres: string | null, hedef: HedefBolge): boolean {
  const konum = adresKonumCikar(adres);
  if (!konum) return false;

  if (konumNormalize(konum.il) !== konumNormalize(hedef.il)) return false;
  if (!hedef.ilce) return true;

  return (
    ilceKarsilastirmaAnahtari(konum.ilce, hedef.il) ===
    ilceKarsilastirmaAnahtari(hedef.ilce, hedef.il)
  );
}

/**
 * Tekilleştirme anahtarı — SerpAPI sayfalar arasında aynı işletmeyi tekrar
 * döndürür (gerçek veride "NEV Bandırma Tıp Merkezi", "Bluedent", "IŞIK
 * FİDANCILIK" ikişer kez geldi). İl geneli aramada komşu ilçe noktaları da
 * aynı işletmeyi görebildiğinden fan-out'ta bu şart.
 */
export function leadAnahtari(lead: { isim: string; adres: string | null; gps: string | null }): string {
  return `${konumNormalize(lead.isim)}|${lead.gps ?? konumNormalize(lead.adres ?? "")}`;
}
