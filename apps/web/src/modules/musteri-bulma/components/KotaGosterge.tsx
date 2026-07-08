'use client';

/**
 * KotaGosterge — "Bu ay kalan SerpAPI isteği" göstergesi (kullanıcı isteği:
 * kota artık istek/sayfa bazlı, panelde görünür olmalı).
 * GET /musteri-bulma/kota → { limit, kullanim, kalan }.
 */
import { useQuery } from '@tanstack/react-query';
import { Gauge } from 'lucide-react';
import { musteriBulmaApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { cn } from '@/lib/utils';

interface KotaDurumDto {
  limit: number | null;
  kullanim: number;
  kalan: number | null;
}

export function KotaGosterge() {
  const { data } = useQuery({
    queryKey: queryKeys.musteriBulmaKota(),
    queryFn: async () => (await musteriBulmaApi.kota()) as KotaDurumDto,
  });

  if (!data) return null;

  const { limit, kullanim } = data;
  const sinirsiz = limit == null;
  const oran = sinirsiz ? 0 : Math.min(1, kullanim / Math.max(limit, 1));
  const kalan = sinirsiz ? null : Math.max(0, limit - kullanim);

  const renk = sinirsiz
    ? 'bg-core-accent'
    : oran >= 1
      ? 'bg-core-danger'
      : oran >= 0.9
        ? 'bg-core-warn'
        : 'bg-core-accent';

  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-core-border bg-core-surface px-4 py-2.5">
      <Gauge className="h-4 w-4 shrink-0 text-core-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-core-fg">
          {sinirsiz ? (
            <>Bu ay: <span className="font-mono tabular-nums">{kullanim}</span> istek · Sınırsız</>
          ) : (
            <>
              Bu ay: <span className="font-mono tabular-nums">{kullanim}</span> /{' '}
              <span className="font-mono tabular-nums">{limit}</span> istek ·{' '}
              <span className="font-mono tabular-nums">{kalan}</span> kaldı
            </>
          )}
        </p>
        {!sinirsiz && (
          <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-core-surface-2">
            <div
              className={cn('h-full rounded-full transition-all', renk)}
              style={{ width: `${Math.round(oran * 100)}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
