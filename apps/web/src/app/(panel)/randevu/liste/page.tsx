'use client';

/**
 * Tüm Randevular — /randevu/liste · PRD "Frontend Sayfaları §3".
 * Tablo + filtre (durum/kaynak/arama) + sayfalama; satıra tıkla → detay drawer'ı.
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus, Eye, Tags, ChevronDown } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { DataTable } from '@/components/core/DataTable';
import type { ColumnDef } from '@/components/core/DataTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRandevuRealtime } from '@/modules/randevu/lib/realtime-randevu';
import { RandevuFormDialog } from '@/modules/randevu/components/RandevuFormDialog';
import { RandevuDetayDrawer } from '@/modules/randevu/components/RandevuDetayDrawer';
import type { RandevuListeMeta, RandevuListeSatiri, RandevuDetayDto } from '@/modules/randevu/types';

const SAYFA_BOYUTU = 20;

const DURUM_BADGE: Record<string, { variant: 'aktif' | 'beklemede' | 'donduruldu' | 'pasif'; label: string }> = {
  beklemede: { variant: 'beklemede', label: 'Bekliyor' },
  aktif: { variant: 'aktif', label: 'Aktif' },
  tamamlandi: { variant: 'aktif', label: 'Tamamlandı' },
  gelmedi: { variant: 'donduruldu', label: 'Gelmedi' },
  iptal: { variant: 'pasif', label: 'İptal' },
};

export default function RandevuListePage() {
  const ability = useAbility();
  const canOlustur = ability.can('randevu.randevu.olustur');

  const [sayfa, setSayfa] = useState(1);
  const [durum, setDurum] = useState('');
  const [kaynak, setKaynak] = useState('');
  const [arama, setArama] = useState('');
  const [etiketIds, setEtiketIds] = useState<string[]>([]);
  const [formAcik, setFormAcik] = useState(false);
  const [duzenlenecek, setDuzenlenecek] = useState<RandevuDetayDto | null>(null);
  const [detayId, setDetayId] = useState<string | null>(null);

  // Etiket filtresi seçenekleri (çoklu seçim).
  const { data: etiketler } = useQuery({
    queryKey: queryKeys.randevu.etiketler(),
    queryFn: async () => (await randevuApi.etiketler.liste()) as { id: string; ad: string; renk?: string }[],
  });

  const params = useMemo(
    () => ({
      sayfa,
      adet: SAYFA_BOYUTU,
      durum: durum || undefined,
      kaynak: kaynak || undefined,
      q: arama || undefined,
      etiketIds: etiketIds.length ? etiketIds : undefined,
    }),
    [sayfa, durum, kaynak, arama, etiketIds],
  );

  const etiketToggle = (id: string) => {
    setEtiketIds((mevcut) => (mevcut.includes(id) ? mevcut.filter((x) => x !== id) : [...mevcut, id]));
    setSayfa(1);
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.randevu.liste(params),
    queryFn: async () => {
      const res = await randevuApi.liste(params);
      return res as { data: RandevuListeSatiri[]; meta?: RandevuListeMeta };
    },
  });

  useRandevuRealtime('liste');

  const columns: ColumnDef<RandevuListeSatiri>[] = [
    {
      key: 'tarih',
      header: 'Tarih / Saat',
      cell: (r) => (
        <span className="font-mono text-sm text-core-fg">{r.tarih} · {r.saat}</span>
      ),
    },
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
      key: 'etiketler',
      header: 'Etiket',
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.etiketler.map((e) => <Badge key={e.id} variant="beklemede">{e.ad}</Badge>)}
        </div>
      ),
    },
    {
      key: 'kaynak',
      header: 'Kaynak',
      cell: (r) => <span className="text-sm text-core-muted">{r.kaynak === 'panel' ? 'Panel' : 'Web sitesi'}</span>,
    },
    {
      key: 'durum',
      header: 'Durum',
      cell: (r) => (
        <Badge variant={DURUM_BADGE[r.durum]?.variant ?? 'pasif'} dot>
          {DURUM_BADGE[r.durum]?.label ?? r.durum}
        </Badge>
      ),
    },
    {
      key: 'islemler',
      header: '',
      className: 'w-10',
      cell: (r) => (
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Detay" onClick={() => setDetayId(r.id)}>
          <Eye className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  const olusturAksiyon = canOlustur ? (
    <Button
      variant="primary"
      size="md"
      onClick={() => { setDuzenlenecek(null); setFormAcik(true); }}
    >
      <Plus className="h-4 w-4" /> Randevu Oluştur
    </Button>
  ) : undefined;

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Tüm Randevular" geri={{ yol: '/randevu' }} aksiyon={olusturAksiyon} />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">Randevular yüklenirken bir hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => void refetch()}>Tekrar dene</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader baslik="Tüm Randevular" geri={{ yol: '/randevu' }} aksiyon={olusturAksiyon} />

      <div className="flex flex-wrap gap-3">
        <Input
          placeholder="Kişi adı ara…"
          value={arama}
          onChange={(e) => { setArama(e.target.value); setSayfa(1); }}
          className="min-w-[200px] flex-1"
        />
        <Select value={durum || '__hepsi__'} onValueChange={(v) => { setDurum(v === '__hepsi__' ? '' : v); setSayfa(1); }}>
          <SelectTrigger className="w-[160px]"><SelectValue placeholder="Durum" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__hepsi__">Tüm durumlar</SelectItem>
            <SelectItem value="beklemede">Bekleyen</SelectItem>
            <SelectItem value="aktif">Aktif</SelectItem>
            <SelectItem value="tamamlandi">Tamamlandı</SelectItem>
            <SelectItem value="gelmedi">Gelmedi</SelectItem>
            <SelectItem value="iptal">İptal</SelectItem>
          </SelectContent>
        </Select>
        <Select value={kaynak || '__hepsi__'} onValueChange={(v) => { setKaynak(v === '__hepsi__' ? '' : v); setSayfa(1); }}>
          <SelectTrigger className="w-[150px]"><SelectValue placeholder="Kaynak" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__hepsi__">Tüm kaynaklar</SelectItem>
            <SelectItem value="panel">Panel</SelectItem>
            <SelectItem value="api">Web sitesi</SelectItem>
          </SelectContent>
        </Select>

        {/* Etiket filtresi — çoklu seçim (OR) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="md" className="min-w-[150px] justify-between gap-2">
              <span className="flex items-center gap-2">
                <Tags className="h-4 w-4" />
                {etiketIds.length ? `Etiket (${etiketIds.length})` : 'Etiket'}
              </span>
              <ChevronDown className="h-4 w-4 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 w-56 overflow-y-auto">
            <DropdownMenuLabel>Etikete göre filtrele</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {(etiketler ?? []).length === 0 ? (
              <div className="px-2 py-1.5 text-sm text-core-muted">Etiket yok</div>
            ) : (
              (etiketler ?? []).map((e) => (
                <DropdownMenuCheckboxItem
                  key={e.id}
                  checked={etiketIds.includes(e.id)}
                  onCheckedChange={() => etiketToggle(e.id)}
                  onSelect={(ev) => ev.preventDefault()}
                >
                  {e.ad}
                </DropdownMenuCheckboxItem>
              ))
            )}
            {etiketIds.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setEtiketIds([]); setSayfa(1); }}>
                  Seçimi temizle
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="overflow-x-auto">
        <DataTable<RandevuListeSatiri>
          columns={columns}
          data={data?.data ?? []}
          loading={isLoading}
          emptyIkon={CalendarDays}
          emptyTitle="Sonuç bulunamadı"
          emptyDescription={durum || kaynak || arama || etiketIds.length ? 'Filtreleri değiştirmeyi deneyin.' : 'Henüz randevu yok.'}
          emptyAksiyon={olusturAksiyon}
          totalCount={data?.meta?.toplam}
          pageSize={SAYFA_BOYUTU}
          page={sayfa}
          onPageChange={setSayfa}
          getRowKey={(row) => row.id}
        />
      </div>

      <RandevuFormDialog open={formAcik} onOpenChange={setFormAcik} duzenlenecek={duzenlenecek} />
      <RandevuDetayDrawer
        randevuId={detayId}
        onOpenChange={(o) => !o && setDetayId(null)}
        onDuzenle={(detay) => { setDetayId(null); setDuzenlenecek(detay); setFormAcik(true); }}
      />
    </div>
  );
}
