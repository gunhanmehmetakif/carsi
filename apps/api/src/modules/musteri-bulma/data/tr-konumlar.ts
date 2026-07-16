/**
 * TR il/ilçe + lat/lng statik veri (MODULE-STANDARD §1.10 — server konum doğrulama).
 *
 * Kaynak: eski bul.kodbox.com.tr panelinin üretimde kullanılmış cities.json'ı
 * (C:/Users/MehmetAkif/projeler/bul.kodbox.com.tr/public/cities.json) — uyarlanmıştır,
 * yeniden üretilmemiştir (koordinat verisi uydurulmaz).
 *
 * Server, client'tan çıplak lat/lng KABUL ETMEZ: yalnız il+ilçe slug'ı alır, koordinatı
 * bu tablodan resolve eder (maliyet/güvenlik hijyeni — SerpAPI çağrısı ücretli).
 */
import trKonumlarData from "./tr-konumlar.json";

export interface TrIlce {
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
}

export interface TrIl {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  slug: string;
  towns: TrIlce[];
}

export const trKonumlar: TrIl[] = trKonumlarData as TrIl[];

/** SerpAPI'nin `ll` merkezine oturtulacağı tek bir tarama noktası. */
export interface TaramaNoktasi {
  ilce: string;
  lat: number;
  lng: number;
}

export interface HedefResolveSonuc {
  il: string;
  /** null → il geneli arama (kullanıcı ilçe seçmedi). */
  ilce: string | null;
  /** Sırayla taranacak koordinatlar; il geneli aramada ilin TÜM ilçeleri. */
  noktalar: TaramaNoktasi[];
}

/**
 * İl (+ opsiyonel ilçe) slug'ından hedef bölgeyi ve tarama noktalarını resolve eder.
 * Bulunamazsa null (controller 400 döner).
 *
 * İl geneli aramada neden il merkezinden TEK arama değil de her ilçeden ayrı arama:
 * SerpAPI `ll` zoom'u sert bir yarıçap değil, Google'a verilen bir odak ipucudur —
 * Google merkeze yakın sonuçları döndürüp uzağı atlar. Balıkesir merkezinden tek
 * arama, 100 km kuzeydeki Bandırma'yı büyük ölçüde kaçırır. Kapsamı kapatmanın
 * tek yolu her ilçeyi kendi koordinatından taramaktır (maliyeti: ilçe sayısı kadar
 * kat istek — bu yüzden panel arama öncesi tahmini istek sayısını gösterir).
 */
export function hedefResolve(ilSlug: string, ilceSlug?: string | null): HedefResolveSonuc | null {
  const il = trKonumlar.find((i) => i.slug === ilSlug);
  if (!il) return null;

  const noktaYap = (t: TrIlce): TaramaNoktasi => ({
    ilce: t.name,
    lat: t.latitude,
    lng: t.longitude,
  });

  if (!ilceSlug) {
    if (il.towns.length === 0) return null;
    return { il: il.name, ilce: null, noktalar: il.towns.map(noktaYap) };
  }

  const ilce = il.towns.find((t) => t.slug === ilceSlug);
  if (!ilce) return null;
  return { il: il.name, ilce: ilce.name, noktalar: [noktaYap(ilce)] };
}
