/**
 * ApiKey kit — modül dış API'leri için opsiyonel ortak kripto yardımcısı
 * (MODULE-STANDARD.md §1.19 "Modül Dış API'leri").
 *
 * Bu bir tablo/servis/module DEĞİLDİR — saf, durumsuz fonksiyonlar (errors.ts
 * ile aynı desen). Amaç: her modülün kendi API-key implementasyonunu yazarken
 * hash/karşılaştırma/maskeleme mantığını YENİDEN İCAT ETMEMESİ — güvenlik
 * invariant'ı ("ham anahtar asla saklanmaz, yalnız hash") tek yerde durur.
 *
 * **Yeni modüller için ÖNERİLEN yoldur**, ZORUNLU değildir — bir `ModulApiProvider`
 * uygulayan modül kendi kriptosunu da yazabilir. Randevu (R4) mevcut, test edilmiş
 * (161 yeşil test) kripto/audit/Turnstile yığınını olduğu gibi korur; bu kit'e
 * geçiş bu iş kapsamında YAPILMAZ (migrasyon riski = 0).
 *
 * Kapsam kripto ile sınırlıdır — Turnstile/rate-limit/origin-guard gibi
 * bot-koruma katmanları modülün kendi public guard'larında kalır.
 */
import { randomBytes, createHash, timingSafeEqual } from "crypto";

/** Ham API anahtarı üretir — `<prefix>_<48 hex>` (örn. "rk_ab12...", 24 rastgele bayt). */
export function uretHamKey(prefix: string): string {
  return `${prefix}_${randomBytes(24).toString("hex")}`;
}

/** Ham anahtarın sha256 hash'i — DB'de yalnız bu saklanır, ham anahtar ASLA. */
export function hashle(hamKey: string): string {
  return createHash("sha256").update(hamKey, "utf8").digest("hex");
}

/** Ham anahtarı DB'deki hash ile sabit-zamanlı karşılaştırır (timing attack korumalı). */
export function dogrula(hamKey: string, beklenenHash: string): boolean {
  const gelenHash = hashle(hamKey);
  const a = Buffer.from(gelenHash, "utf8");
  const b = Buffer.from(beklenenHash, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Ham anahtarı UI'da göstermek için maskeler, örn. "rk_ab12...9f3a" → "rk_••••9f3a". */
export function maskele(hamKey: string): string {
  const altCizgi = hamKey.indexOf("_");
  const govde = altCizgi >= 0 ? hamKey.slice(altCizgi + 1) : hamKey;
  const onek = altCizgi >= 0 ? hamKey.slice(0, altCizgi + 1) : "";
  if (govde.length <= 4) return `${onek}••••`;
  return `${onek}••••${govde.slice(-4)}`;
}
