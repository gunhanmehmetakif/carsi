/**
 * Me endpoint DTO şemaları (Zod) — BACKEND.md §5.5.
 * PATCH /me/profil | POST /me/sifre | POST /me/2fa/enroll|verify|recovery
 */
import { z } from "zod";
import { SifreSchema } from "./auth.dto";

/** PATCH /me/profil */
export const UpdateProfilSchema = z.object({
  ad: z.string().min(1, "Ad boş olamaz").max(100, "Ad en fazla 100 karakter olabilir").optional(),
  profilResimUrl: z.string().url("Geçerli bir URL girin").nullable().optional(),
});
export type UpdateProfilDto = z.infer<typeof UpdateProfilSchema>;

/** POST /me/sifre */
export const ChangeSifreSchema = z.object({
  eskiSifre: z.string().min(1, "Eski şifre gereklidir"),
  yeniSifre: SifreSchema,
});
export type ChangeSifreDto = z.infer<typeof ChangeSifreSchema>;

/**
 * POST /me/2fa/verify — doğrulama kodu.
 * POST /me/2fa/recovery — kurtarma kodu yenileme için güncel TOTP kodu.
 */
export const TwoFaVerifySchema = z.object({
  kod: z
    .string()
    .length(6, "Doğrulama kodu 6 haneli olmalıdır")
    .regex(/^\d{6}$/, "Doğrulama kodu yalnızca rakamdan oluşmalıdır"),
});
export type TwoFaVerifyDto = z.infer<typeof TwoFaVerifySchema>;

/**
 * İkinci faktör alanları — hassas işlemlerde ortak kullanılır (2FA kaldır/yenile,
 * firma/modül silme). Doğrulama: TOTP kodu **veya** kurtarma kodu **veya**
 * (e-posta doğrulama kodu + hesap şifresi).
 */
export const ikinciFaktorShape = {
  totpKodu: z
    .string()
    .regex(/^\d{6}$/, "TOTP kodu 6 haneli olmalıdır")
    .optional(),
  kurtarmaKodu: z
    .string()
    .regex(/^[0-9A-Fa-f]{10}$/, "Geçersiz kurtarma kodu")
    .optional(),
  epostaKodu: z
    .string()
    .regex(/^\d{6}$/, "E-posta kodu 6 haneli olmalıdır")
    .optional(),
  sifre: z.string().min(1, "Şifre gerekli").optional(),
} as const;

/** En az bir geçerli faktör sağlanmış mı? (e-posta kodu şifre ile birlikte) */
export const ikinciFaktorGecerli = (d: {
  totpKodu?: string;
  kurtarmaKodu?: string;
  epostaKodu?: string;
  sifre?: string;
}): boolean =>
  !!d.totpKodu || !!d.kurtarmaKodu || (!!d.epostaKodu && !!d.sifre);

export const IKINCI_FAKTOR_MESAJ =
  "Doğrulama için TOTP kodu, kurtarma kodu veya e-posta kodu + şifre girin";

/** DELETE /me/2fa — 2FA kaldırma (ikinci faktör zorunlu). */
export const Disable2FaSchema = z
  .object(ikinciFaktorShape)
  .refine(ikinciFaktorGecerli, {
    message: IKINCI_FAKTOR_MESAJ,
    path: ["totpKodu"],
  });
export type Disable2FaDto = z.infer<typeof Disable2FaSchema>;

/** POST /me/2fa/recovery — kurtarma kodlarını yenile (ikinci faktör zorunlu). */
export const RecoveryRegenerateSchema = z
  .object(ikinciFaktorShape)
  .refine(ikinciFaktorGecerli, {
    message: IKINCI_FAKTOR_MESAJ,
    path: ["totpKodu"],
  });
export type RecoveryRegenerateDto = z.infer<typeof RecoveryRegenerateSchema>;
