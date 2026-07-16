'use client';

/**
 * Arama Detayı — /musteri-bulma/gecmis/[aramaId] (FRONTEND.md §6.E.2).
 * Excel-benzeri sonuç tablosu (LeadSonucTablosu) + Excel/CSV dışa aktarım.
 * Cap: musteri_bulma.arama.goruntule (görüntüleme) / .disari_aktar (indirme).
 */

import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/core/PageHeader';
import { EmptyState } from '@/components/ui/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { musteriBulmaApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { LeadSonucTablosu, type LeadSonucRow } from '@/modules/musteri-bulma/components/LeadSonucTablosu';

interface AramaDetayDto {
  id: string;
  sektor: string;
  il: string;
  /** null → il geneli arama */
  ilce: string | null;
  durum: 'bekliyor' | 'calisiyor' | 'tamamlandi' | 'hata';
  sonucSayisi: number;
  elenenSayisi: number;
  /** Bu aramanın harcadığı ücretli SerpAPI isteği (kota birimi). */
  istekSayisi: number;
  hataMesaji: string | null;
  createdAt: string;
  sonuclar: LeadSonucRow[];
}

const DURUM_BADGE: Record<AramaDetayDto['durum'], { variant: 'aktif' | 'beklemede' | 'donduruldu'; etiket: string }> = {
  bekliyor: { variant: 'beklemede', etiket: 'Bekliyor' },
  calisiyor: { variant: 'beklemede', etiket: 'Aranıyor' },
  tamamlandi: { variant: 'aktif', etiket: 'Tamamlandı' },
  hata: { variant: 'donduruldu', etiket: 'Hata' },
};

function dosyaIndir(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function MusteriBulmaAramaDetayPage() {
  const params = useParams<{ aramaId: string }>();
  const aramaId = params.aramaId ?? '';
  const ability = useAbility();

  const [indiriliyor, setIndiriliyor] = React.useState<'excel' | 'csv' | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.musteriBulmaArama(aramaId),
    queryFn: async () => {
      const result = await musteriBulmaApi.detay(aramaId);
      return result as AramaDetayDto;
    },
  });

  async function handleExport(format: 'excel' | 'csv') {
    setIndiriliyor(format);
    try {
      const { blob, filename } = await musteriBulmaApi.disariAktar(aramaId, format);
      dosyaIndir(blob, filename);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dışa aktarım başarısız';
      toast.error(msg, { duration: Infinity });
    } finally {
      setIndiriliyor(null);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-core-border pb-4">
          <Skeleton className="h-9 w-16 rounded-[var(--radius-sm)]" />
          <Skeleton className="h-7 w-48" />
        </div>
        <Skeleton className="h-32 w-full rounded-[var(--radius-md)]" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Arama Detayı" geri={{ yol: '/musteri-bulma/gecmis' }} />
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface px-6 py-10 text-center">
          <Search className="mx-auto mb-3 h-10 w-10 text-core-muted" strokeWidth={1.5} />
          <p className="text-sm font-medium text-core-fg">Arama bulunamadı</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => void refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  const canDisariAktar = ability.can('musteri_bulma.arama.disari_aktar');

  return (
    <div className="space-y-6">
      <PageHeader
        baslik={data.sektor}
        geri={{ yol: '/musteri-bulma/gecmis', etiket: 'Geçmişe dön' }}
      />

      {/* Özet kartı */}
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={DURUM_BADGE[data.durum].variant} dot>
            {DURUM_BADGE[data.durum].etiket}
          </Badge>
          <span className="text-sm text-core-muted">
            {data.il} / {data.ilce ?? 'il geneli'}
          </span>
          <span className="text-sm text-core-muted">·</span>
          <span className="text-sm text-core-muted">{data.sonucSayisi} sonuç</span>
          {!!data.elenenSayisi && (
            <>
              <span className="text-sm text-core-muted">·</span>
              <span className="text-sm text-core-muted">
                {data.elenenSayisi} kayıt bölge dışı olduğu için elendi
              </span>
            </>
          )}
          {!!data.istekSayisi && (
            <>
              <span className="text-sm text-core-muted">·</span>
              <span
                className="text-sm text-core-muted"
                title="Kotanın birimi bir arama değil, bir SerpAPI isteğidir (sayfa çağrısı)."
              >
                <span className="font-mono tabular-nums text-core-fg">{data.istekSayisi}</span>{' '}
                SerpAPI isteği harcandı
              </span>
            </>
          )}
        </div>
        {/* hataMesaji durum='hata' dışında da (kota kısmi tamamlama notu gibi) set edilebilir */}
        {data.hataMesaji && (
          <p className={data.durum === 'hata' ? 'mt-3 text-sm text-core-danger' : 'mt-3 text-sm text-core-warn'}>
            {data.hataMesaji}
          </p>
        )}

        {canDisariAktar && data.sonuclar.length > 0 && (
          <div className="mt-4 flex gap-2 border-t border-core-border pt-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={indiriliyor !== null}
              onClick={() => void handleExport('excel')}
            >
              <Download className="mr-1.5 h-4 w-4" />
              {indiriliyor === 'excel' ? 'İndiriliyor…' : 'Excel'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={indiriliyor !== null}
              onClick={() => void handleExport('csv')}
            >
              <Download className="mr-1.5 h-4 w-4" />
              {indiriliyor === 'csv' ? 'İndiriliyor…' : 'CSV'}
            </Button>
          </div>
        )}
      </div>

      {/* Sonuç tablosu — Excel-benzeri (LeadSonucTablosu) */}
      {data.sonuclar.length > 0 ? (
        <LeadSonucTablosu sonuclar={data.sonuclar} />
      ) : (
        <EmptyState
          ikon={Search}
          baslik={data.durum === 'tamamlandi' ? 'Sonuç bulunamadı' : 'Arama devam ediyor'}
          aciklama={
            data.durum === 'tamamlandi'
              ? 'Bu kriterlere uygun işletme bulunamadı.'
              : 'Sonuçlar hazır olduğunda burada görünecek.'
          }
          className="py-12"
        />
      )}
    </div>
  );
}
