/**
 * Host → tenant tek çözümleme mekanizması (prd.md "Frontend Mimari", FRONTEND.md §4.3).
 *
 *   my.kodbox.com.tr            → panel  (firma JWT'den; /admin = platform)
 *   qr.kodbox.com.tr/{slug}/... → misafir (firma PATH'ten; auth aranmaz)
 *   kodbox.com.tr (apex/www)    → apex   (tanıtım — ayrı proje; burada placeholder)
 *
 * Misafir yüzeyi tek proxy'li subdomain'dedir (qr.); firma slug'ı subdomain'den
 * DEĞİL, path'in ilk segmentinden çözülür → `slugFromGuestPath`. Böylece Cloudflare
 * Free planında turuncu-bulut proxy + tek TLS cert yeterlidir (wildcard gerekmez).
 *
 * Yerelde `my.localhost`, `qr.localhost`, `*.lvh.me` desteklenir (DEPLOY.md §2).
 */

export type HostKind = "panel" | "guest" | "apex";

export interface HostResolution {
  kind: HostKind;
  /** guest ise firma slug'ı. */
  slug?: string;
}

const APP_DOMAIN = process.env.NEXT_PUBLIC_APP_DOMAIN ?? "kodbox.com.tr";

const PANEL_LABELS = new Set(["my"]);
/** Misafir yüzeyi label'ı — slug subdomain'den DEĞİL, path'ten çözülür. */
const GUEST_LABELS = new Set(["qr"]);

/** Host header'ından yüzeyi çöz (guest slug'ı path'ten gelir, burada değil). */
export function resolveHost(rawHost: string | null | undefined): HostResolution {
  if (!rawHost) return { kind: "apex" };

  // Port'u at, küçük harfe indir.
  const host = rawHost.split(":")[0].toLowerCase().trim();

  // Apex kök (kodbox.com.tr / www) veya düz localhost → panel'e yönlendir kabul et.
  if (host === APP_DOMAIN || host === `www.${APP_DOMAIN}`) {
    return { kind: "apex" };
  }
  if (host === "localhost") {
    // Düz localhost → panel kabuğu (geliştirici kolaylığı).
    return { kind: "panel" };
  }

  // İlk label = subdomain.
  const label = host.split(".")[0];

  if (PANEL_LABELS.has(label)) {
    return { kind: "panel" };
  }
  if (GUEST_LABELS.has(label)) {
    // qr.kodbox.com.tr / qr.localhost / qr.lvh.me — slug path'ten çözülür.
    return { kind: "guest" };
  }

  // Tanınmayan → apex (güvenli varsayılan).
  return { kind: "apex" };
}

/**
 * Misafir path'inin ilk segmentini firma slug'ı olarak döndürür.
 * `/dagci-dogal-urunler/menu/masa-1` → `dagci-dogal-urunler`.
 * Boş / tek segment (`/menu`) gibi geçersiz durumlarda undefined.
 */
export function slugFromGuestPath(pathname: string): string | undefined {
  const segments = pathname.split("/").filter(Boolean);
  // En az [slug, 'menu', masaKodu] beklenir; ilk segment 'menu' ise slug yok.
  if (segments.length < 2 || segments[0] === "menu") return undefined;
  return segments[0];
}
