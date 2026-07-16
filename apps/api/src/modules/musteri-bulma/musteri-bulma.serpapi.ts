/**
 * SerpAPI `google_maps` motoru istemcisi (BACKEND.md dış entegrasyon deseni).
 *
 * Gerçek parametreler (serpapi.com/google-maps-api, doğrulanmış — 2026-07):
 *   q            → arama sorgusu (sektör)
 *   ll           → "@lat,lng,zoomz" — arama alanı RADIUS parametresi YOK, zoom ile belirlenir
 *   type=search  → arama sonucu listesi (place detay değil)
 *   hl, gl       → dil/ülke (tr, tr)
 *   start        → sayfalama offset'i: 0, 20, 40... (sayfa başı ~20 sonuç)
 *
 * Sonraki sayfanın varlığı TAHMİN EDİLMEZ: yanıttaki `serpapi_pagination.next`
 * alanına bakılır. "Sayfa 20 sonuç döndüyse devamı vardır" tahmini yanlıştı —
 * ölçümde son sayfa 19 sonuç döndürüyor, dolu sayfa da her zaman 20 değil.
 *
 * SERPAPI_KEY platform geneli tek env secret (DEPLOY.md §3 — koda gömülmez).
 *
 * Sayfalama artık BURADA döngü olarak yapılmaz — `serpApiTekSayfa` tek bir sayfa
 * çağırır; döngü + kota kontrolü + bölge filtresi worker.ts'te (her sayfa = 1 kota
 * birimi, çünkü SerpAPI istek başına ücretlendirir — bkz. musteri-bulma.manifest.ts
 * kotaSemasi).
 *
 * DİKKAT — `ll` zoom'u bir YARIÇAP DEĞİLDİR: Google'a "şuraya odaklan" der, sonuç
 * kümesini oraya hapsetmez. Doğrulanmış: Bandırma koordinatlı gerçek bir aramada
 * 120 sonucun 14'ü Bursa/İstanbul/Yalova/Aydın'dan geldi. Bölge kısıtı bu dosyada
 * değil, dönen adresler üzerinden uygulanır (musteri-bulma.konum.ts).
 */

const SERPAPI_BASE_URL = process.env.SERPAPI_BASE_URL ?? "https://serpapi.com/search";
export const SAYFA_BASI_SONUC = 20;
const SAYFA_TIMEOUT_MS = 20_000;

/**
 * Tarama noktası başına azami sayfa — EMNİYET FRENİ, normal durdurucu değil.
 *
 * Aramayı asıl durduran iki şey var (worker.ts): (1) sayfada hedef bölgeden tek
 * sonuç bile çıkmaması, (2) kotanın bitmesi. Bu tavan yalnız ikisi de beklenmedik
 * biçimde çalışmazsa tek bir aramanın aylık kotayı yemesini engeller — pratikte
 * devreye girmez (Google Maps bir sorgu için ~120 sonuçtan fazlasını nadiren döndürür).
 */
export const MAX_SAYFA_NOKTA_BASI = 50;

/**
 * Tarama noktası (ilçe) ölçeğinde sabit zoom.
 *
 * Kullanıcıdan yarıçap SORULMUYOR: `ll` zoom'u Google'a verilen bir odak ipucudur,
 * sert bir yarıçap sınırı değildir — 5 km seçilse bile başka ilden sonuç dönebiliyordu.
 * Coğrafi kısıt artık adres üzerinden uygulanıyor (musteri-bulma.konum.ts), zoom
 * yalnız "bu ilçeye odaklan" demek için duruyor.
 *
 * 13 DEĞERİ ÖLÇÜMLE SEÇİLDİ (Bandırma / "diş hekimi", gerçek API — 2026-07):
 *   zoom 11 → 8 istek, 48 lead, 151 ham   (pahalı, üstelik daha az lead)
 *   zoom 12 → 5 istek, 51 lead,  99 ham
 *   zoom 13 → 4 istek, 51 lead,  67 ham   ← aynı lead, daha az istek + daha az çöp
 *   zoom 14 → 4 istek, 49 lead,  59 ham   (fazla dar, lead kaybı başlıyor)
 * Zoom düştükçe Google odağı genişletip uzak il sonuçlarını araya karıştırıyor;
 * bu sonuçlar bölge filtresinde zaten eleniyor, yani yalnız kota yakıyor.
 */
