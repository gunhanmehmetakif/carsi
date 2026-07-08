/**
 * Website zenginleştirme — SerpAPI e-posta/sosyal medya döndürmez (yalnız title,
 * address, phone, website, rating, reviews, gps_coordinates). Bu bilgiler işletmenin
 * kendi web sitesinin ana sayfasından best-effort regex ile çıkarılır.
 *
 * Regex mantığı eski bul.kodbox.com.tr n8n workflow'unun ("Sosyal Medya Bulucu1"
 * node'u) `href`-tabanlı yaklaşımından portlanmıştır: gövde metninde herhangi bir
 * URL değil, YALNIZ `href="..."` içindeki linkler eşleştirilir — CDN/paylaş-butonu
 * gibi yanlış pozitifleri eler (örn. facebook "Paylaş" butonu linki facebook.com
 * içerir ama işletmenin facebook sayfası değildir → `(?!\/sharer)` ile hariç tutulur).
 * Telefon yalnız `href="tel:..."` içinden alınır (serbest metindeki herhangi bir
 * 10 haneli sayı DEĞİL) + `isValidPhone` ile test/placeholder numaralar elenir.
 *
 * Best-effort: site erişilemezse/timeout olursa boş obje döner, arama BAŞARISIZ
 * SAYILMAZ (zenginleştirme opsiyonel bir katmandır, SerpAPI sonucu zaten kaydedilir).
 */

const FETCH_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 2_000_000; // 2MB — büyük sayfalarda erken kes
const CONCURRENCY = 5;

export interface WebsiteZenginlestirme {
  webEmail: string | null;
  webPhone: string | null;
  webWhatsapp: string | null;
  webFacebook: string | null;
  webInstagram: string | null;
  webX: string | null;
  webYoutube: string | null;
  webLinkedin: string | null;
  webTiktok: string | null;
  webSnapchat: string | null;
  webPinterest: string | null;
}

const BOS_ZENGINLESTIRME: WebsiteZenginlestirme = {
  webEmail: null,
  webPhone: null,
  webWhatsapp: null,
  webFacebook: null,
  webInstagram: null,
  webX: null,
  webYoutube: null,
  webLinkedin: null,
  webTiktok: null,
  webSnapchat: null,
  webPinterest: null,
};

// ---------------------------------------------------------------------------
// Tekil sonuç desenleri — href içinde platform domaini (n8n "patterns")
// ---------------------------------------------------------------------------
const HREF_PATTERNS: Record<
  "instagram" | "facebook" | "linkedin" | "twitter" | "youtube" | "tiktok" | "pinterest" | "snapchat",
  RegExp
> = {
  instagram: /href=["']\s*([^"']*instagram\.com[^"']*)\s*["']/i,
  facebook: /href=["']\s*([^"']*facebook\.com(?!\/sharer)[^"']*)\s*["']/i,
  linkedin: /href=["']\s*([^"']*linkedin\.com[^"']*)\s*["']/i,
  twitter: /href=["']\s*([^"']*(?:twitter\.com|(?:\/|\.)x\.com)[^"']*)\s*["']/i,
  youtube: /href=["']\s*([^"']*youtube\.com[^"']*)\s*["']/i,
  tiktok: /href=["']\s*([^"']*tiktok\.com[^"']*)\s*["']/i,
  pinterest: /href=["']\s*([^"']*pinterest\.com[^"']*)\s*["']/i,
  snapchat: /href=["']\s*([^"']*snapchat\.com[^"']*)\s*["']/i,
};

