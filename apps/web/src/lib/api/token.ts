/**
 * Access token — TEK doğruluk kaynağı (single source of truth).
 *
 * Bellekte tutulan access token'ın sahibi burasıdır. `client.ts` (apiFetch/apiUpload)
 * ve `store.ts` (Zustand — reaktif UI + socket) bu modülü içe aktarır; kimse token'ı
 * kendi başına kopyalamaz. Böylece arka plan tazelemesi (401 → /auth/refresh) her yerde
 * aynı anda geçerli olur ve token asla "bayatlayamaz".
 *
 * Döngüsel bağımlılık yok: bu modül başka hiçbir uygulama modülünü import etmez.
 */

let accessToken: string | null = null;
const listeners = new Set<(token: string | null) => void>();

/** Geçerli access token (yoksa null). */
export function getAccessToken(): string | null {
  return accessToken;
}

/** Access token'ı günceller ve tüm aboneleri bilgilendirir. */
export function setAccessToken(token: string | null): void {
  if (token === accessToken) return;
  accessToken = token;
  for (const listener of listeners) listener(token);
}

/** Token değişimlerine abone ol. Dönen fonksiyon aboneliği iptal eder. */
export function subscribeAccessToken(
  listener: (token: string | null) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
