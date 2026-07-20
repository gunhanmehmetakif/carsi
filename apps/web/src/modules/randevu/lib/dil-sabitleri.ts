/**
 * Randevu modülü — desteklenen dil kodları (sabit liste, serbest dil kodu girişi YOK).
 * Backend `lib/dil-sabitleri.ts` ile birebir; firma/platform dil seçimi bu 3 dille sınırlı.
 */
export const DESTEKLENEN_DILLER = [
  { kod: 'tr', ad: 'Türkçe' },
  { kod: 'en', ad: 'İngilizce' },
  { kod: 'ar', ad: 'Arapça' },
] as const;

export type DesteklenenDilKodu = (typeof DESTEKLENEN_DILLER)[number]['kod'];

export function dilAdi(kod: string): string {
  return DESTEKLENEN_DILLER.find((d) => d.kod === kod)?.ad ?? kod.toUpperCase();
}