// ---------------------------------------------------------------------------
// Çoklu sonuç desenleri (global flag) — n8n "multiPatterns"
// ---------------------------------------------------------------------------
const WHATSAPP_RE =
  /(?:href=["']|>)\s*(?:https?:\/\/)?(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp:\/\/send\?phone=)(\d{10,15})/gi;
/** SADECE href="tel:..." içindekiler — serbest metindeki rastgele sayı değil. */
const PHONE_RE = /href=["']tel:([+\d\s()-]{10,20})["']/gi;
const EMAIL_RE = /href=["']mailto:([^"']+)["']|([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z]{2,6})/gi;

/** Test/placeholder/geçersiz telefon numaralarını eler (n8n isValidPhone). */
function isValidPhone(raw: string): boolean {
  const cleaned = raw.replace(/\D/g, "");
  if (cleaned.length < 10 || cleaned.length > 15) return false;
  if (/^0[19]00/.test(cleaned)) return false; // 0100, 0900 servis önekleri
  if (/^0{10,}$/.test(cleaned)) return false;
  if (/^1{10,}$/.test(cleaned)) return false;
  if (/^(\d)\1{9,}$/.test(cleaned)) return false; // aynı rakamın tekrarı (5555555555)
  return true;
}

function normalizeUrl(url: string): string {
  return url.startsWith("//") ? `https:${url}` : url;
}

function ilkTekilEslesme(html: string, re: RegExp): string | null {
  const m = html.match(re);
  return m?.[1] ? normalizeUrl(m[1]) : null;
}

/** WhatsApp: href'ten numarayı çıkar, geçerliyse wa.me linkine normalize et. */
function ilkGecerliWhatsapp(html: string): string | null {
  for (const m of html.matchAll(WHATSAPP_RE)) {
    const numara = m[1]?.replace(/\D/g, "");
    if (numara && isValidPhone(numara)) return `https://wa.me/${numara}`;
  }
  return null;
}

/** Telefon: yalnız href="tel:" içinden, geçerli olan ilk numara. */
function ilkGecerliTelefon(html: string): string | null {
  for (const m of html.matchAll(PHONE_RE)) {
    const numara = m[1]?.trim();
    if (numara && isValidPhone(numara)) return numara;
  }
  return null;
}

/** E-posta: mailto: veya serbest metindeki ilk geçerli adres. */
function ilkGecerliEmail(html: string): string | null {
  for (const m of html.matchAll(EMAIL_RE)) {
    const eposta = m[1] ?? m[2];
    if (eposta?.includes("@")) return eposta;
  }
  return null;
}

async function tekSiteZenginlestir(website: string): Promise<WebsiteZenginlestirme> {
  const url = website.startsWith("http") ? website : `https://${website}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; KodboxBot/1.0)" },
    });
    if (!res.ok || !res.body) return BOS_ZENGINLESTIRME;

    const reader = res.body.getReader();
    let received = 0;
    let html = "";
    const decoder = new TextDecoder("utf-8");
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (received >= MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }

    return {
      webEmail: ilkGecerliEmail(html),
      webPhone: ilkGecerliTelefon(html),
      webWhatsapp: ilkGecerliWhatsapp(html),
      webFacebook: ilkTekilEslesme(html, HREF_PATTERNS.facebook),
      webInstagram: ilkTekilEslesme(html, HREF_PATTERNS.instagram),
      webX: ilkTekilEslesme(html, HREF_PATTERNS.twitter),
      webYoutube: ilkTekilEslesme(html, HREF_PATTERNS.youtube),
      webLinkedin: ilkTekilEslesme(html, HREF_PATTERNS.linkedin),
      webTiktok: ilkTekilEslesme(html, HREF_PATTERNS.tiktok),
      webSnapchat: ilkTekilEslesme(html, HREF_PATTERNS.snapchat),
      webPinterest: ilkTekilEslesme(html, HREF_PATTERNS.pinterest),
    };
  } catch {
    return BOS_ZENGINLESTIRME; // best-effort — timeout/network hatası aramayı düşürmez
  } finally {
    clearTimeout(timeout);
  }
}

/** Website listesini sınırlı eşzamanlılıkla (CONCURRENCY) zenginleştirir. */
export async function websiteleriZenginlestir(
  websiteler: (string | null)[],
): Promise<Map<number, WebsiteZenginlestirme>> {
  const sonuc = new Map<number, WebsiteZenginlestirme>();
  let index = 0;

  async function worker(): Promise<void> {
    while (index < websiteler.length) {
      const i = index++;
      const website = websiteler[i];
      if (website) {
        sonuc.set(i, await tekSiteZenginlestir(website));
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return sonuc;
}
