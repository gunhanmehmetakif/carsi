/**
 * API fetch client + /auth/refresh akışı (FRONTEND.md §4.1, §4.6).
 *
 * - Access token bellekte, TEK doğruluk kaynağı `./token` modülünde (store + client aynı).
 * - İstek `credentials: 'include'` (refresh httpOnly cookie).
 * - 401 → bir kez /auth/refresh dener → başarısızsa oturum temizlenir + /giris.
 * - JSON (apiFetch) ve multipart (apiUpload) aynı auth + refresh-retry + zarf mantığını paylaşır.
 * - Yanıt zarfı: { data, meta } / { error } (BACKEND.md §5.2; @kodbox/shared-types).
 */
import type { ApiError, ApiSuccess } from "@kodbox/shared-types";
import { getAccessToken, setAccessToken } from "./token";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001/api/v1";

// Token'ın tek sahibi ./token; geriye dönük uyum için buradan da re-export edilir.
export { getAccessToken, setAccessToken } from "./token";

let refreshPromise: Promise<boolean> | null = null;

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiError["error"],
  ) {
    super(body.message);
    this.name = "ApiRequestError";
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

/** JSON isteği için tek Request üretici (Authorization + zarf başlıkları). */
function jsonRequest(path: string, opts: RequestOptions): Promise<Response> {
  const headers = new Headers(opts.headers);
  headers.set("Accept", "application/json");
  if (opts.body !== undefined) headers.set("Content-Type", "application/json");
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  return fetch(`${API_BASE}${path}`, {
    ...opts,
    headers,
    credentials: "include",
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

/**
 * Oturumu tamamen kapat ve /giris'e yönlendir.
 *
 * KRİTİK: middleware yalnız non-httpOnly `kb_refresh`/`kb_role` marker cookie'lerine
 * bakar. Bunları temizlemezsek middleware hâlâ "girişli" sanıp /giris'i tekrar
 * panele atar → sonsuz reload döngüsü. Bu yüzden token + marker cookie'ler birlikte
 * temizlenir. Zaten /giris'teysek yönlendirme yapılmaz (döngü kırıcı).
 */
export function clearSessionAndRedirect(): void {
  setAccessToken(null);
  if (typeof document !== "undefined") {
    document.cookie = "kb_refresh=; path=/; max-age=0; SameSite=Lax";
    document.cookie = "kb_role=; path=/; max-age=0; SameSite=Lax";
  }
  if (typeof window !== "undefined" && window.location.pathname !== "/giris") {
    window.location.assign("/giris");
  }
}

/** /auth/refresh ile access token'ı tazele (rotating). Başarı → true. */
/** Aynı anda birden fazla çağrı tekilleştirilir (dedup). */
export async function tryRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await jsonRequest("/auth/refresh", { method: "POST" });
      if (!res.ok) return false;
      const json = (await res.json()) as ApiSuccess<{ accessToken: string }>;
      setAccessToken(json.data.accessToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Ortak auth çekirdeği — hem JSON hem multipart yolları kullanır.
 * `makeRequest`'i çağırır; 401'de bir kez /auth/refresh deneyip retry eder;
 * refresh başarısızsa oturumu temizler ve /giris'e yönlendirir. Son olarak
 * { data, meta } / { error } zarfını çözer; hata → ApiRequestError fırlatır.
 * `data` + `meta`'yı birlikte döner — `apiFetch` yalnız `data`'yı kullanır,
 * `apiFetchWithMeta` (§5.3 sayfalama meta'sı gereken liste ekranları) ikisini de.
 */
async function executeWithAuth<T>(
  makeRequest: () => Promise<Response>,
  fallbackMessage: string,
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  let res = await makeRequest();

  if (res.status === 401) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await makeRequest();
    } else {
      clearSessionAndRedirect();
    }
  }

  // 204 No Content (ör. DELETE) — gövde yok; başarı say, parse etme.
  // Aksi halde boş body JSON parse'ta null olur ve aşağıda yanlışlıkla hata sayılırdı.
  if (res.status === 204 || res.status === 205) {
    return { data: undefined as T };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json || "error" in json) {
    const errBody = (json as ApiError | null)?.error ?? {
      code: "INTERNAL" as const,
      message: fallbackMessage,
    };
    throw new ApiRequestError(res.status, errBody);
  }
  const success = json as ApiSuccess<T> & { meta?: Record<string, unknown> };
  return { data: success.data, meta: success.meta };
}

/** Tipli JSON API çağrısı. Başarıda T döner; hata → ApiRequestError fırlatır. */
export async function apiFetch<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const { data } = await executeWithAuth<T>(
    () => jsonRequest(path, opts),
    "Beklenmeyen hata",
  );
  return data;
}

/**
 * `apiFetch` ile aynı; ayrıca yanıt zarfının `meta` alanını da döner
 * (BACKEND.md §5.3 — sayfalama: `{ page, limit, total, totalPages }`).
 * Yalnız gerçekten `meta`'ya ihtiyaç duyan liste ekranları kullanır.
 */
export async function apiFetchWithMeta<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  return executeWithAuth<T>(() => jsonRequest(path, opts), "Beklenmeyen hata");
}

/**
 * Multipart (FormData) yükleme çağrısı — apiFetch ile aynı token + refresh-retry + zarf.
 * Content-Type BİLEREK set edilmez: tarayıcı multipart boundary'yi kendi ekler.
 */
export async function apiUpload<T>(
  path: string,
  formData: FormData,
  opts: { method?: string } = {},
): Promise<T> {
  const method = opts.method ?? "POST";
  const makeRequest = (): Promise<Response> => {
    const headers = new Headers();
    headers.set("Accept", "application/json");
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: "include",
      body: formData,
    });
  };

  const { data } = await executeWithAuth<T>(makeRequest, "Yükleme başarısız");
  return data;
}
