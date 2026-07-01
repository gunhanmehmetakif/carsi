/**
 * Platform — Modüller (registry) DTO sözleşmesi — BACKEND.md §5.5 / GET /moduller.
 * Self-registered modüllerin manifest yansıması (salt görüntüleme).
 */

/** GET /moduller → kayıtlı modül kaydı. */
export interface ModuleRegistryDto {
  /** Manifest id (örn. "qr", "duyuru"). */
  id: string;
  ad: string;
  /** Kodda kayıtlı/aktif mi. */
  aktif: boolean;
  /** Sağladığı capability'ler (manifestten). */
  capabilities: string[];
  /** Toggle'lanabilir iç-özellikler. */
  icOzellikler: string[];
  /** Yayılan realtime event tipleri. */
  realtimeEventler: string[];
  /** Misafir yüzey ilan ediyor mu. */
  misafirYuzeyVar: boolean;
}

export type ModuleRegistryListeDto = ModuleRegistryDto[];
