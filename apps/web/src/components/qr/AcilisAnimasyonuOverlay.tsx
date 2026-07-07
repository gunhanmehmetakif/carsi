'use client';

/**
 * AcilisAnimasyonuOverlay — misafir menü açılışında kısa (~6-7sn) markalı
 * karşılama animasyonu. `ACILIS_ANIMASYON_KATALOGU`'ndan `tur` → asset src
 * çözer; katalogda yoksa hiç render etmeden hemen `onBitti()` çağırır.
 *
 * Ekranın herhangi bir yerine dokununca (ya da Enter/Space) veya animasyon
 * bitince (ya da 10sn güvenlik ağı dolunca) kapanır — misafir hiçbir zaman
 * ekranda takılı kalmaz. Görünür bir "Atla" butonu yoktur; tüm overlay
 * geçilebilir yüzeydir.
 */

import * as React from 'react';
import { DotLottieReact, type DotLottie } from '@lottiefiles/dotlottie-react';
import { acilisAnimasyonuBul } from '@/lib/qr-animasyonlari';

interface AcilisAnimasyonuOverlayProps {
  tur: string;
  onBitti: () => void;
}

export function AcilisAnimasyonuOverlay({
  tur,
  onBitti,
}: AcilisAnimasyonuOverlayProps) {
  const tanim = acilisAnimasyonuBul(tur);

  // Her render'da taze tutulur — stale closure olmadan effect/callback'lerden çağrılır.
  const onBittiRef = React.useRef(onBitti);
  onBittiRef.current = onBitti;

  // Katalogda tanımsız bir tür gelirse (silinmiş/eski animasyon) hemen geç.
  React.useEffect(() => {
    if (!tanim) onBittiRef.current();
  }, [tanim]);

  // Güvenlik ağı — `complete` event'i herhangi bir nedenle hiç tetiklenmezse.
  React.useEffect(() => {
    const id = setTimeout(() => onBittiRef.current(), 10_000);
    return () => clearTimeout(id);
  }, []);

  if (!tanim) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white"
      onClick={onBitti}
      role="button"
      tabIndex={0}
      aria-label="Animasyonu atla"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onBitti();
      }}
    >
      <div className="h-64 w-64 sm:h-72 sm:w-72">
        <DotLottieReact
          src={tanim.src}
          autoplay
          loop={false}
          dotLottieRefCallback={(dl: DotLottie | null) => {
            dl?.addEventListener('complete', () => onBittiRef.current());
          }}
        />
      </div>
    </div>
  );
}
