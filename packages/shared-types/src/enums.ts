/**
 * Çekirdek enum'lar — SCHEMA.md §0.3 ile birebir.
 * Terim sözlüğü (prd.md): kod/enum bağlamında DAİMA sol taraftaki kanonik değer
 * kullanılır; "super admin / firma admini / firma çalışanı" yalnız insan-dili etikettir.
 */

/** Kullanıcı rolü (SCHEMA §0.3 user_rol). */
export const UserRol = {
  /** "super admin" / platform yöneticisi (ben). tenant_id = NULL. */
  PLATFORM_ADMIN: "platform_admin",
  /** "firma admini". */
  TENANT_ADMIN: "tenant_admin",
  /** "firma çalışanı". */
  TENANT_USER: "tenant_user",
} as const;
export type UserRol = (typeof UserRol)[keyof typeof UserRol];

/** Firma durumu (tenant_durum). */
export const TenantDurum = {
  AKTIF: "aktif",
  DONDURULDU: "donduruldu",
} as const;
export type TenantDurum = (typeof TenantDurum)[keyof typeof TenantDurum];

/** Firma-modül durumu — kaldırma 3 mod (+aktif) (tenant_module_durum). */
export const TenantModuleDurum = {
  AKTIF: "aktif",
  DONDURULDU: "donduruldu", // Mod 2: salt-okunur
  GIZLI: "gizli", // Mod 3: askıya alma
  SILINDI: "silindi", // Mod 1: tam silme (30 gün çöp kutusu)
} as const;
export type TenantModuleDurum =
  (typeof TenantModuleDurum)[keyof typeof TenantModuleDurum];

/** Auth token tipi (token_tip). */
export const TokenTip = {
  KURULUM: "kurulum",
  SIFIRLAMA: "sifirlama",
} as const;
export type TokenTip = (typeof TokenTip)[keyof typeof TokenTip];

/** QR ürün durumu (urun_durum). */
export const UrunDurum = {
  GORUNUR: "gorunur",
  TUKENDI: "tukendi",
  GIZLI: "gizli",
} as const;
export type UrunDurum = (typeof UrunDurum)[keyof typeof UrunDurum];

/** Duyuru durumu (duyuru_durum). */
export const DuyuruDurum = {
  AKTIF: "aktif",
  TASLAK: "taslak",
} as const;
export type DuyuruDurum = (typeof DuyuruDurum)[keyof typeof DuyuruDurum];

/** Garson çağrı durumu (cagri_durum). */
export const CagriDurum = {
  YENI: "yeni",
  ILGILENILDI: "ilgilenildi",
} as const;
export type CagriDurum = (typeof CagriDurum)[keyof typeof CagriDurum];

/** E-posta gönderim durumu (email_durum). */
export const EmailDurum = {
  KUYRUKTA: "kuyrukta",
  GONDERILDI: "gonderildi",
  BASARISIZ: "basarisiz",
  DEAD_LETTER: "dead_letter",
} as const;
export type EmailDurum = (typeof EmailDurum)[keyof typeof EmailDurum];

/** Sistem uyarı önem derecesi (alert_severity). */
export const AlertSeverity = {
  INFO: "info",
  UYARI: "uyari",
  KRITIK: "kritik",
} as const;
export type AlertSeverity = (typeof AlertSeverity)[keyof typeof AlertSeverity];

/** Çöp kutusu kayıt türü (trash_tur). */
export const TrashTur = {
  FIRMA: "firma",
  MODUL_VERI: "modul_veri",
} as const;
export type TrashTur = (typeof TrashTur)[keyof typeof TrashTur];
