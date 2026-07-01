/**
 * API yanıt zarfı — BACKEND.md §5.2.
 * Başarı: { data, meta? }  ·  Hata: { error }
 */

/** Sayfalama meta'sı (BACKEND.md §5.3). */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Genel meta zarfı — sayfalama veya serbest alanlar. */
export type ResponseMeta = Partial<PaginationMeta> & Record<string, unknown>;

/** Başarı yanıtı. */
export interface ApiSuccess<T> {
  data: T;
  meta?: ResponseMeta;
}

/** Standart hata kodları (BACKEND.md §5.2). */
export type ApiErrorCode =
  | "UNAUTHENTICATED" // 401
  | "FORBIDDEN" // 403
  | "VALIDATION" // 422 (alan bazlı details)
  | "NOT_FOUND" // 404
  | "CONFLICT" // 409 (slug / eposta)
  | "RATE_LIMITED" // 429
  | "TWO_FA_REQUIRED" // 403 (yıkıcı işlem)
  | "INTERNAL"; // 500

/** Alan bazlı doğrulama detayları (zod → RHF setError eşlemesi). */
export type ValidationDetails = Record<string, string[]>;

/** Hata gövdesi. */
export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  details?: ValidationDetails | Record<string, unknown>;
}

/** Hata yanıtı. */
export interface ApiError {
  error: ApiErrorBody;
}

/** Birleşik yanıt tipi. */
export type ApiResponse<T> = ApiSuccess<T> | ApiError;

/** Hata kodu → HTTP statüsü eşlemesi (referans). */
export const API_ERROR_HTTP_STATUS: Record<ApiErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  VALIDATION: 422,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  TWO_FA_REQUIRED: 403,
  INTERNAL: 500,
};

/** Standart liste sorgu parametreleri (BACKEND.md §5.3). */
export interface ListQuery {
  page?: number;
  limit?: number;
  /** "created_at:desc" biçimi. */
  sort?: string;
  /** Serbest arama. */
  q?: string;
}
