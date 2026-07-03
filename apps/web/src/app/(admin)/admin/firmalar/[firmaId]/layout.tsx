'use client';

/**
 * Firma detay alt-kabuk — sub-nav (Genel/Modüller/Kullanıcılar/Ayarlar).
 * Tüm /admin/firmalar/[firmaId]/** sayfaları bu layout'u paylaşır.
 */

import * as React from 'react';
import { useParams, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';

import { firmalarApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface FirmaDetay {
  id: string;
  ad: string;
  slug: string;
  logoUrl?: string | null;
  durum: 'aktif' | 'donduruldu' | 'pasif';
  kullaniciSayisi: number;
  kullaniciLimiti: number;
}

const subNavOgeleri = [
  { ad: 'Genel', yol: '' },
  { ad: 'Modüller', yol: '/moduller' },
  { ad: 'Kullanıcılar', yol: '/kullanicilar' },
  { ad: 'Ayarlar', yol: '/ayarlar' },
] as const;

export default function FirmaDetayLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { firmaId } = useParams<{ firmaId: string }>();
  const pathname = usePathname();

  const { data: firma, isLoading } = useQuery({
    queryKey: queryKeys.firma(firmaId),
    queryFn: () => firmalarApi.detay(firmaId),
    enabled: !!firmaId,
  });

  const firmaData = firma as FirmaDetay | undefined;
  const bazYol = `/admin/firmalar/${firmaId}`;

  function aktifMi(yol: string) {
    const tamYol = bazYol + yol;
    if (yol === '') return pathname === bazYol;
    return pathname.startsWith(tamYol);
  }

  return (
    <div className="space-y-0">
      {/* Geri butonu */}
      <Link
        href="/admin/firmalar"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Firmalara dön
      </Link>

      {/* Firma başlığı */}
      <div className="mt-3 mb-5 flex items-center gap-4">
        {isLoading ? (
          <>
            <Skeleton className="h-12 w-12 rounded-[var(--radius-sm)]" />
            <div className="space-y-1.5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-24" />
            </div>
          </>
        ) : firmaData ? (
          <>
            <Avatar className="h-12 w-12 rounded-[var(--radius-sm)]">
              {firmaData.logoUrl ? (
                <AvatarImage src={firmaData.logoUrl} alt={firmaData.ad} />
              ) : null}
              <AvatarFallback className="rounded-[var(--radius-sm)] text-sm font-semibold bg-core-accent-soft text-core-accent">
                {firmaData.ad.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl font-semibold text-core-fg">
                  {firmaData.ad}
                </h1>
                <Badge
                  variant={
                    firmaData.durum === 'aktif'
                      ? 'aktif'
                      : firmaData.durum === 'donduruldu'
                        ? 'donduruldu'
                        : 'pasif'
                  }
                  dot
                >
                  {firmaData.durum === 'aktif'
                    ? 'Aktif'
                    : firmaData.durum === 'donduruldu'
                      ? 'Donduruldu'
                      : 'Pasif'}
                </Badge>
              </div>
              <p className="font-mono text-sm text-core-muted">qr.kodbox.com.tr/{firmaData.slug}</p>
            </div>
          </>
        ) : null}
      </div>

      {/* Sub-nav sekmeleri */}
      <nav
        className="flex border-b border-core-border mb-6 overflow-x-auto"
        aria-label="Firma alt menüsü"
      >
        {subNavOgeleri.map((oge) => {
          const isActive = aktifMi(oge.yol);
          return (
            <Link
              key={oge.yol}
              href={bazYol + oge.yol}
              className={cn(
                'relative shrink-0 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
                'hover:text-core-fg',
                isActive
                  ? 'text-core-accent'
                  : 'text-core-muted',
              )}
              aria-current={isActive ? 'page' : undefined}
            >
              {oge.ad}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-core-accent rounded-full" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Sayfa içeriği */}
      {children}
    </div>
  );
}
