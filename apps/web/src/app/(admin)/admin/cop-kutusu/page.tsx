'use client';

/**
 * /admin/cop-kutusu — 30 gün çöp kutusu (FRONTEND.md §6.B.10).
 * DataTable: Tür, Ad, Silen, Silinme, Kalan gün (renk uyarısı), [Geri yükle].
 * Geri yükle → ConfirmDialog → copKutusuApi.restore.
 */

import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2, RotateCcw, AlertTriangle, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { copKutusuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import type { TrashItemDto } from '@kodbox/shared-types';

function KalanGunBadge({ gun }: { gun: number }) {
  if (gun <= 3) {
    return (
      <span className="flex items-center gap-1 font-mono text-sm font-medium text-core-danger">
        <AlertTriangle className="h-3.5 w-3.5" />
        {gun} gün
      </span>
    );
  }
  if (gun <= 7) {
    return (
      <span className="flex items-center gap-1 font-mono text-sm font-medium text-core-warn">
        <Clock className="h-3.5 w-3.5" />
        {gun} gün
      </span>
    );
  }
  return (
    <span className="font-mono text-sm tabular-nums text-core-muted">{gun} gün</span>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('tr-TR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminCopKutusuPage() {
  const qc = useQueryClient();
  const [geriYukleHedef, setGeriYukleHedef] = React.useState<TrashItemDto | null>(null);

  const {
    data: liste,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.copKutusu(),
    queryFn: () => copKutusuApi.liste(),
  });

  const { mutate: geriYukle, isPending } = useMutation({
    mutationFn: (id: string) => copKutusuApi.geriYukle(id),
    onSuccess: () => {
      toast.success('Başarıyla geri yüklendi', {
        description: 'Kayıt ve yetkiler geri yüklendi.',
      });
      qc.invalidateQueries({ queryKey: queryKeys.copKutusu() });
      qc.invalidateQueries({ queryKey: queryKeys.firmalar() });
      setGeriYukleHedef(null);
    },
    onError: () => {
      toast.error('Geri yükleme başarısız', { duration: Infinity });
    },
  });

  const copListesi: TrashItemDto[] = Array.isArray(liste) ? liste : [];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          baslik="Çöp Kutusu"
          aciklama="Silinen kayıtlar 30 gün boyunca burada tutulur ve geri yüklenebilir."
        />
        <div className="rounded-md border border-core-border bg-core-surface p-8 text-center">
          <p className="text-sm text-core-muted">Çöp kutusu yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  const kolonlar: ColumnDef<TrashItemDto>[] = [
    {
      key: 'tur',
      header: 'Tür',
      cell: (row) => (
        <Badge variant={row.tur === 'firma' ? 'donduruldu' : 'beklemede'}>
          {row.tur === 'firma' ? 'Firma' : 'Modül Verisi'}
        </Badge>
      ),
    },
    {
      key: 'ad',
      header: 'Ad',
      cell: (row) => (
        <span className="font-medium text-core-fg">{row.ad}</span>
      ),
    },
    {
      key: 'deletedBy',
      header: 'Silen',
      cell: (row) => (
        <span className="font-mono text-xs text-core-muted">
          {row.deletedBy ?? '—'}
        </span>
      ),
    },
    {
      key: 'deletedAt',
      header: 'Silinme Tarihi',
      sortable: true,
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-core-muted whitespace-nowrap">
          {formatDate(row.deletedAt)}
        </span>
      ),
    },
    {
      key: 'kalanGun',
      header: 'Kalan',
      numeric: true,
      cell: (row) => <KalanGunBadge gun={row.kalanGun} />,
    },
    {
      key: '_aksiyon',
      header: '',
      cell: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setGeriYukleHedef(row);
          }}
          className="text-core-accent"
        >
          <RotateCcw className="mr-1.5 h-4 w-4" />
          Geri Yükle
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Çöp Kutusu"
        aciklama="Silinen kayıtlar 30 gün boyunca burada tutulur ve geri yüklenebilir."
      />

      {copListesi.length === 0 && !isLoading ? (
        <EmptyState
          ikon={Trash2}
          baslik="Çöp kutusu boş"
          aciklama="Silinen firma veya modül verisi burada görünecek."
        />
      ) : (
        <div className="overflow-x-auto rounded-md border border-core-border">
          <DataTable<TrashItemDto>
            columns={kolonlar}
            data={copListesi}
            loading={isLoading}
            loadingRows={5}
            emptyTitle="Çöp kutusu boş"
            emptyDescription="Silinen kayıtlar otomatik burada görünür."
            getRowKey={(row) => row.id}
          />
        </div>
      )}

      {/* Geri yükleme onayı */}
      <ConfirmDialog
        open={geriYukleHedef !== null}
        onOpenChange={(o) => !o && setGeriYukleHedef(null)}
        baslik="Kaydı geri yükle"
        aciklama={`"${geriYukleHedef?.ad}" adlı kayıt ve ilgili yetkiler geri yüklenecek. Onaylıyor musunuz?`}
        onayButonu="Geri Yükle"
        islem={isPending}
        onConfirm={() => {
          if (geriYukleHedef) geriYukle(geriYukleHedef.id);
        }}
      />
    </div>
  );
}
