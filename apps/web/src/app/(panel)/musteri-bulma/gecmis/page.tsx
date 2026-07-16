'use client';

/**
 * Geçmiş — /musteri-bulma/gecmis (FRONTEND.md §6.E.1).
 * Cap: musteri-bulma.arama.goruntule (liste) / .sil (silme aksiyonu).
 * Realtime: musteri-bulma.arama.durum → liste cache invalidate (durum değişimini yansıtır).
 */

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, MoreHorizontal, Eye, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/core/PageHeader';
import { DataTable } from '@/components/core/DataTable';
import type { ColumnDef } from '@/components/core/DataTable';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { musteriBulmaApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtime } from '@/lib/realtime';
import { KotaGosterge } from '@/modules/musteri-bulma/components/KotaGosterge';

interface AramaRow {
  id: string;
  sektor: string;
  il: string;
  /** null → il geneli arama */
  ilce: string | null;
  durum: 'bekliyor' | 'calisiyor' | 'tamamlandi' | 'hata';
  sonucSayisi: number;
  /** Bu aramanın harcadığı ücretli SerpAPI isteği (kota birimi). */
  istekSayisi: number;
  createdAt: string;
  [key: string]: unknown;
}

const DURUM_BADGE: Record<AramaRow['durum'], { variant: 'aktif' | 'beklemede' | 'donduruldu'; etiket: string }> = {
  bekliyor: { variant: 'beklemede', etiket: 'Bekliyor' },
  calisiyor: { variant: 'beklemede', etiket: 'Aranıyor' },
  tamamlandi: { variant: 'aktif', etiket: 'Tamamlandı' },
  hata: { variant: 'donduruldu', etiket: 'Hata' },
};

const SAYFA_BOYUTU = 20;

export default function MusteriBulmaGecmisPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ability = useAbility();

  const [page, setPage] = React.useState(1);
  const [silDialog, setSilDialog] = React.useState<{ open: boolean; id: string; sektor: string }>({
    open: false,
    id: '',
    sektor: '',
  });

  const params = { page, limit: SAYFA_BOYUTU };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.musteriBulmaAramalar(params),
    queryFn: async () => {
      const result = await musteriBulmaApi.liste(params);
      return result as { data: AramaRow[]; meta?: { total?: number } };
    },
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => musteriBulmaApi.sil(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.musteriBulmaAramalar() });
      toast.success('Arama silindi');
      setSilDialog({ open: false, id: '', sektor: '' });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Arama silinemedi';
      toast.error(msg, { duration: Infinity });
    },
  });

  useRealtime('musteri_bulma.arama.durum', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.musteriBulmaAramalar() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.musteriBulmaKota() });
  });

  const columns: ColumnDef<AramaRow>[] = [
    {
      key: 'sektor',
      header: 'Sektör',
      cell: (row) => <span className="font-medium text-core-fg">{row.sektor}</span>,
    },
    {
      key: 'konum',
      header: 'Konum',
      cell: (row) => (
        <span className="text-sm text-core-muted">
          {row.il} / {row.ilce ?? 'il geneli'}
        </span>
      ),
    },
    {
      key: 'durum',
      header: 'Durum',
      cell: (row) => (
        <Badge variant={DURUM_BADGE[row.durum].variant} dot>
          {DURUM_BADGE[row.durum].etiket}
        </Badge>
      ),
    },
    {
      key: 'sonucSayisi',
      header: 'Sonuç',
      numeric: true,
      cell: (row) => (
        <span className="font-mono text-sm tabular-nums text-core-fg">{row.sonucSayisi}</span>
      ),
    },
    {
      key: 'istekSayisi',
      header: 'İstek',
      numeric: true,
      cell: (row) => (
        <span
          className="font-mono text-sm tabular-nums text-core-muted"
          title="Bu aramanın harcadığı SerpAPI isteği (kota birimi)"
        >
          {row.istekSayisi}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Tarih',
      sortable: true,
      cell: (row) => (
        <span className="font-mono text-sm tabular-nums text-core-muted">
          {new Date(row.createdAt).toLocaleDateString('tr-TR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          })}
        </span>
      ),
    },
    {
      key: 'islemler',
      header: '',
      className: 'w-12',
      cell: (row) => {
        const canGoruntule = ability.can('musteri_bulma.arama.goruntule');
        const canSil = ability.can('musteri_bulma.arama.sil');
        if (!canGoruntule && !canSil) return null;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" aria-label="İşlemler" className="h-8 w-8 p-0">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canGoruntule && (
                <DropdownMenuItem onClick={() => router.push(`/musteri-bulma/gecmis/${row.id}`)}>
                  <Eye className="mr-2 h-4 w-4" />
                  Görüntüle
                </DropdownMenuItem>
              )}
              {canGoruntule && canSil && <DropdownMenuSeparator />}
              {canSil && (
                <DropdownMenuItem
                  className="text-core-danger focus:bg-core-danger-soft focus:text-core-danger"
                  onClick={() => setSilDialog({ open: true, id: row.id, sektor: row.sektor })}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Sil
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  /**
   * "Yeni Arama" başlıkta KALICI durur — eskiden yalnız DataTable'ın boş
   * durumundaydı, yani ilk aramadan sonra kaybolup kullanıcıyı sidebar'a
   * mecbur bırakıyordu (kardeş sayfaya geçiş yolu yoktu).
   */
  const yeniAramaAksiyonu = ability.can('musteri_bulma.arama.olustur') ? (
    <Button variant="primary" size="md" asChild>
      <Link href="/musteri-bulma/yeni-arama">
        <Search className="mr-1.5 h-4 w-4" />
        Yeni Arama
      </Link>
    </Button>
  ) : undefined;

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Geçmiş" geri={{ yol: '/musteri-bulma' }} aksiyon={yeniAramaAksiyonu} />
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface px-6 py-10 text-center">
          <Search className="mx-auto mb-3 h-10 w-10 text-core-muted" strokeWidth={1.5} />
          <p className="text-sm font-medium text-core-fg">Aramalar yüklenirken hata oluştu</p>
          <p className="mt-1 text-sm text-core-muted">Bağlantınızı kontrol edip tekrar deneyin.</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => void refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Geçmiş"
        aciklama="Yaptığınız aramalar, sonuç sayıları ve harcadıkları SerpAPI isteği."
        geri={{ yol: '/musteri-bulma' }}
        aksiyon={yeniAramaAksiyonu}
      />

      <KotaGosterge />

      <div className="overflow-x-auto">
        <DataTable<AramaRow>
          columns={columns}
          data={data?.data ?? []}
          loading={isLoading}
          emptyTitle="Henüz arama yapılmadı"
          emptyDescription="Potansiyel müşteri bulmak için ilk aramanızı başlatın."
          emptyAksiyon={yeniAramaAksiyonu}
          totalCount={data?.meta?.total}
          pageSize={SAYFA_BOYUTU}
          page={page}
          onPageChange={setPage}
          getRowKey={(row) => row.id}
        />
      </div>

      <ConfirmDialog
        open={silDialog.open}
        onOpenChange={(open) => setSilDialog((prev) => ({ ...prev, open }))}
        baslik="Aramayı sil"
        aciklama={`"${silDialog.sektor}" aramasını silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.`}
        onayButonu="Sil"
        yikici
        islem={silMutation.isPending}
        onConfirm={() => silMutation.mutate(silDialog.id)}
      />
    </div>
  );
}
