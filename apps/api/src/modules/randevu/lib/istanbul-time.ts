/**
 * Istanbul (Europe/Istanbul, sabit UTC+3, Türkiye 2016'dan beri DST uygulamıyor —
 * PRD dosyalar/prd-randevu.md "Zaman Dilimi (kritik)" bölümü) tarih/saat
 * yardımcıları. Sunucu UTC çalışsa bile "bugün"/"gelecek 30 gün"/geçmiş-saat gibi
 * tüm gün/saat sınırları bu sabit ofsetle hesaplanır.
 *
 * `randevu_tarih` (@db.Date) ve `randevu_saat`/`randevu_bitis_saat` (@db.Time)
 * kolonları Prisma'da UTC tabanlı `Date` nesneleri olarak temsil edilir:
 *   - Date  → o takvim gününün UTC gece yarısı (saat bileşeni taşımaz)
 *   - Time  → 1970-01-01 tabanlı, yalnız saat:dakika UTC bileşeni anlamlı
 * Bu iki temsil YEREL (Istanbul) duvar saatini birebir taşır — TZ dönüşümü
 * yalnız "şu an" (gerçek UTC an) ile yerel duvar saati arasında yapılır.
 */

const ISTANBUL_OFFSET_DK = 3 * 60;
const ISTANBUL_OFFSET_MS = ISTANBUL_OFFSET_DK * 60 * 1000;

export interface IstanbulSimdi {
  yil: number;
  ay: number; // 1-12
  gun: number; // 1-31
  haftaGunu: number; // 0=Pazar..6=Cumartesi (JS getDay ile aynı)
  saatDk: number; // gece yarısından itibaren dakika (0..1439)
}

/** Şu anki anı Istanbul yerel bileşenlerine ayırır. */
export function istanbulSimdi(): IstanbulSimdi {
  const kaydirilmis = new Date(Date.now() + ISTANBUL_OFFSET_MS);
  return {
    yil: kaydirilmis.getUTCFullYear(),
    ay: kaydirilmis.getUTCMonth() + 1,
    gun: kaydirilmis.getUTCDate(),
    haftaGunu: kaydirilmis.getUTCDay(),
    saatDk: kaydirilmis.getUTCHours() * 60 + kaydirilmis.getUTCMinutes(),
  };
}

/** "YYYY-MM-DD" → `@db.Date` uyumlu UTC-gece-yarısı Date. */
export function tarihStringToDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
}

/** `@db.Date` değerini "YYYY-MM-DD" string'e çevirir. */
export function dateToTarihString(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const g = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${g}`;
}

/** "HH:mm" → `@db.Time` uyumlu 1970-01-01 tabanlı UTC Date. */
export function saatStringToDate(s: string): Date {
  const [h, m] = s.split(":").map(Number);
  return new Date(Date.UTC(1970, 0, 1, h ?? 0, m ?? 0, 0));
}

/** `@db.Time` değerini "HH:mm" string'e çevirir. */
export function dateToSaatString(d: Date): string {
  const h = String(d.getUTCHours()).padStart(2, "0");
  const m = String(d.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/** `@db.Time` değerini gece yarısından itibaren dakikaya çevirir. */
export function saatDakika(d: Date): number {
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Dakikayı (0..1439) `@db.Time` uyumlu Date'e çevirir. */
export function dakikaSaat(dk: number): Date {
  return new Date(Date.UTC(1970, 0, 1, Math.floor(dk / 60), dk % 60, 0));
}

/**
 * Bir (tarih, saat-dakika) çiftinin gerçek UTC anını hesaplar — Istanbul yerel
 * saat sabit UTC+3 olduğundan gerçek an = yerel duvar saati − 3 saat. Minimum
 * önceden alma / geçmiş-saat kontrollerinde "şu an"la kıyaslamak için kullanılır.
 */
export function istanbulAni(tarih: Date, saatDk: number): Date {
  const y = tarih.getUTCFullYear();
  const m = tarih.getUTCMonth();
  const g = tarih.getUTCDate();
  return new Date(Date.UTC(y, m, g, 0, saatDk) - ISTANBUL_OFFSET_MS);
}

/** `tarih`in Istanbul yerel haftanın günü (0=Pazar..6=Cumartesi, JS getDay ile aynı). */
export function haftaGunu(tarih: Date): number {
  return tarih.getUTCDay();
}

/** İki "HH:mm" aralığının çakışıp çakışmadığını dakika bazında kontrol eder. */
export function aralikCakisiyorMu(
  aBaslangicDk: number,
  aBitisDk: number,
  bBaslangicDk: number,
  bBitisDk: number,
): boolean {
  return aBaslangicDk < bBitisDk && aBitisDk > bBaslangicDk;
}
