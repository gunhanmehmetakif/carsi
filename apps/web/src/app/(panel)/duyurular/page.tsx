'use client';

/**
 * Duyurular listesi — /duyurular (FRONTEND.md §6.E.1).
 * Cap: duyuru.duyuru.*; aksiyon butonları per-cap render edilir.
 * Realtime: duyuru.duyuru.yeni + duyuru.duyuru.guncellendi → cache invalidate.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Plus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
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
import { duyurularApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtime } from '@/lib/realtime';

// ─── Tipler ───────────────────────────────────────────────────────────────────

/**
 * Satır tipi — DataTable<T extends Record<string, unknown>> kısıtına uymak için
 * indeks imzası eklendi; akıllı özellik erişimi (row.id vb.) yine de string döner.
 */
interface DuyuruRow {
  id: string;
  baslik: string;
  icerik: string;
  durum: 'aktif' | 'taslak';
  olusturanAd?: string | null;
  createdAt: string;
  [key: string]: unknown;
}

// ─── Sayfa ────────────────────────────────────────────────────────────────────

export default function DuyurularPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ability = useAbility();

  const [silDialog, setSilDialog] = React.useState<{
    open: boolean;
    id: string;
    baslik: string;
  }>({ open: false, id: '', baslik: '' });

  // ── Veri sorgusu ─────────────────────────────────────────────────────────────
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.duyurular(),
    queryFn: async () => {
      const result = await duyurularApi.liste();
      return result as DuyuruRow[];
    },
  });

  // ── Sil mutasyonu ─────────────────────────────────────────────────────────────
  const silMutation = useMutation({
    mutationFn: (id: string) => duyurularApi.sil(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.duyurular() });
      toast.success('Duyuru silindi');
      setSilDialog({ open: false, id: '', baslik: '' });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Duyuru silinemedi';
      toast.error(msg, { duration: Infinity });
    },
  });

  // ── Realtime abonelikleri ─────────────────────────────────────────────────────
  useRealtime('duyuru.duyuru.yeni', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.duyurular() });
  });
  useRealtime('duyuru.duyuru.guncellendi', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.duyurular() });
  });

  // ── Tablo kolonları ───────────────────────────────────────────────────────────
  const columns: ColumnDef<DuyuruRow>[] = [
    {
      key: 'baslik',
      header: 'Başlık',
      cell: (row) => (
        <span className="font-medium text-core-fg">{row.baslik}</span>
      ),
    },
    {
      key: 'durum',
      header: 'Durum',
      cell: (row) => (
        <Badge variant={row.durum === 'aktif' ? 'aktif' : 'pasif'} dot>
          {row.durum === 'aktif' ? 'Aktif' : 'Taslak'}
        </Badge>
      ),
    },
    {
      key: 'olusturanAd',
      header: 'Oluşturan',
      cell: (row) => (
        <span className="text-sm text-core-muted">
          {(row.olusturanAd as string | null | undefined) ?? '—'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Tarih',
      sortable: true,
      cell: (row) => (
        <span className="font-mono text-sm tabular-nums text-core-muted">
          {new Date(row.createdAt as string).toLocaleDateString('tr-TR', {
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
        const canDuzenle = ability.can('duyuru.duyuru.duzenle');
        const canSil = ability.can('duyuru.duyuru.sil');
        if (!canDuzenle && !canSil) return null;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                aria-label="İşlemler"
                className="h-8 w-8 p-0"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canDuzenle && (
                <DropdownMenuItem
                  onClick={() =>
                    router.push(`/duyurular/${row.id as string}`)
                  }
                >
                  <Pencil className="mr-2 h-4 w-4" />
                  Düzenle
                </DropdownMenuItem>
              )}
              {canDuzenle && canSil && <DropdownMenuSeparator />}
              {canSil && (
                <DropdownMenuItem
                  className="text-core-danger focus:bg-core-danger-soft focus:text-core-danger"
                  onClick={() =>
                    setSilDialog({
                      open: true,
                      id: row.id as string,
                      baslik: row.baslik as string,
                    })
                  }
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

  // ── Hata durumu ───────────────────────────────────────────────────────────────
  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Duyurular" />
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface px-6 py-10 text-center">
          <Megaphone
            className="mx-auto mb-3 h-10 w-10 text-core-muted"
            strokeWidth={1.5}
          />
          <p className="text-sm font-medium text-core-fg">
            Duyurular yüklenirken hata oluştu
          </p>
          <p className="mt-1 text-sm text-core-muted">
            Bağlantınızı kontrol edip tekrar deneyin.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => void refetch()}
          >
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* PageHeader */}
      <PageHeader
        baslik="Duyurular"
        aksiyon={
          ability.can('duyuru.duyuru.olustur') ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => router.push('/duyurular/yeni')}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Duyuru
            </Button>
          ) : undefined
        }
      />

      {/* Tablo (yatay kaydırma mobilde — FRONTEND.md §9) */}
      <div className="overflow-x-auto">
        <DataTable<DuyuruRow>
          columns={columns}
          data={data ?? []}
          loading={isLoading}
          emptyTitle="Henüz duyuru yok"
          emptyDescription="Müşterilerinizle paylaşmak istediğiniz ilk duyuruyu oluşturun."
          emptyAksiyon={
            ability.can('duyuru.duyuru.olustur') ? (
              <Button
                variant="primary"
                size="md"
                onClick={() => router.push('/duyurular/yeni')}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Duyuru Oluştur
              </Button>
            ) : undefined
          }
          getRowKey={(row) => row.id as string}
        />
      </div>

      {/* Silme onay modalı */}
      <ConfirmDialog
        open={silDialog.open}
        onOpenChange={(open) => setSilDialog((prev) => ({ ...prev, open }))}
        baslik="Duyuruyu sil"
        aciklama={`"${silDialog.baslik}" başlıklı duyuruyu silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.`}
        onayButonu="Sil"
        yikici
        islem={silMutation.isPending}
        onConfirm={() => silMutation.mutate(silDialog.id)}
      />
    </div>
  );
}
