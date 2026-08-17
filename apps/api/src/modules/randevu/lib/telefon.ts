/**
 * Telefon E.164 normalizasyonu (dosyalar/prd-randevu.md "Telefon Formatı &
 * Normalizasyon"). Sonuç her zaman "+90" + 10 hane veya `null` (geçersiz).
 *
 * Kurallar (PRD'den birebir):
 * 1. Non-digit karakterler silinir.
 * 2. "00" ile başlıyorsa (uluslararası çevirme öneki) atılır.
 * 3. "0" ile başlıyor ve 11 haneliyse (yerel 0 + 10 hane) baştaki 0 atılır, "90" eklenir.
 * 4. "90" ile başlamıyor ve 10 haneliyse başa "90" eklenir.
 * 5. Sonuç `+90` + 10 hane değilse (13 karakter) → geçersiz.
 */
export function telefonNormalizeEt(input: string): string | null {
  let digits = input.replace(/\D/g, "");

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = "90" + digits.slice(1);
  } else if (!digits.startsWith("90") && digits.length === 10) {
    digits = "90" + digits;
  }

  const sonuc = `+${digits}`;
  return /^\+90\d{10}$/.test(sonuc) ? sonuc : null;
}

/** Kullanıcıya gösterilen kısa maske: "+90 532 123 45 67" → panel/detay yanıtlarında. */
export function telefonGoruntuleFormati(e164: string): string {
  const eslesme = e164.match(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/);
  if (!eslesme) return e164;
  return `0${eslesme[1]} ${eslesme[2]} ${eslesme[3]} ${eslesme[4]}`;
}

/**
 * Kısmen gizli maske — yalnız operatör kodunun ilk hanesi + son 2 hane görünür:
 * "+90 5·· ··· ·· 67". Yetkili telefon listesinde (n8n) tam numara ifşa etmeden
 * "hangi numara" ayırt edilebilsin diye (prd-randevu-n8n.md §10 KK-N1.2 "maskeli").
 */
export function telefonMaskele(e164: string): string {
  const eslesme = e164.match(/^\+90(\d)\d{2}\d{3}\d{2}(\d{2})$/);
  if (!eslesme) return "+90 ··· ··· ·· ··";
  return `+90 ${eslesme[1]}·· ··· ·· ${eslesme[2]}`;
}
