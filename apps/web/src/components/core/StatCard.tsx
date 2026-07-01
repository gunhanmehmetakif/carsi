import * as React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * StatCard — DESIGN.md §8.4.
 * 12px overline etiket → 28–32px Geist Mono değer → opsiyonel trend satırı.
 * Sol renkli border + AI-tile klişesi KULLANILMAZ (DESIGN uyarısı).
 */
export interface StatCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Overline etiket (büyük harf, muted). */
  etiket: string;
  /** Ana değer (mono, fg). */
  deger: string | number;
  /** Trend yüzdesi veya tutar (+5%, -3, vb.) */
  trend?: string | number;
  /** Trend yönü — yoksa deger hesaplamadan türetilmez. */
  trendYon?: 'yukari' | 'asagi' | 'yatay';
  /** Trend yön karşılaştırma metni (opsiyonel, soluk). */
  trendAciklama?: string;
}

export function StatCard({
  etiket,
  deger,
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

  return (
    <div
      className={cn(
        // DESIGN §8.4: radius-md, 1px border, no shadow
        'rounded-md border border-core-border bg-core-surface p-4',
        className,
      )}
      {...props}
    >
      {/* Overline etiket */}
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-core-muted">
        {etiket}
      </p>

      {/* Değer — Geist Mono, 28px */}
      <p className="font-mono text-[28px] font-medium leading-none tabular-nums text-core-fg">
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
