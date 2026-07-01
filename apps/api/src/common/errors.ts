/**
 * Uygulama hata sınıfı ve yardımcı fonksiyonlar (BACKEND.md §5.2).
 *
 * `AppError` — AllExceptionsFilter tarafından tanınır ve uygun HTTP kodu ile yanıt üretir.
 * Hata kodları: UNAUTHENTICATED (401), FORBIDDEN (403), NOT_FOUND (404),
 *   CONFLICT (409), VALIDATION (422), RATE_LIMITED (429), TWO_FA_REQUIRED (403), INTERNAL (500).
 */

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public override readonly message: string,
    public readonly details?: Record<string, string> | unknown,
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "AppError";
    // V8 stack trace desteği
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }
}

/** 401 — kimlik doğrulaması gerekiyor. */
export function unauthenticated(
  message = "Kimlik doğrulaması gerekiyor",
): AppError {
  return new AppError("UNAUTHENTICATED", message, undefined, 401);
}

/** 403 — yetersiz yetki. */
export function forbidden(
  message = "Bu işlem için yetkiniz yok",
): AppError {
  return new AppError("FORBIDDEN", message, undefined, 403);
}

/** 404 — kayıt bulunamadı. */
export function notFound(message = "Kayıt bulunamadı"): AppError {
  return new AppError("NOT_FOUND", message, undefined, 404);
}

/** 409 — çakışma (örn. benzersiz kısıt ihlali). */
export function conflict(
  message = "Bu kayıt zaten mevcut",
): AppError {
  return new AppError("CONFLICT", message, undefined, 409);
}

/**
 * 422 — doğrulama hatası.
 * @param details Alan bazlı hata mesajları `{ alan: "mesaj" }` (RHF setError ile eşlenir).
 */
export function validation(
  details: Record<string, string>,
  message = "Doğrulama hatası",
): AppError {
  return new AppError("VALIDATION", message, details, 422);
}

/**
 * 403 — yıkıcı işlem için 2FA gerekiyor (BACKEND.md §5.2, prd.md Güvenlik).
 * Gövde: `{ onayAdi, totpKodu }` bekleniyor.
 */
export function twoFaRequired(
  message = "Bu işlem için iki faktörlü doğrulama gerekiyor",
): AppError {
  return new AppError("TWO_FA_REQUIRED", message, undefined, 403);
}

/** 429 — çok fazla istek (SECURITY.md §4 rate limit). */
export function rateLimited(
  message = "Çok fazla istek. Lütfen bekleyiniz.",
): AppError {
  return new AppError("RATE_LIMITED", message, undefined, 429);
}
