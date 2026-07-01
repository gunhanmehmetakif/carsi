'use client';

/**
 * QR Menü — Özet (/qr-menu) · FRONTEND.md §6.D.1
 * Stat kartları: Kategori · Ürün · Aktif masa · Bugün garson çağrısı
 * Kısayollar + realtime garson çağrı sayacı.
 */

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Tag, ShoppingBag, LayoutGrid, Bell } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { qrApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useRealtime } from '@/lib/realtime';

// --- local types ----------------------------------------------------------

interface QrKategori {
  id: string;
  ad: string;
  sira: number;
  gorunur: boolean;
  urunSayisi?: number;
  created_at: string;
}

interface QrUrun {
  id: string;
  ad: string;
  durum: 'gorunur' | 'tukendi' | 'gizli';
  created_at: string;
}

interface QrMasa {
  id: string;
  ad: string;
  masaKodu: string;
  created_at: string;
}

interface GarsonCagri {
  id: string;
  masaAd: string;
  durum: 'yeni' | 'ilgilenildi';
  created_at: string;
}

// --- sayfa ----------------------------------------------------------------

export default function QrMenuOzetPage() {
  const queryClient = useQueryClient();
  // Realtime ile gelen ama henüz API'den çekilmemiş yeni çağrı delta'sı
  const [yeniCagriDelta, setYeniCagriDelta] = useState(0);

  const {
    data: kategoriler,
    isLoading: katLoading,
    isError: katHata,
    refetch: katYenidenDene,
  } = useQuery({
    queryKey: queryKeys.qr.kategoriler(),
    queryFn: () => qrApi.kategoriler.liste() as Promise<QrKategori[]>,
  });

  const {
    data: urunler,
    isLoading: urunLoading,
    isError: urunHata,
    refetch: urunYenidenDene,
  } = useQuery({
    queryKey: queryKeys.qr.urunler(),
    queryFn: () => qrApi.urunler.liste() as Promise<QrUrun[]>,
  });

  const {
    data: masalar,
    isLoading: masaLoading,
    isError: masaHata,
    refetch: masaYenidenDene,
  } = useQuery({
    queryKey: queryKeys.qr.masalar(),
    queryFn: () => qrApi.masalar.liste() as Promise<QrMasa[]>,
  });

  const {
    data: garsonCagrilar,
    isLoading: garsonLoading,
    isError: garsonHata,
    refetch: garsonYenidenDene,
  } = useQuery({
    queryKey: queryKeys.qr.garsonCagri(),
    queryFn: () => qrApi.garsonCagri.liste() as Promise<GarsonCagri[]>,
  });

  // Realtime garson çağrı sayacı
  useRealtime('qr.garson_cagri.yeni', () => {
    setYeniCagriDelta((prev) => prev + 1);
    void queryClient.invalidateQueries({ queryKey: queryKeys.qr.garsonCagri() });
  });

  // Bugün gelen çağrılar (cache'den)
  const bugunBaziCagri =
    garsonCagrilar?.filter((c) => {
      const bugun = new Date().toDateString();
      return new Date(c.created_at).toDateString() === bugun;
    }).length ?? 0;

  const isLoading = katLoading || urunLoading || masaLoading || garsonLoading;
  const isError = katHata || urunHata || masaHata || garsonHata;

  // ── Hata durumu ──────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="QR Menü" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Özet bilgiler yüklenirken bir hata oluştu.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => {
              void katYenidenDene();
              void urunYenidenDene();
              void masaYenidenDene();
              void garsonYenidenDene();
            }}
          >
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="QR Menü"
        aciklama="Dijital menü modülünüzün günlük durumu."
      />

      {/* Stat Kartları */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-md" />
          ))
        ) : (
          <>
            <StatCard etiket="KATEGORİ" deger={kategoriler?.length ?? 0} />
            <StatCard etiket="ÜRÜN" deger={urunler?.length ?? 0} />
            <StatCard etiket="AKTİF MASA" deger={masalar?.length ?? 0} />
            <StatCard
              etiket="BUGÜN GARSON ÇAĞRISI"
              deger={bugunBaziCagri + yeniCagriDelta}
              trendYon={yeniCagriDelta > 0 ? 'yukari' : undefined}
              trendAciklama={
                yeniCagriDelta > 0 ? `+${yeniCagriDelta} yeni` : undefined
              }
            />
          </>
        )}
      </div>

      {/* Kısayollar */}
      <section>
        <h2 className="mb-3 font-display text-base font-semibold text-core-fg">
          Kısayollar
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            {
              href: '/qr-menu/kategoriler',
              Ikon: Tag,
              ad: 'Kategoriler',
              aciklama: 'Menü kategorilerini yönet',
            },
            {
              href: '/qr-menu/urunler',
              Ikon: ShoppingBag,
              ad: 'Ürünler',
              aciklama: 'Ürün ekle ve düzenle',
            },
            {
              href: '/qr-menu/masalar',
              Ikon: LayoutGrid,
              ad: 'Masalar',
              aciklama: 'QR kodlarını oluştur',
            },
            {
              href: '/qr-menu/garson-cagri',
              Ikon: Bell,
              ad: 'Garson Çağrı',
              aciklama: 'Canlı çağrıları takip et',
            },
          ] as const).map(({ href, Ikon, ad, aciklama }) => (
            <Link
              key={href}
              href={href}
              className="flex flex-col gap-2 rounded-md border border-core-border bg-core-surface p-4 transition-colors hover:bg-core-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
            >
              <Ikon className="h-5 w-5 text-core-accent" strokeWidth={1.75} />
              <div>
                <p className="text-sm font-medium text-core-fg">{ad}</p>
                <p className="mt-0.5 text-xs text-core-muted">{aciklama}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