export const ILCE_ZOOM = 13;

export interface SerpApiPlace {
  isim: string;
  telefon: string | null;
  adres: string | null;
  website: string | null;
  rating: number | null;
  yorumSayisi: number | null;
  gps: string | null;
  tip: string | null;
}

interface SerpApiLocalResult {
  title?: string;
  phone?: string;
  address?: string;
  website?: string;
  rating?: number;
  reviews?: number;
  gps_coordinates?: { latitude?: number; longitude?: number };
  type?: string;
}

interface SerpApiResponse {
  local_results?: SerpApiLocalResult[];
  /** SerpAPI'nin kendi sayfalama sinyali — `next` yoksa sonraki sayfa yok. */
  serpapi_pagination?: { next?: string };
  /**
   * `id` FATURALANAN aramayı tanımlar. Cache isabetinde ORİJİNAL aramanın id'si döner
   * — kota kararı bunun üzerine kurulur (bkz. SerpApiSayfaSonuc.serpApiAramaId).
   */
  search_metadata?: { id?: string };
  error?: string;
}

function haritaSonucDonustur(r: SerpApiLocalResult): SerpApiPlace | null {
  if (!r.title) return null;
  const gps =
    r.gps_coordinates?.latitude != null && r.gps_coordinates?.longitude != null
      ? `${r.gps_coordinates.latitude},${r.gps_coordinates.longitude}`
      : null;
  return {
    isim: r.title,
    telefon: r.phone ?? null,
    adres: r.address ?? null,
    website: r.website ?? null,
    rating: r.rating ?? null,
    yorumSayisi: r.reviews ?? null,
    gps,
    tip: r.type ?? null,
  };
}

export interface SerpApiSayfaSonuc {
  sonuclar: SerpApiPlace[];
  /** SerpAPI `serpapi_pagination.next` döndüyse sonraki sayfa var. */
  hasNext: boolean;
  /**
   * `search_metadata.id` — SerpAPI'de FATURALANAN aramanın kimliği; kota kararının
   * dayanağı. null → metadata gelmedi.
   *
   * NEDEN BU ALAN: SerpAPI aynı parametreli aramayı ~1 saat cache'ler ve cache'ten
   * döneni FATURALAMAZ. Ölçüldü (2026-07, gerçek hesap `this_month_usage`):
   *   ilk kez sorulan sorgu      → +1
   *   aynı sorgu 3 kez tekrar    → +0   (üç yanıtın da id'si BİRİNCİNİNKİYLE AYNI)
   *   aynı sorgu + no_cache=true → +1   (yeni id)
   * Yani id, "SerpAPI bunun için para aldı mı"nın kesin göstergesi: id'yi ilk kez
   * görüyorsak taze bir arama yapılmış ve faturalanmıştır; aynı id tekrar geldiyse
   * cache'tir ve bedavadır.
   *
   * Zaman/`created_at` ile tespit DENENDİ ve ELENDİ: cache yanıtı orijinal aramanın
   * created_at'ini taşır, dolayısıyla aramayı birkaç saniye sonra tekrarlayınca
   * "taze" görünüyor ve fazladan charge ediliyordu (gerçek API ile yakalandı).
   * Kararı worker verir (Redis'te id görüldü mü) — bu dosya durumsuz kalır.
   */
  serpApiAramaId: string | null;
}

/**
 * SerpAPI google_maps motorunu TEK bir sayfa için çağırır (kota birimi = 1 istek).
 * Hata (network/HTTP/API) fırlatır — çağıran (worker) "bu sayfa charge edilmedi"
 * kararını burada verir (plan kararı b: başarısız istek fatura edilmez).
 */
