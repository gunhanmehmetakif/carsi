'use client';

/**
 * /admin/audit-log — Değişmez olay kaydı (FRONTEND.md §6.B.9).
 * Güçlü filtre + DataTable (sayfalama) + satır detay drawer (Dialog: eski/yeni JSON diff).
 * is_rls_bypass olayları rozet ile işaretlenir.
 */

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Shield, Search, ChevronDown, X, ScrollText } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { auditLogApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import type { AuditLogDto } from '@kodbox/shared-types';

const SAYFA_BOYUTU = 20;

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('tr-TR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function JsonDiff({
  etiket,
  deger,
}: {
  etiket: string;
  deger: unknown;
}) {
  if (deger === null || deger === undefined) {
    return (
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
          {etiket}
        </p>
        <p className="text-sm text-core-muted">—</p>
      </div>
    );
  }
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
        {etiket}
      </p>
      <pre className="overflow-auto rounded-sm bg-core-surface-2 p-3 font-mono text-xs text-core-fg">
        {JSON.stringify(deger, null, 2)}
      </pre>
    </div>
  );
}

export default function AdminAuditLogPage() {
  const [sayfa, setSayfa] = React.useState(1);
  const [seciliSatir, setSeciliSatir] = React.useState<AuditLogDto | null>(null);

  // Filtre alanları
  const [tenantIdFlt, setTenantIdFlt] = React.useState('');
  const [aktörFlt, setAktörFlt] = React.useState('');
  const [aksiyonFlt, setAksiyonFlt] = React.useState('');
  const [baslaFlt, setBaslaFlt] = React.useState('');
  const [bitisFlt, setBitisFlt] = React.useState('');
  const [rlsBypassFlt, setRlsBypassFlt] = React.useState<'hepsi' | 'sadece' | 'haric'>('hepsi');

  // Uygulanan filtreler (Ara butonuna basılınca aktif)
  const [aktifFiltre, setAktifFiltre] = React.useState<Record<string, unknown>>({});

  function filtreUygula() {
    const yeni: Record<string, unknown> = {};
    if (tenantIdFlt) yeni.tenantId = tenantIdFlt;
    if (aktörFlt) yeni.actorUserId = aktörFlt;
    if (aksiyonFlt) yeni.action = aksiyonFlt;
    if (baslaFlt) yeni.baslangic = new Date(baslaFlt).toISOString();
    if (bitisFlt) yeni.bitis = new Date(bitisFlt).toISOString();
    if (rlsBypassFlt === 'sadece') yeni.isRlsBypass = 'true';
    if (rlsBypassFlt === 'haric') yeni.isRlsBypass = 'false';
    yeni.limit = SAYFA_BOYUTU;
    yeni.offset = (sayfa - 1) * SAYFA_BOYUTU;
    setAktifFiltre(yeni);
    setSayfa(1);
  }

  function filtreSifirla() {
    setTenantIdFlt('');
    setAktörFlt('');
    setAksiyonFlt('');
    setBaslaFlt('');
    setBitisFlt('');
    setRlsBypassFlt('hepsi');
    setAktifFiltre({ limit: SAYFA_BOYUTU, offset: 0 });
    setSayfa(1);
  }

  const sorguFiltre = React.useMemo(
    () => ({
      ...aktifFiltre,
      limit: SAYFA_BOYUTU,
      offset: (sayfa - 1) * SAYFA_BOYUTU,
    }),
    [aktifFiltre, sayfa],
  );

  const {
    data: auditLog,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.auditLog(sorguFiltre),
    queryFn: () => auditLogApi.liste(sorguFiltre as Record<string, unknown>),
  });

  const satirlar: AuditLogDto[] = Array.isArray(auditLog) ? auditLog : [];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          baslik="Audit Log"
          aciklama="Değişmez sistem olay kaydı — tüm ekleme, değiştirme, silme ve özel erişimler."
        />
        <div className="rounded-md border border-core-border bg-core-surface p-8 text-center">
          <p className="text-sm text-core-muted">Audit log yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  const kolonlar: ColumnDef<AuditLogDto>[] = [
    {
      key: 'createdAt',
      header: 'Zaman',
      sortable: true,
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-core-muted whitespace-nowrap">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actorUserId',
      header: 'Aktör',
      cell: (row) => (
        <span className="font-mono text-xs">{row.actorUserId ?? '—'}</span>
      ),
    },
    {
      key: 'tenantId',
      header: 'Firma',
      cell: (row) => (
        <span className="font-mono text-xs">{row.tenantId ?? <span className="text-core-muted">Platform</span>}</span>
      ),
    },
    {
      key: 'action',
      header: 'Aksiyon',
      cell: (row) => (
        <code className="rounded-sm bg-core-surface-2 px-1.5 py-0.5 font-mono text-xs text-core-fg">
          {row.action}
        </code>
      ),
    },
    {
      key: 'resourceType',
      header: 'Kayıt',
      cell: (row) => (
        <span className="text-sm">
          {row.resourceType ? (
            <>
              <span className="font-medium">{row.resourceType}</span>
              {row.resourceId && (
                <span className="ml-1 font-mono text-xs text-core-muted">
                  #{row.resourceId.slice(0, 8)}
                </span>
              )}
            </>
          ) : (
            <span className="text-core-muted">—</span>
          )}
        </span>
      ),
    },
    {
      key: 'isRlsBypass',
      header: 'Bypass',
      cell: (row) =>
        row.isRlsBypass ? (
          <Badge variant="donduruldu" dot>
            <Shield className="h-3 w-3" />
            RLS Bypass
          </Badge>
        ) : null,
    },
    {
      key: '_detay',
      header: '',
      cell: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setSeciliSatir(row);
          }}
        >
          <ChevronDown className="h-4 w-4" />
          <span className="sr-only">Detay</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Audit Log"
        aciklama="Değişmez sistem olay kaydı — tüm ekleme, değiştirme, silme ve özel erişimler."
      />

      {/* Filtre Paneli */}
      <div className="rounded-md border border-core-border bg-core-surface p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="flt-tenant">Firma ID</Label>
            <Input
              id="flt-tenant"
              value={tenantIdFlt}
              onChange={(e) => setTenantIdFlt(e.target.value)}
              placeholder="uuid..."
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="flt-aktor">Aktör Kullanıcı ID</Label>
            <Input
              id="flt-aktor"
              value={aktörFlt}
              onChange={(e) => setAktörFlt(e.target.value)}
              placeholder="uuid..."
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="flt-aksiyon">Aksiyon</Label>
            <Input
              id="flt-aksiyon"
              value={aksiyonFlt}
              onChange={(e) => setAksiyonFlt(e.target.value)}
              placeholder="örn: firma.firma.olustur"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="flt-bypass">RLS Bypass</Label>
            <Select
              value={rlsBypassFlt}
              onValueChange={(v) => setRlsBypassFlt(v as 'hepsi' | 'sadece' | 'haric')}
            >
              <SelectTrigger id="flt-bypass">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hepsi">Hepsi</SelectItem>
                <SelectItem value="sadece">Yalnız Bypass</SelectItem>
                <SelectItem value="haric">Bypass Hariç</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="flt-baslangic">Başlangıç Tarihi</Label>
            <Input
              id="flt-baslangic"
              type="datetime-local"
              value={baslaFlt}
              onChange={(e) => setBaslaFlt(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="flt-bitis">Bitiş Tarihi</Label>
            <Input
              id="flt-bitis"
              type="datetime-local"
              value={bitisFlt}
              onChange={(e) => setBitisFlt(e.target.value)}
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2">
            <Button onClick={filtreUygula} className="flex-1 sm:flex-none">
              <Search className="mr-1.5 h-4 w-4" />
              Ara
            </Button>
            <Button variant="ghost" onClick={filtreSifirla} size="md">
              <X className="mr-1 h-4 w-4" />
              Sıfırla
            </Button>
          </div>
        </div>
      </div>

      {/* Tablo */}
      <div className="overflow-x-auto">
        <DataTable<AuditLogDto>
          columns={kolonlar}
          data={satirlar}
          loading={isLoading}
          loadingRows={SAYFA_BOYUTU}
          emptyTitle="Olay bulunamadı"
          emptyDescription="Filtreyi değiştirerek tekrar deneyin."
          emptyIkon={ScrollText}
          page={sayfa}
          pageSize={SAYFA_BOYUTU}
          onPageChange={setSayfa}
          getRowKey={(row) => row.id}
        />
      </div>

      {/* Detay Drawer (Dialog) */}
      <Dialog open={seciliSatir !== null} onOpenChange={(o) => !o && setSeciliSatir(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Olay Detayı
              {seciliSatir?.isRlsBypass && (
                <Badge variant="donduruldu" dot>
                  <Shield className="h-3 w-3" />
                  RLS Bypass
                </Badge>
              )}
            </DialogTitle>
            {seciliSatir && (
              <DialogDescription className="font-mono text-xs">
                {seciliSatir.id} · {formatDate(seciliSatir.createdAt)}
              </DialogDescription>
            )}
          </DialogHeader>

          {seciliSatir && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    Aksiyon
                  </p>
                  <code className="rounded-sm bg-core-surface-2 px-2 py-1 font-mono text-sm text-core-fg">
                    {seciliSatir.action}
                  </code>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    IP Adresi
                  </p>
                  <p className="font-mono text-sm">{seciliSatir.ip ?? '—'}</p>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    Aktör
                  </p>
                  <p className="font-mono text-sm">{seciliSatir.actorUserId ?? '—'}</p>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    Firma
                  </p>
                  <p className="font-mono text-sm">{seciliSatir.tenantId ?? 'Platform'}</p>
                </div>
                {seciliSatir.resourceType && (
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                      Kayıt Türü
                    </p>
                    <p className="text-sm">{seciliSatir.resourceType}</p>
                  </div>
                )}
                {seciliSatir.resourceId && (
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                      Kayıt ID
                    </p>
                    <p className="font-mono text-sm">{seciliSatir.resourceId}</p>
                  </div>
                )}
              </div>

              {/* Eski → Yeni diff */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <JsonDiff etiket="Eski Değer" deger={seciliSatir.oldValue} />
                <JsonDiff etiket="Yeni Değer" deger={seciliSatir.newValue} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
