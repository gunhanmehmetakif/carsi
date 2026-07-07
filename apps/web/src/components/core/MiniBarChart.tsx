import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * MiniBarChart — hafif CSS bar grafik (DESIGN.md §2.2 `--core-accent-bright`
 * veri-viz tonu). Harici kütüphane yok; zaman kovaları için (MODULE-STANDARD
 * §1.16 "Modül İşlem Günlüğü & Raporları").
 */
export interface MiniBarChartItem {
  etiket: string;
  deger: number;
}

export interface MiniBarChartProps {
  data: MiniBarChartItem[];
  className?: string;
  /** Grafik yüksekliği (px). */
  yukseklik?: number;
}

export function MiniBarChart({ data, className, yukseklik = 120 }: MiniBarChartProps) {
  const maxDeger = Math.max(1, ...data.map((d) => d.deger));
  // Etiket kalabalığını önlemek için en fazla ~12 etiket göster
  const etiketAraligi = Math.max(1, Math.ceil(data.length / 12));

  return (
    <div className={cn('w-full', className)}>
      <div
        className="flex items-end gap-1"
        style={{ height: yukseklik }}
        role="img"
        aria-label="Zaman bazlı işlem sayısı grafiği"
      >
        {data.map((d, i) => {
          const oranYuzde = (d.deger / maxDeger) * 100;
          return (
            <div
              key={`${d.etiket}-${i}`}
              className="group relative flex-1 min-w-[3px]"
              style={{ height: '100%' }}
            >
              <div
                className={cn(
                  'absolute bottom-0 w-full rounded-t-sm bg-core-accent-bright/70',
                  'transition-[height] duration-300 ease-out',
                  'group-hover:bg-core-accent-bright motion-reduce:transition-none',
                )}
                style={{ height: `${Math.max(oranYuzde, d.deger > 0 ? 2 : 0)}%` }}
              />
              {/* Tooltip — hover'da değer + etiket */}
              <div
                className={cn(
                  'pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2',
                  'whitespace-nowrap rounded-sm bg-core-fg px-1.5 py-0.5 text-[11px] text-core-bg',
                  'opacity-0 transition-opacity group-hover:opacity-100 z-10',
                )}
              >
                {d.etiket}: {d.deger}
              </div>
            </div>
          );
        })}
      </div>
      {/* X ekseni etiketleri — seyreltilmiş */}
      <div className="mt-1.5 flex items-center gap-1">
        {data.map((d, i) => (
          <div key={`etiket-${d.etiket}-${i}`} className="flex-1 min-w-[3px] text-center">
            {i % etiketAraligi === 0 && (
              <span className="text-[10px] text-core-muted tabular-nums">{d.etiket}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