export async function serpApiTekSayfa(params: {
  sektor: string;
  lat: number;
  lng: number;
  zoom: number;
  start: number;
}): Promise<SerpApiSayfaSonuc> {
  const apiKey = process.env.SERPAPI_KEY;
  if (!apiKey) throw new Error("SERPAPI_KEY tanımlı değil");

  const url = new URL(SERPAPI_BASE_URL);
  url.searchParams.set("engine", "google_maps");
  url.searchParams.set("type", "search");
  url.searchParams.set("q", params.sektor);
  url.searchParams.set("ll", `@${params.lat},${params.lng},${params.zoom}z`);
  url.searchParams.set("hl", "tr");
  url.searchParams.set("gl", "tr");
  url.searchParams.set("start", String(params.start));
  url.searchParams.set("api_key", apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SAYFA_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`SerpAPI HTTP ${res.status}`);

    const data = (await res.json()) as SerpApiResponse;
    if (data.error) throw new Error(`SerpAPI: ${data.error}`);

    const sonuclar = (data.local_results ?? [])
      .map(haritaSonucDonustur)
      .filter((r): r is SerpApiPlace => r !== null);

    return {
      sonuclar,
      hasNext: Boolean(data.serpapi_pagination?.next),
      serpApiAramaId: data.search_metadata?.id ?? null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Website sınıflandırma — SerpAPI `website` alanı gerçek site mi, yoksa sosyal
// medya/pazaryeri profili mi? (n8n workflow referansı: "website" facebook/
// instagram/trendyol/hepsiburada ise gerçek site değildir, kazınmaz.)
// ---------------------------------------------------------------------------

/** `veri` jsonb'deki sosyal alan anahtarları — musteri-bulma.enrichment.ts ile birebir. */
export type SosyalAlanKey =
  | "webFacebook"
  | "webInstagram"
  | "webX"
  | "webLinkedin"
  | "webYoutube"
  | "webTiktok"
  | "webPinterest"
  | "webSnapchat"
  | "webWhatsapp";

const SOSYAL_DOMAIN_ESLEME: [RegExp, SosyalAlanKey][] = [
  [/(^|\.)facebook\.com/i, "webFacebook"],
  [/(^|\.)instagram\.com/i, "webInstagram"],
  [/(^|\.)(twitter\.com|x\.com)/i, "webX"],
  [/(^|\.)linkedin\.com/i, "webLinkedin"],
  [/(^|\.)(youtube\.com|youtu\.be)/i, "webYoutube"],
  [/(^|\.)tiktok\.com/i, "webTiktok"],
  [/(^|\.)pinterest\.[a-z.]+/i, "webPinterest"],
  [/(^|\.)snapchat\.com/i, "webSnapchat"],
  [/(^|\.)(wa\.me|api\.whatsapp\.com)/i, "webWhatsapp"],
];

/** Pazaryeri/harici platform — gerçek site değil ama tanınan bir sosyal alanı da yok. */
const PAZARYERI_DESENI =
  /(^|\.)(trendyol\.com|hepsiburada\.com|n11\.com|sahibinden\.com|amazon\.com\.tr|gittigidiyor\.com|google\.com\/maps|maps\.google\.)/i;

export interface WebsiteSiniflandirmaSonuc {
  tur: "gercek" | "sosyal" | "pazaryeri";
  /** tur="gercek" → kazınacak URL; diğerlerinde null (kazıma yapılmaz). */
  gercekSite: string | null;
  /** tur="sosyal" → veri jsonb'de doğrudan doldurulacak alan + değer. */
  sosyalAlan?: { key: SosyalAlanKey; value: string };
}

/**
 * SerpAPI `website` alanını sınıflandırır. Sosyal/pazaryeri linkleri login-duvarlı
 * olduğundan kazınmaz — sosyal olan ilgili `veri` alanına direkt yazılır, pazaryeri
 * olan yalnız "gerçek site değil" olarak işaretlenir (website boş kalır).
 */
export function websiteSiniflandir(website: string | null): WebsiteSiniflandirmaSonuc {
  if (!website) return { tur: "gercek", gercekSite: null };

  let hostname: string;
  try {
    hostname = new URL(website.startsWith("http") ? website : `https://${website}`).hostname;
  } catch {
    return { tur: "gercek", gercekSite: website };
  }

  for (const [desen, key] of SOSYAL_DOMAIN_ESLEME) {
    if (desen.test(hostname) || desen.test(website)) {
      return { tur: "sosyal", gercekSite: null, sosyalAlan: { key, value: website } };
    }
  }

  if (PAZARYERI_DESENI.test(hostname) || PAZARYERI_DESENI.test(website)) {
    return { tur: "pazaryeri", gercekSite: null };
  }

  return { tur: "gercek", gercekSite: website };
}
