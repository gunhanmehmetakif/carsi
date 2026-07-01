'use client';

/**
 * /admin/moduller — Kayıtlı modüller registry (FRONTEND.md §6.B.8).
 * Salt görüntüleme: modüller kodla eklenir, panelden değiştirilemez.
 */

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Puzzle,
  Wifi,
  Globe,
  Table2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { modullerApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import type { ModuleRegistryDto } from '@kodbox/shared-types';

export default function AdminModullerPage() {
  const [acikModul, setAcikModul] = React.useState<string | null>(null);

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
        <div className="flex items-center gap-2">
          <Puzzle className="h-4 w-4 shrink-0 text-core-muted" />
          <div>
            <p className="font-medium text-core-fg">{row.ad}</p>
            <p className="font-mono text-xs text-core-muted">{row.id}</p>
          </div>
        </div>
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

      {/* Detay kartları */}
      {!isLoading && modulListesi.length > 0 && (
        <div className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-semibold text-core-fg">
            Modül Detayları
          </h2>
          {modulListesi.map((modul) => {
            const acik = acikModul === modul.id;
            return (
              <Card key={modul.id} className="overflow-hidden">
                <CardHeader
                  className="cursor-pointer select-none"
                  onClick={() => setAcikModul(acik ? null : modul.id)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Puzzle className="h-5 w-5 text-core-accent" />
                      <div>
                        <CardTitle className="text-base">{modul.ad}</CardTitle>
                        <p className="font-mono text-xs text-core-muted">{modul.id}</p>
                      </div>
                      <Badge variant={modul.aktif ? 'aktif' : 'pasif'} dot>
                        {modul.aktif ? 'Aktif' : 'Pasif'}
                      </Badge>
                      {modul.misafirYuzeyVar && (
                        <Badge variant="beklemede">
                          <Globe className="mr-1 h-3 w-3" />
                          Misafir Yüzeyi
                        </Badge>
                      )}
                    </div>
                    {acik ? (
                      <ChevronDown className="h-4 w-4 text-core-muted" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-core-muted" />
                    )}
                  </div>
                </CardHeader>

                {acik && (
                  <CardContent className="border-t border-core-border pt-4">
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                      {/* Capability'ler */}
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                          Capability'ler ({modul.capabilities.length})
                        </p>
                        {modul.capabilities.length === 0 ? (
                          <p className="text-sm text-core-muted">—</p>
                        ) : (
                          <ul className="flex flex-col gap-1">
                            {modul.capabilities.map((cap) => (
                              <li key={cap}>
                                <code className="rounded-sm bg-core-surface-2 px-1.5 py-0.5 font-mono text-xs text-core-fg">
                                  {cap}
                                </code>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* İç Özellikler */}
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                          İç Özellikler ({modul.icOzellikler.length})
                        </p>
                        {modul.icOzellikler.length === 0 ? (
                          <p className="text-sm text-core-muted">—</p>
                        ) : (
                          <ul className="flex flex-col gap-1">
                            {modul.icOzellikler.map((ic) => (
                              <li key={ic}>
                                <code className="rounded-sm bg-core-surface-2 px-1.5 py-0.5 font-mono text-xs text-core-fg">
                                  {ic}
                                </code>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Realtime Events */}
                      <div>
                        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                          <Wifi className="h-3 w-3" />
                          Realtime Eventler ({modul.realtimeEventler.length})
                        </p>
                        {modul.realtimeEventler.length === 0 ? (
                          <p className="text-sm text-core-muted">—</p>
                        ) : (
                          <ul className="flex flex-col gap-1">
                            {modul.realtimeEventler.map((ev) => (
                              <li key={ev}>
                                <code className="rounded-sm bg-core-surface-2 px-1.5 py-0.5 font-mono text-xs text-core-fg">
                                  {ev}
                                </code>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Tablolar / RLS */}
                    <div className="mt-4 flex items-center gap-2 rounded-sm border border-core-border bg-core-surface-2 px-3 py-2">
                      <Table2 className="h-4 w-4 shrink-0 text-core-muted" />
                      <p className="text-sm text-core-muted">
                        Tablo/RLS bilgisi modül bootstrap'ta manifest'ten okunur.
                        Mevcut tablolar Prisma schema'sında yer alır.
                      </p>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
