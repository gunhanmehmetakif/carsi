'use client';

/**
 * Randevu Talepleri — /randevu/talepler · PRD "Frontend Sayfaları §2" (v1.7/v1.8).
 * Yalnız `durum=beklemede` randevular; satır aksiyonları [Onayla]/[Reddet].
 * Sidebar'da yalnız onayModu=manuel iken anlamlıdır ama route her zaman erişilebilir
 * (manifest koşullu görünürlük tanımlamıyor — MODULE-STANDARD §1.18 kapsamı dışı).
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, Clock3, Eye } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { DataTable } from '@/components/core/DataTable';
import type { ColumnDef } from '@/components/core/DataTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

import { randevuApi } from '@/lib/api/endpoints';
import { ApiRequestError } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtimeMany } from '@/lib/realtime';
import { RandevuDetayDrawer } from '@/modules/randevu/components/RandevuDetayDrawer';
import { RandevuFormDialog } from '@/modules/randevu/components/RandevuFormDialog';
import type { RandevuListeMeta, RandevuListeSatiri, RandevuDetayDto } from '@/modules/randevu/types';

const SAYFA_BOYUTU = 20;

const RANDEVU_EVENTLERI = [
  'randevu.randevu.yeni',
  'randevu.randevu.beklemede',
  'randevu.randevu.onaylandi',
  'randevu.randevu.tamamlandi',
  'randevu.randevu.gelmedi',
  'randevu.randevu.iptal',
];

function hataMesaji(e: unknown, varsayilan: string): string {
  return e instanceof ApiRequestError ? e.body.message || varsayilan : varsayilan;
}

export default function RandevuTaleplerPage() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canDuzenle = ability.can('randevu.randevu.duzenle');
  const canIptal = ability.can('randevu.randevu.iptal');

  const [sayfa, setSayfa] = useState(1);
  const [detayId, setDetayId] = useState<string | null>(null);
  const [duzenlenecek, setDuzenlenecek] = useState<RandevuDetayDto | null>(null);
  const [formAcik, setFormAcik] = useState(false);
  const [reddetHedef, setReddetHedef] = useState<RandevuListeSatiri | null>(null);
  const [reddetSebep, setReddetSebep] = useState('');

  const params = { sayfa, adet: SAYFA_BOYUTU };
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.randevu.talepler(params),
    queryFn: async () => {
      const res = await randevuApi.talepler(params);
      return res as { data: RandevuListeSatiri[]; meta?: RandevuListeMeta };
    },
  });

  useRealtimeMany(RANDEVU_EVENTLERI, () => {
    void queryClient.invalidateQueries({ queryKey: ['randevu'] });
  });

  const onaylaMutation = useMutation({
    mutationFn: (id: string) => randevuApi.onayla(id),
    onSuccess: () => { toast.success('Randevu onaylandı'); void queryClient.invalidateQueries({ queryKey: ['randevu'] }); },
    onError: (e) => toast.error(hataMesaji(e, 'Onaylanamadı')),
  });

  const reddetMutation = useMutation({
    mutationFn: () => randevuApi.reddet(reddetHedef!.id, { sebep: reddetSebep || null }),
    onSuccess: () => {
      toast.success('Randevu reddedildi');
      setReddetHedef(null);
      setReddetSebep('');
      void queryClient.invalidateQueries({ queryKey: ['randevu'] });
    },
    onError: (e) => toast.error(hataMesaji(e, 'Reddedilemedi')),
  });

  const columns: ColumnDef<RandevuListeSatiri>[] = [
    { key: 'tarih', header: 'Tarih / Saat', cell: (r) => <span className="font-mono text-sm text-core-fg">{r.tarih} · {r.saat}</span> },
    {
      key: 'kisi',
      header: 'Kişi',
      cell: (r) => (
        <div>
          <p className="text-sm font-medium text-core-fg">{r.kisiAd} {r.kisiSoyad}</p>
          <p className="text-xs text-core-muted">{r.telefon}</p>
        </div>
      ),
    },
    { key: 'sebep', header: 'Sebep', cell: (r) => <span className="text-sm text-core-fg">{r.sebep ?? '—'}</span> },
    { key: 'calisan', header: 'Çalışan', cell: (r) => <span className="text-sm text-core-muted">{r.calisan ?? '—'}</span> },
    {
      key: 'not',
      header: 'Not',
      cell: (r) => <span className="line-clamp-1 max-w-[160px] text-sm text-core-muted">{r.not ? r.not.slice(0, 50) : '—'}</span>,
    },
    { key: 'kaynak', header: 'Kaynak', cell: (r) => <span className="text-sm text-core-muted">{r.kaynak === 'panel' ? 'Panel' : 'Web sitesi'}</span> },
    {
      key: 'aksiyon',
      header: 'Aksiyon',
      className: 'w-[180px]',
      cell: (r) => (
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Detay" onClick={() => setDetayId(r.id)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {canDuzenle && (
            <Button
              variant="secondary"
              size="sm"
              disabled={onaylaMutation.isPending}
              onClick={() => onaylaMutation.mutate(r.id)}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-core-success" /> Onayla
            </Button>
          )}
          {canIptal && (
            <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setReddetHedef(r)}>
              <XCircle className="h-3.5 w-3.5" /> Reddet
            </Button>
          )}
        </div>
      ),
    },
  ];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Randevu Talepleri" geri={{ yol: '/randevu' }} />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">Talepler yüklenirken bir hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => void refetch()}>Tekrar dene</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Randevu Talepleri"
        aciklama={`Onay bekleyen ${data?.meta?.toplam ?? 0} randevu`}
        geri={{ yol: '/randevu' }}
      />

      <div className="overflow-x-auto">
        <DataTable<RandevuListeSatiri>
          columns={columns}
          data={data?.data ?? []}
          loading={isLoading}
          emptyIkon={Clock3}
          emptyTitle="Onay bekleyen randevu talebi yok"
          totalCount={data?.meta?.toplam}
          pageSize={SAYFA_BOYUTU}
          page={sayfa}
          onPageChange={setSayfa}
          getRowKey={(row) => row.id}
        />
      </div>

      <Dialog open={!!reddetHedef} onOpenChange={(o) => { if (!o) { setReddetHedef(null); setReddetSebep(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Randevu talebini reddet</DialogTitle></DialogHeader>
          <p className="text-sm text-core-muted">
            {reddetHedef?.kisiAd} {reddetHedef?.kisiSoyad} · {reddetHedef?.tarih} {reddetHedef?.saat}
          </p>
          <Input placeholder="Reddetme sebebi (opsiyonel)" value={reddetSebep} onChange={(e) => setReddetSebep(e.target.value)} />
          <DialogFooter>
            <Button variant="secondary" onClick={() => setReddetHedef(null)}>Vazgeç</Button>
            <Button variant="destructive" disabled={reddetMutation.isPending} onClick={() => reddetMutation.mutate()}>
              {reddetMutation.isPending && <Spinner className="mr-1" />} Reddet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RandevuFormDialog open={formAcik} onOpenChange={setFormAcik} duzenlenecek={duzenlenecek} />
      <RandevuDetayDrawer
        randevuId={detayId}
        onOpenChange={(o) => !o && setDetayId(null)}
        onDuzenle={(detay) => { setDetayId(null); setDuzenlenecek(detay); setFormAcik(true); }}
      />
    </div>
  );
}
