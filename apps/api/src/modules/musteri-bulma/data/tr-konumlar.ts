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

export interface KonumResolveSonuc {
  il: string;
  ilce: string;
  lat: number;
  lng: number;
}

/** İl+ilçe slug'ından koordinat resolve eder. Bulunamazsa null (controller 400 döner). */
export function konumResolve(ilSlug: string, ilceSlug: string): KonumResolveSonuc | null {
  const il = trKonumlar.find((i) => i.slug === ilSlug);
  if (!il) return null;
  const ilce = il.towns.find((t) => t.slug === ilceSlug);
  if (!ilce) return null;
  return { il: il.name, ilce: ilce.name, lat: ilce.latitude, lng: ilce.longitude };
}
