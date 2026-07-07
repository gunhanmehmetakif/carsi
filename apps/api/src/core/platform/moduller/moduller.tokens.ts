/**
 * MODUL_OZET_PROVIDERS — kayıtlı `ModulOzetProvider`lerin toplandığı DI token'ı
 * (MODULE-STANDARD.md "Modül Özeti" bölümü). Yeni bir iş modülü kendi
 * `*.ozet.ts` sağlayıcısını export ettikten sonra, bu dosyadaki factory'nin
 * `inject` listesine eklenir.
 */
export const MODUL_OZET_PROVIDERS = "MODUL_OZET_PROVIDERS";
