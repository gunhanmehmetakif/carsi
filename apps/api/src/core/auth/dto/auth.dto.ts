/**
 * Auth endpoint DTO şemaları (Zod) — BACKEND.md §5.5, SECURITY.md §2.
 * POST /auth/login | forgot | reset | setup
 */
import { z } from "zod";

/**
 * Şifre kuralı (SECURITY.md §2): min 10 karakter, en az 1 harf + 1 rakam.
 * Türkçe harfler de dahil (ğüşıöç…).
 */
export const SifreSchema = z
  .string()
  .min(10, "Şifre en az 10 karakter olmalıdır")
  .refine(
    (s) => /[a-zA-ZğüşıöçĞÜŞİÖÇ]/.test(s),
    "Şifre en az bir harf içermelidir",
  )
  .refine((s) => /\d/.test(s), "Şifre en az bir rakam içermelidir");

/** POST /auth/login */
export const LoginSchema = z.object({
  eposta: z.string().email("Geçerli bir e-posta adresi girin"),
  sifre: z.string().min(1, "Şifre gereklidir"),
  beniHatirla: z.boolean().optional(),
});
export type LoginDto = z.infer<typeof LoginSchema>;

/** POST /auth/forgot */
export const ForgotSchema = z.object({
  eposta: z.string().email("Geçerli bir e-posta adresi girin"),
});
export type ForgotDto = z.infer<typeof ForgotSchema>;

/** POST /auth/reset */
export const ResetSchema = z.object({
  token: z.string().min(1, "Token gereklidir"),
  yeniSifre: SifreSchema,
});
export type ResetDto = z.infer<typeof ResetSchema>;

/** POST /auth/setup */
export const SetupSchema = z.object({
  token: z.string().min(1, "Token gereklidir"),
  yeniSifre: SifreSchema,
});
export type SetupDto = z.infer<typeof SetupSchema>;
