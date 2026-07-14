import * as React from 'react';
import { TrendingUp, TrendingDown, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * StatCard — DESIGN.md §8.4.
 * 12px overline etiket (+ ops. ikon) → 28–32px Geist Mono değer → opsiyonel trend satırı.
 * Sol renkli border + AI-tile klişesi KULLANILMAZ (DESIGN uyarısı) — bu yüzden `sinyal`
 * zemine/kenarlığa DOKUNMAZ, yalnız ikon + değer rengini değiştirir.
 *
 * `sinyal` ile `trend` KARIŞTIRILMAZ — ikisi ayrı kavramdır:
 *   - `trend`  : değişim yönü/miktarı ("+%5", geçen aya göre) → trend satırı
 *   - `sinyal` : anlık durum tonu (nötr/iyi/uyarı) → ikon + değer rengi
 * Bir kart ikisini de taşıyabilir.
 */
export interface StatCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Overline etiket (büyük harf, muted). */
  etiket: string;
  /** Ana değer (mono, fg). */
  deger: string | number;
  /** Tanımlayıcı ikon (ops.) — etiketin yanında, 16px. Süsleme değil, kimlik. */
  ikon?: LucideIcon;
  /** Durum tonu (ops.) — ikon + değer rengini belirler. Varsayılan: nötr. */
  sinyal?: 'notr' | 'iyi' | 'uyari';
  /** Trend yüzdesi veya tutar (+5%, -3, vb.) */
  trend?: string | number;
  /** Trend yönü — yoksa deger hesaplamadan türetilmez. */
  trendYon?: 'yukari' | 'asagi' | 'yatay';
  /** Trend yön karşılaştırma metni (opsiyonel, soluk). */
  trendAciklama?: string;
}

/** Sinyal → değer/ikon rengi (DESIGN §2 semantic token'ları). */
const SINYAL_RENK: Record<NonNullable<StatCardProps['sinyal']>, string> = {
  notr: 'text-core-fg',
  iyi: 'text-core-success',
  uyari: 'text-core-warn',
};

export function StatCard({
  etiket,
  deger,
  ikon: Ikon,
  sinyal = 'notr',
  trend,
  trendYon,
  trendAciklama,
  className,
  ...props
}: StatCardProps) {
  const trendRenk =
    trendYon === 'yukari'
      ? 'text-core-success'
      : trendYon === 'asagi'
        ? 'text-core-danger'
        : 'text-core-muted';

  const TrendIkon = trendYon === 'yukari' ? TrendingUp : trendYon === 'asagi' ? TrendingDown : null;

  // Nötr sinyalde ikon muted kalır (dikkat çekmez); iyi/uyarı'da değerle aynı tonu alır.
  const sinyalRenk = SINYAL_RENK[sinyal];
  const ikonRenk = sinyal === 'notr' ? 'text-core-muted' : sinyalRenk;

  return (
    <div
      className={cn(
        // DESIGN §8.4: radius-md, 1px border, no shadow
        'rounded-md border border-core-border bg-core-surface p-4',
        className,
      )}
      {...props}
    >
      {/* Overline etiket (+ ops. ikon) */}
      <div className="mb-2 flex items-center gap-1.5">
        {Ikon && (
          <Ikon
            className={cn('h-4 w-4 flex-none', ikonRenk)}
            strokeWidth={1.75}
            aria-hidden
          />
        )}
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-core-muted">
          {etiket}
        </p>
      </div>

      {/* Değer — Geist Mono, 28px */}
      <p
        className={cn(
          'font-mono text-[28px] font-medium leading-none tabular-nums',
          sinyalRenk,
        )}
      >
        {deger}
      </p>

      {/* Trend satırı */}
      {(trend !== undefined || trendAciklama) && (
        <div className={cn('mt-2 flex items-center gap-1 text-sm', trendRenk)}>
          {TrendIkon && <TrendIkon className="h-3.5 w-3.5" strokeWidth={2} />}
          {trend !== undefined && <span className="font-medium">{trend}</span>}
          {trendAciklama && (
            <span className="text-core-muted">{trendAciklama}</span>
          )}
        </div>
      )}
    </div>
  );
}
