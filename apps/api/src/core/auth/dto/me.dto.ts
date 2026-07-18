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
 * DELETE /me/2fa — 2FA kaldırma.
 * Güncel TOTP kodu VEYA bir kurtarma kodu (10 hex karakter) gerekir; ikisinden
 * en az biri gönderilmelidir.
 */
export const Disable2FaSchema = z
  .object({
    kod: z
      .string()
      .regex(/^\d{6}$/, "Doğrulama kodu 6 haneli olmalıdır")
      .optional(),
    kurtarmaKodu: z
      .string()
      .regex(/^[0-9A-Fa-f]{10}$/, "Geçersiz kurtarma kodu")
      .optional(),
  })
  .refine((d) => !!d.kod || !!d.kurtarmaKodu, {
    message: "TOTP kodu veya kurtarma kodu gerekli",
    path: ["kod"],
  });
export type Disable2FaDto = z.infer<typeof Disable2FaSchema>;
