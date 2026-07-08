/**
 * TR il/ilçe statik veri — cascading il→ilçe select için (MODULE-STANDARD §1.10).
 * Kaynak: eski bul.kodbox.com.tr panelinin üretimde kullanılmış cities.json'ı
 * (backend'deki apps/api/src/modules/musteri-bulma/data/tr-konumlar.json ile
 * birebir aynı dosya — koordinat verisi uydurulmamıştır).
 *
 * Not: Bu dosya yalnız dropdown'ları doldurmak için kullanılır; gerçek koordinat
 * resolve'u server-side yapılır (client çıplak lat/lng göndermez).
 */
import trKonumlarData from './tr-konumlar.json';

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

export function ilceleriGetir(ilSlug: string): TrIlce[] {
  return trKonumlar.find((il) => il.slug === ilSlug)?.towns ?? [];
}
