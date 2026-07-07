'use client';

/**
 * /admin/moduller — Kayıtlı modüller registry (FRONTEND.md §6.B.8).
 * Salt görüntüleme: modüller kodla eklenir, panelden değiştirilemez.
 */

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Puzzle, Wifi, Globe } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { modullerApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import type { ModuleRegistryDto } from '@kodbox/shared-types';

export default function AdminModullerPage() {
  const {
    data: moduller,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.moduller(),
    queryFn: () => modullerApi.liste(),
  });

  const modulListesi: ModuleRegistryDto[] = Array.isArray(moduller) ? moduller : [];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          baslik="Modüller"
          aciklama="Sisteme kayıtlı modüller ve manifest bilgisi (salt görüntüleme)."
        />
        <div className="rounded-md border border-core-border bg-core-surface p-8 text-center">
          <p className="text-sm text-core-muted">Modüller yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  const kolonlar: ColumnDef<ModuleRegistryDto>[] = [
    {
      key: 'ad',
      header: 'Modül Adı',
      cell: (row) => (
        <Link
          href={`/admin/moduller/${row.id}`}
          className="flex items-center gap-2 hover:underline"
        >
          <Puzzle className="h-4 w-4 shrink-0 text-core-muted" />
          <div>
            <p className="font-medium text-core-fg">{row.ad}</p>
            <p className="font-mono text-xs text-core-muted">{row.id}</p>
          </div>
        </Link>
      ),
    },
    {
      key: 'aktif',
      header: 'Durum',
      cell: (row) => (
        <Badge variant={row.aktif ? 'aktif' : 'pasif'} dot>
          {row.aktif ? 'Aktif' : 'Pasif'}
        </Badge>
      ),
    },
    {
      key: 'misafirYuzeyVar',
      header: 'Misafir Yüzeyi',
      cell: (row) =>
        row.misafirYuzeyVar ? (
          <div className="flex items-center gap-1 text-sm text-core-success">
            <Globe className="h-3.5 w-3.5" />
            <span>Var</span>
          </div>
        ) : (
          <span className="text-sm text-core-muted">Yok</span>
        ),
    },
    {
      key: 'capabilities',
      header: 'Capability Sayısı',
      numeric: true,
      cell: (row) => (
        <span className="font-mono tabular-nums">{row.capabilities.length}</span>
      ),
    },
    {
      key: 'realtimeEventler',
      header: 'Realtime Event',
      numeric: true,
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          {row.realtimeEventler.length > 0 && (
            <Wifi className="h-3.5 w-3.5 text-core-accent" />
          )}
          <span className="font-mono tabular-nums">{row.realtimeEventler.length}</span>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Modüller"
        aciklama="Sisteme kayıtlı modüller ve manifest bilgisi (salt görüntüleme)."
      />

      {/* Tablo görünümü */}
      <div className="overflow-x-auto rounded-md border border-core-border">
        <DataTable<ModuleRegistryDto>
          columns={kolonlar}
          data={modulListesi}
          loading={isLoading}
          loadingRows={3}
          emptyTitle="Kayıtlı modül yok"
          emptyDescription="Modüller uygulama başlangıcında manifest ile kaydolur."
          emptyIkon={Puzzle}
          getRowKey={(row) => row.id}
        />
      </div>
    </div>
  );
}
