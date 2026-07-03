/**
 * QR Menü — misafir açılış animasyonu kataloğu.
 * Hem ayarlar sayfası (seçim + önizleme) hem misafir overlay bileşeni bu tek
 * kaynaktan `anahtar → src` çözer — yeni bir animasyon eklemek tek satır.
 * `.lottie` dosyaları self-hosted (apps/web/public/lottie/) — CDN'e bağımlı değil.
 */

export interface AcilisAnimasyonuTanimi {
  anahtar: string;
  ad: string;
  src: string;
}

export const ACILIS_ANIMASYON_KATALOGU: AcilisAnimasyonuTanimi[] = [
  { anahtar: 'coffee-love', ad: 'Kahve Sevgisi', src: '/lottie/coffee-love.lottie' },
];

export function acilisAnimasyonuBul(anahtar: string): AcilisAnimasyonuTanimi | undefined {
  return ACILIS_ANIMASYON_KATALOGU.find((a) => a.anahtar === anahtar);
}
