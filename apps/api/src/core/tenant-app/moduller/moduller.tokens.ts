/**
 * MODUL_NABIZ_PROVIDERS — kayıtlı `ModulNabizProvider`lerin toplandığı DI token'ı
 * (MODULE-STANDARD.md §1.18 "Modül Ana Sayfası (Hub) & Nabız").
 *
 * Platform tarafındaki `MODUL_OZET_PROVIDERS` (§1.14) ve `MODUL_RAPOR_PROVIDERS`
 * (§1.16) token'larıyla birebir aynı desen — core hiçbir modülü isimle bilmez.
 * Yeni bir iş modülü kendi `*.nabiz.ts` sağlayıcısını export ettikten sonra,
 * `moduller.module.ts`'teki factory'nin `inject` listesine eklenir.
 */
export const MODUL_NABIZ_PROVIDERS = "MODUL_NABIZ_PROVIDERS";
