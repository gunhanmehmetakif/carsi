/**
 * API fetch client + /auth/refresh akışı iskeleti (FRONTEND.md §4.1, §4.6).
 *
 * - Access token bellekte (Zustand — Faz 1). Burada iskelet: in-memory değişken.
 * - İstek `credentials: 'include'` (refresh httpOnly cookie).
 * - 401 → bir kez /auth/refresh dener → başarısızsa oturum temizlenir + /giris.
 * - Yanıt zarfı: { data, meta } / { error } (BACKEND.md §5.2; @kodbox/shared-types).
 *
 * Faz 0: yalnız iskelet — controller'lar yok, gerçek login Faz 1.
 */
import type { ApiError, ApiSuccess } from "@kodbox/shared-types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001/api/v1";

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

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
  /** İç kullanım: refresh sonrası tek seferlik yeniden deneme bayrağı. */
  _retried?: boolean;
}

async function rawFetch(path: string, opts: RequestOptions): Promise<Response> {
  const headers = new Headers(opts.headers);
  headers.set("Accept", "application/json");
  if (opts.body !== undefined) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  return fetch(`${API_BASE}${path}`, {
    ...opts,
    headers,
    credentials: "include",
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

/** /auth/refresh ile access token'ı tazele (rotating). Başarı → true. */
/** Aynı anda birden fazla çağrı tekilleştirilir (dedup). */
async function tryRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await rawFetch("/auth/refresh", { method: "POST" });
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

/** Tipli API çağrısı. Başarıda T döner; hata → ApiRequestError fırlatır. */
export async function apiFetch<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  let res = await rawFetch(path, opts);

  if (res.status === 401 && !opts._retried) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await rawFetch(path, { ...opts, _retried: true });
    } else {
      setAccessToken(null);
      if (typeof window !== "undefined") window.location.assign("/giris");
    }
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json || "error" in json) {
    const errBody = (json as ApiError | null)?.error ?? {
      code: "INTERNAL" as const,
      message: "Beklenmeyen hata",
    };
    throw new ApiRequestError(res.status, errBody);
  }
  return (json as ApiSuccess<T>).data;
}
