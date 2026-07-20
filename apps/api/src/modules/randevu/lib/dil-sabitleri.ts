/**
 * Randevu modülü — desteklenen dil kodları (sabit liste, serbest ISO 639-1 girişi YOK).
 * Kurucu kararı: firma/platform dil seçimi bu 3 dille sınırlı; DTO'lar bu enum'u kullanır.
 */
export const DESTEKLENEN_DIL_KODLARI = ["tr", "en", "ar"] as const;
export type DesteklenenDilKodu = (typeof DESTEKLENEN_DIL_KODLARI)[number];
