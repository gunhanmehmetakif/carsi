/**
 * MODUL_RAPOR_PROVIDERS — kayıtlı `ModulRaporProvider`lerin toplandığı DI
 * token'ı (MODULE-STANDARD.md §1.16 "Modül İşlem Günlüğü & Raporları"). Yeni
 * bir iş modülü kendi `*.rapor.ts` sağlayıcısını (opsiyonel) export ettikten
 * sonra, bu dosyadaki factory'nin `inject` listesine eklenir.
 */
export const MODUL_RAPOR_PROVIDERS = "MODUL_RAPOR_PROVIDERS";
