import { z } from "zod";

// ---------------------------------------------------------------------------
// PUT /moduller/:id/ayarlar (MODULE-STANDARD §1.17 "Modül Platform Ayarları & Kota")
// Kablo seviyesi: düz key→ilkel değer objesi (platformAyarSemasi + kotaSemasi key'leri
// aynı düz nesnede). Semantik doğrulama (manifest'e göre tip/min/max + bilinmeyen key
// reddi) servis katmanında — firmalar.zod.ts ModulAyarGuncelleSchema ile aynı desen.
// ---------------------------------------------------------------------------

export const ModulPlatformAyarGuncelleSchema = z.object({
  ayarlar: z.record(
    z.string().min(1),
    z.union([z.number(), z.boolean(), z.string(), z.null()]),
  ),
});

export type ModulPlatformAyarGuncelleDto = z.infer<typeof ModulPlatformAyarGuncelleSchema>;
