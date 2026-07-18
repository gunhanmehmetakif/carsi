/**
 * Hesap (me) DTO sözleşmesi — BACKEND.md §5.5.
 * Endpoints: /me, /me/abilities, /me/profil, /me/sifre, /me/oturumlar,
 *            /me/oturumlar/:id, /me/2fa/{enroll,verify,recovery}.
 */
import type { UserRol } from "../enums.js";

/** GET /me — profil + rol + tenant. */
export interface MeDto {
  id: string;
  ad: string;
  eposta: string;
  rol: UserRol;
  tenantId: string | null;
  profilResimUrl: string | null;
  ikiFaAktif: boolean;
}

/**
 * GET /me/abilities — efektif capability listesi (Entitlement ∩ Grant).
 * Sunucuda her istekte hesaplanır; token'a gömülmez (prd.md).
 * platform_admin için ["*"] gelebilir (motor dışı; tüm platform yetkisi).
 *
 * Modül durumu (MODULE-STANDARD §1.4) burada da yansır:
 *   - gizli/silindi modüllerin capability'leri `capabilities` içinde HİÇ GELMEZ
 *     (UI o modülü tamamen görmez).
 *   - donduruldu modüllerin capability'leri gelir (okuma sayfaları görünmeli), ama
 *     modül id'si `dondurulmusModuller`da listelenir → istemci o modülün YAZMA
 *     capability'lerini gizler. Sunucu zaten yazmayı 403'ler; bu yalnız butonun
 *     hiç basılmaması içindir (üç katmanlı gizleme).
 */
export interface AbilitiesDto {
  capabilities: string[];
  /** Salt-okunur (dondurulmuş) modüllerin id listesi. */
  dondurulmusModuller: string[];
}

/** PATCH /me/profil. */
export interface UpdateProfilRequestDto {
  ad?: string;
  profilResimUrl?: string | null;
}

/** POST /me/sifre. */
export interface ChangeSifreRequestDto {
  eskiSifre: string;
  yeniSifre: string;
}

/** GET /me/oturumlar — aktif session/cihaz (Seçenek A; prd.md). */
export interface OturumDto {
  id: string;
  userAgent: string | null;
  ip: string | null;
  sonAktiviteAt: string | null;
  createdAt: string;
  /** İstek sahibinin mevcut oturumu mu. */
  buCihaz: boolean;
}

/** POST /me/2fa/enroll yanıtı (TOTP enrollment — Faz 2). */
export interface TwoFaEnrollResponseDto {
  /** otpauth:// URI (QR kodu için). */
  otpauthUri: string;
  /** Manuel giriş için base32 secret. */
  secret: string;
}

/** POST /me/2fa/verify isteği (enrollment doğrulama). */
export interface TwoFaVerifyRequestDto {
  kod: string;
}

/** POST /me/2fa/verify yanıtı — etkinleştirme sonrası kurtarma kodları (bir kez gösterilir). */
export interface TwoFaVerifyResponseDto {
  kodlar: string[];
}

/**
 * İkinci faktör doğrulama girdisi — hassas işlemlerde ortak (2FA kaldır/yenile,
 * firma/modül silme). Doğrulama: TOTP kodu **veya** kurtarma kodu **veya**
 * (e-posta doğrulama kodu + hesap şifresi). En az biri sağlanmalıdır (sunucu
 * doğrular).
 */
export interface IkinciFaktorDto {
  /** 6 haneli TOTP kodu. */
  totpKodu?: string;
  /** 10 karakterlik kurtarma kodu. */
  kurtarmaKodu?: string;
  /** E-postaya gönderilen 6 haneli doğrulama kodu (şifre ile birlikte). */
  epostaKodu?: string;
  /** E-posta kodu ile birlikte gönderilen hesap şifresi. */
  sifre?: string;
}

/** POST /me/2fa/recovery isteği — ikinci faktör ile kurtarma kodu yenileme. */
export type TwoFaRecoveryRequestDto = IkinciFaktorDto;

/** POST /me/2fa/recovery yanıtı — kurtarma kodları (bir kez gösterilir). */
export interface TwoFaRecoveryResponseDto {
  kodlar: string[];
}

/** DELETE /me/2fa isteği — 2FA kaldırma (ikinci faktör). */
export type Disable2FaRequestDto = IkinciFaktorDto;

/** POST /me/2fa/email-code yanıtı — kod e-postaya kuyruğa alındı. */
export interface TwoFaEmailCodeResponseDto {
  gonderildi: boolean;
}
