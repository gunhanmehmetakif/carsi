'use client';

/**
 * /admin — Platform Genel Bakış (FRONTEND.md §6.B.1).
 * Stat kartları + son audit olayları mini tablo + sistem uyarıları + hızlı aksiyon.
 * Realtime: sistem uyarıları canlı (useRealtime).
 */

import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Users,
  Activity,
  Trash2,
  AlertTriangle,
  Plus,
  Info,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { firmalarApi, auditLogApi, copKutusuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useRealtime } from '@/lib/realtime';
import type { AuditLogDto } from '@kodbox/shared-types';

interface SistemUyarisi {
  id: string;
  severity: 'info' | 'uyari' | 'kritik';
  mesaj: string;
  kaynak?: string;
  createdAt: string;
}

// Küçük satır-içi hata kutusu (boş≠hata; DESIGN §8.10 ruhuna uygun kompakt varyant)
function StatHata({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-core-border bg-core-surface p-4 text-center">
      <AlertTriangle className="h-4 w-4 text-core-danger" />
      <p className="text-xs text-core-muted">Yüklenemedi</p>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={onRetry}
      >
        Tekrar dene
      </Button>
    </div>
  );
}

export default function AdminGenelBakisPage() {
  const qc = useQueryClient();

  const {
    data: firmalar,
    isLoading: firmaYukleniyor,
    isError: firmaHata,
    refetch: firmaTekrarDene,
  } = useQuery({
    queryKey: queryKeys.firmalar(),
    queryFn: () => firmalarApi.liste(),
  });

  const {
    data: auditLog,
    isLoading: auditYukleniyor,
    isError: auditHata,
    refetch: auditTekrarDene,
  } = useQuery({
    queryKey: queryKeys.auditLog({ limit: '10' }),
    queryFn: () => auditLogApi.liste({ limit: 10 } as Record<string, unknown>),
  });

  const {
    data: copKutusu,
    isLoading: copYukleniyor,
    isError: copHata,
    refetch: copTekrarDene,
  } = useQuery({
    queryKey: queryKeys.copKutusu(),
    queryFn: () => copKutusuApi.liste(),
  });

  // Sistem uyarıları — gerçek API yoksa yerel state (alert_log gelecekte eklenebilir)
  const [sistemUyarilari, setSistemUyarilari] = React.useState<SistemUyarisi[]>([]);

  // Realtime: sistem uyarısı gelince listeye ekle ve sorguları tazeله
  useRealtime('sistem.uyarisi', (payload: unknown) => {
    const uyari = payload as SistemUyarisi;
    setSistemUyarilari((prev) => [uyari, ...prev].slice(0, 20));
    qc.invalidateQueries({ queryKey: queryKeys.auditLog() });
  });

  // Hesaplar
  const toplamFirma = Array.isArray(firmalar) ? firmalar.length : 0;
  const aktifKullanici = Array.isArray(firmalar)
    ? (firmalar as Array<{ kullaniciSayisi?: number }>).reduce((acc, f) => {
        return acc + (f.kullaniciSayisi ?? 0);
      }, 0)
    : 0;
  const bugunOlay = Array.isArray(auditLog)
    ? auditLog.filter((e: AuditLogDto) => {
        const bugun = new Date();
        const tarih = new Date(e.createdAt);
        return (
          tarih.getFullYear() === bugun.getFullYear() &&
          tarih.getMonth() === bugun.getMonth() &&
          tarih.getDate() === bugun.getDate()
        );
      }).length
    : 0;
  const bekleyenCop = Array.isArray(copKutusu) ? copKutusu.length : 0;

  // Mini audit tablo kolonları
  const auditKolonlar: ColumnDef<AuditLogDto>[] = [
    {
      key: 'createdAt',
      header: 'Zaman',
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-core-muted">
          {new Date(row.createdAt).toLocaleString('tr-TR', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ),
    },
    {
      key: 'actorUserId',
      header: 'Aktör',
      cell: (row) => (
        <span className="text-sm">{row.actorUserId ?? '—'}</span>
      ),
    },
    {
      key: 'action',
      header: 'Aksiyon',
      cell: (row) => (
        <span className="font-mono text-xs">{row.action}</span>
      ),
    },
    {
      key: 'isRlsBypass',
      header: 'Bypass',
      cell: (row) =>
        row.isRlsBypass ? (
          <Badge variant="donduruldu" dot>
            RLS Bypass
          </Badge>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Genel Bakış"
        aciklama="Sistem nabzı — firmalar, kullanıcılar, olaylar."
        aksiyon={
          <Button asChild size="md">
            <Link href="/admin/firmalar/yeni">
              <Plus className="mr-1.5 h-4 w-4" />
              Yeni Firma
            </Link>
          </Button>
        }
      />

      {/* Stat Kartları */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {firmaYukleniyor ? (
          <>
            <Skeleton className="h-24 rounded-md" />
            <Skeleton className="h-24 rounded-md" />
          </>
        ) : firmaHata ? (
          <>
            <StatHata onRetry={() => firmaTekrarDene()} />
            <StatHata onRetry={() => firmaTekrarDene()} />
          </>
        ) : (
          <>
            <StatCard
              etiket="Toplam Firma"
              deger={toplamFirma}
            />
            <StatCard
              etiket="Aktif Kullanıcı"
              deger={aktifKullanici}
            />
          </>
        )}
        {auditYukleniyor ? (
          <Skeleton className="h-24 rounded-md" />
        ) : auditHata ? (
          <StatHata onRetry={() => auditTekrarDene()} />
        ) : (
          <StatCard
            etiket="Bugünkü Olay / Uyarı"
            deger={bugunOlay}
            trendYon={bugunOlay > 5 ? 'asagi' : 'yatay'}
          />
        )}
        {copYukleniyor ? (
          <Skeleton className="h-24 rounded-md" />
        ) : copHata ? (
          <StatHata onRetry={() => copTekrarDene()} />
        ) : (
          <StatCard
            etiket="Bekleyen Çöp Kutusu"
            deger={bekleyenCop}
            trendYon={bekleyenCop > 0 ? 'asagi' : 'yatay'}
          />
        )}
      </div>

      {/* Alt bölge: Son olaylar + Sistem uyarıları */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Son Audit Olayları — 2/3 genişlik */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-4 w-4 text-core-muted" />
                  Son Olaylar
                </CardTitle>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/admin/audit-log">Tümünü gör →</Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {auditHata ? (
                <div className="p-4">
                  <StatHata onRetry={() => auditTekrarDene()} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <DataTable<AuditLogDto>
                    columns={auditKolonlar}
                    data={Array.isArray(auditLog) ? (auditLog as AuditLogDto[]).slice(0, 10) : []}
                    loading={auditYukleniyor}
                    loadingRows={5}
                    emptyTitle="Henüz olay yok"
                    emptyDescription="Sistem aktivitesi burada görünecek."
                    getRowKey={(row) => row.id}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sistem Uyarıları — 1/3 genişlik */}
        <div>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-core-warn" />
                Sistem Uyarıları
                {sistemUyarilari.length > 0 && (
                  <span className="ml-auto inline-flex h-5 w-5 items-center justify-center rounded-full bg-core-danger text-[10px] font-semibold text-white">
                    {sistemUyarilari.length}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {sistemUyarilari.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <Info className="h-8 w-8 text-core-muted" />
                  <p className="text-sm text-core-muted">
                    Aktif uyarı yok.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {sistemUyarilari.map((u) => (
                    <li
                      key={u.id}
                      className="flex items-start gap-2 rounded-sm border border-core-border p-2.5 text-sm"
                    >
                      {u.severity === 'kritik' ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-core-danger" />
                      ) : u.severity === 'uyari' ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-core-warn" />
                      ) : (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-core-muted" />
                      )}
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-core-fg">{u.mesaj}</span>
                        {u.kaynak && (
                          <span className="text-xs text-core-muted">{u.kaynak}</span>
                        )}
                        <span className="font-mono text-[11px] text-core-muted">
                          {new Date(u.createdAt).toLocaleString('tr-TR')}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Hızlı Kısayollar */}
          <div className="mt-4 flex flex-col gap-2">
            <Button variant="secondary" size="sm" className="w-full justify-start" asChild>
              <Link href="/admin/firmalar">
                <Building2 className="mr-2 h-4 w-4" />
                Firmaları Yönet
              </Link>
            </Button>
            <Button variant="secondary" size="sm" className="w-full justify-start" asChild>
              <Link href="/admin/audit-log">
                <Activity className="mr-2 h-4 w-4" />
                Audit Log
              </Link>
            </Button>
            <Button variant="secondary" size="sm" className="w-full justify-start" asChild>
              <Link href="/admin/cop-kutusu">
                <Trash2 className="mr-2 h-4 w-4" />
                Çöp Kutusu {bekleyenCop > 0 && `(${bekleyenCop})`}
              </Link>
            </Button>
            <Button variant="secondary" size="sm" className="w-full justify-start" asChild>
              <Link href="/admin/moduller">
                <Users className="mr-2 h-4 w-4" />
                Modüller
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
