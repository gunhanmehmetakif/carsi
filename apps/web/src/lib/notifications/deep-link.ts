/**
 * Bildirim deep-link çözümleyici — FRONTEND.md §4.11: "ilgili deep-link'e
 * (veri.url veya veri alanından türetilen route) yönlendirir".
 *
 * Öncelik: 1) `veri.url` doğrudan verilmişse onu kullan.
 *          2) yoksa `tur`'a göre bilinen modül rotasına türet.
 *          3) ikisi de yoksa undefined — yalnız okundu işaretlenir, yönlendirme yok.
 */

interface BildirimVeri {
  url?: string;
  [key: string]: unknown;
}

/** tur ön eki → panel rotası. Yeni modül bildirimi eklendikçe buraya satır eklenir. */
const TUR_ROTA_ESLEMESI: Array<{ prefix: string; rota: string }> = [
  { prefix: 'qr.garson_cagri.', rota: '/qr-menu/garson-cagri' },
];

export function resolveBildirimUrl(bildirim: {
  tur: string;
  veri?: unknown;
}): string | undefined {
  const veri = (bildirim.veri ?? {}) as BildirimVeri;
  if (typeof veri.url === 'string' && veri.url.length > 0) {
    return veri.url;
  }

  const eslesme = TUR_ROTA_ESLEMESI.find((e) => bildirim.tur.startsWith(e.prefix));
  return eslesme?.rota;
}
