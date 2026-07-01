/**
 * Host → tenant tek çözümleme mekanizması (prd.md "Frontend Mimari", FRONTEND.md §4.3).
 *
 *   my.kodbox.com.tr            → panel  (firma JWT'den; /admin = platform)
 *   {slug}.kodbox.com.tr        → misafir (firma host'tan; auth aranmaz)
 *   kodbox.com.tr (apex/www)    → apex   (tanıtım — ayrı proje; burada placeholder)
 *
 * Yerelde `my.localhost`, `kosekafe.localhost`, `*.lvh.me` desteklenir (DEPLOY.md §2).
 * Aynı mekanizma ileride özel domaini (CNAME) de çözer — mimari değişmez.
 */

export type HostKind = "panel" | "guest" | "apex";

export interface HostResolution {
  kind: HostKind;
  /** guest ise firma slug'ı. */
  slug?: string;
}

const APP_DOMAIN = process.env.NEXT_PUBLIC_APP_DOMAIN ?? "kodbox.com.tr";

/** Yasaklı subdomain'ler firma slug'ı olamaz (prd.md / DEPLOY.md §4). */
const YASAKLI_SUBDOMAIN = new Set([
  "my",
  "admin",
  "www",
  "api",
  "app",
  "static",
  "cdn",
  "mail",
]);

const PANEL_LABELS = new Set(["my"]);

/** Host header'ından yüzeyi (ve varsa slug'ı) çöz. */
export function resolveHost(rawHost: string | null | undefined): HostResolution {
  if (!rawHost) return { kind: "apex" };

  // Port'u at, küçük harfe indir.
  const host = rawHost.split(":")[0].toLowerCase().trim();

  // Yerel geliştirme kısayolları.
  const isLocal =
    host === "localhost" || host.endsWith(".localhost") || host.endsWith(".lvh.me");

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

  // kodbox.com.tr veya *.localhost / *.lvh.me altındaki diğer label → firma slug'ı.
  const altinda =
    host.endsWith(`.${APP_DOMAIN}`) || (isLocal && host !== "localhost");
  if (altinda && label && !YASAKLI_SUBDOMAIN.has(label)) {
    return { kind: "guest", slug: label };
  }

  // Tanınmayan → apex (güvenli varsayılan).
  return { kind: "apex" };
}
