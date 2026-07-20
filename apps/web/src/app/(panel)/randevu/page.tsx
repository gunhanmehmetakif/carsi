'use client';

/**
 * Randevu — Hub + Takvim (/randevu) · PRD "Frontend Sayfaları §1" + Not #29.
 *
 * BESPOKE — jenerik `ModulNabizSayfasi` KULLANILMAZ (MODULE-STANDARD §1.18
 * muafiyeti, PRD Not #29): üst KPI kartları + alt aylık takvim (2/3) + seçili
 * günün slot paneli (1/3), 3 paralel istek (/randevu/ozet, /randevu/takvim,
 * /randevu/gun).
 *
 * R2: slotlara tıklama artık aksiyon açar — boş slot → oluşturma dialog'u (tarih/
 * saat hazır), dolu slot → detay drawer'ı. "+ Hızlı" PageHeader aksiyonu boş
 * formla açar. Realtime: manifest'in 6 randevu event'inin tamamına abone (PII'siz
 * payload → yalnız cache invalidate, SECURITY Mimari #13).
 */
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, CalendarDays, Clock3, Hourglass, CalendarRange, CalendarCheck, Plus } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { cn } from '@/lib/utils';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtimeMany } from '@/lib/realtime';
import { RandevuFormDialog } from '@/modules/randevu/components/RandevuFormDialog';
import { RandevuDetayDrawer } from '@/modules/randevu/components/RandevuDetayDrawer';
import type { RandevuOzet, RandevuTakvim, RandevuGun, RandevuDetayDto } from '@/modules/randevu/types';

const RANDEVU_EVENTLERI = [
  'randevu.randevu.yeni',
  'randevu.randevu.beklemede',
  'randevu.randevu.onaylandi',
  'randevu.randevu.tamamlandi',
  'randevu.randevu.gelmedi',
  'randevu.randevu.iptal',
];

function bugunYMD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ayEkle(ay: string, delta: number): string {
  const [y, m] = ay.split('-').map(Number);
  const d = new Date(Date.UTC(y!, (m ?? 1) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const AY_ADLARI = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export default function RandevuHubSayfasi() {
  const ability = useAbility();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canGoruntule = ability.can('randevu.takvim.goruntule');
  const canOlustur = ability.can('randevu.randevu.olustur');

  const bugun = bugunYMD();
  const [ay, setAy] = useState(bugun.slice(0, 7));
  const [seciliGun, setSeciliGun] = useState(bugun);

  const [formAcik, setFormAcik] = useState(false);
  const [formPrefill, setFormPrefill] = useState<{ tarih: string; saat: string }>({ tarih: bugun, saat: '' });
  const [duzenlenecek, setDuzenlenecek] = useState<RandevuDetayDto | null>(null);
  const [detayId, setDetayId] = useState<string | null>(null);

  useRealtimeMany(RANDEVU_EVENTLERI, () => {
    void queryClient.invalidateQueries({ queryKey: ['randevu'] });
  });

  function slotaTikla(saat: string, dolu: boolean, randevuId?: string) {
    if (dolu && randevuId) {
      setDetayId(randevuId);
    } else if (!dolu && canOlustur) {
      setFormPrefill({ tarih: seciliGun, saat });
      setDuzenlenecek(null);
      setFormAcik(true);
    }
  }

  const { data: ozet, isLoading: ozetYukleniyor } = useQuery({
    queryKey: queryKeys.randevu.ozet(),
    queryFn: () => randevuApi.ozet() as Promise<RandevuOzet>,
    enabled: canGoruntule,
  });

  const { data: takvim, isLoading: takvimYukleniyor } = useQuery({
    queryKey: queryKeys.randevu.takvim(ay),
    queryFn: () => randevuApi.takvim(ay) as Promise<RandevuTakvim>,
    enabled: canGoruntule,
  });

  const { data: gun, isLoading: gunYukleniyor } = useQuery({
    queryKey: queryKeys.randevu.gun(seciliGun),
    queryFn: () => randevuApi.gun(seciliGun) as Promise<RandevuGun>,
    enabled: canGoruntule,
  });

  const gunHucreleri = useMemo(() => {
    const [yStr, mStr] = ay.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const ilkGun = new Date(Date.UTC(y, m - 1, 1));
    const ayGunSayisi = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const bosBaslangic = ilkGun.getUTCDay(); // 0=Pazar
    const hucreler: { tarih: string | null }[] = [];
    for (let i = 0; i < bosBaslangic; i++) hucreler.push({ tarih: null });
    for (let g = 1; g <= ayGunSayisi; g++) {
      hucreler.push({ tarih: `${yStr}-${mStr}-${String(g).padStart(2, '0')}` });
    }
    return hucreler;
  }, [ay]);

  if (!canGoruntule) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Randevu" />
        <div className="rounded-md border border-core-border bg-core-surface p-6">
          <p className="text-sm text-core-muted">Bu sayfaya erişim yetkiniz yok.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Randevu"
        aciklama="Randevu takvimi ve günlük plan."
        aksiyon={
          canOlustur ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setFormPrefill({ tarih: seciliGun, saat: '' });
                setDuzenlenecek(null);
                setFormAcik(true);
              }}
            >
              <Plus className="h-4 w-4" /> Hızlı Randevu
            </Button>
          ) : undefined
        }
      />

      {/* KPI row */}
      {ozetYukleniyor ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-24 rounded-md" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard etiket="Bugün" deger={ozet?.kpi.bugun ?? 0} ikon={CalendarDays} />
          <StatCard etiket="Kalan" deger={ozet?.kpi.kalan ?? 0} ikon={Clock3} />
          <StatCard
            etiket="Bekleyen"
            deger={ozet?.kpi.bekleyen ?? 0}
            ikon={Hourglass}
            sinyal={(ozet?.kpi.bekleyen ?? 0) > 0 ? 'uyari' : 'notr'}
            onClick={() => (ozet?.kpi.bekleyen ?? 0) > 0 && router.push('/randevu/talepler')}
            className={cn((ozet?.kpi.bekleyen ?? 0) > 0 && 'cursor-pointer hover:bg-core-surface-2 transition-colors')}
          />
          <StatCard etiket="Bu Hafta" deger={ozet?.kpi.hafta ?? 0} ikon={CalendarRange} />
          <StatCard etiket="Bu Ay" deger={ozet?.kpi.ay ?? 0} ikon={CalendarCheck} />
        </div>
      )}

      {/* Takvim (2/3) + Slot paneli (1/3) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-md border border-core-border bg-core-surface p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => setAy((a) => ayEkle(a, -1))} aria-label="Önceki ay">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <p className="font-display text-sm font-semibold text-core-fg">
              {AY_ADLARI[Number(ay.split('-')[1]) - 1]} {ay.split('-')[0]}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setAy((a) => ayEkle(a, 1))} aria-label="Sonraki ay">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {takvimYukleniyor ? (
            <Skeleton className="h-72 rounded-md" />
          ) : (
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'].map((g) => (
                <div key={g} className="py-1 font-medium text-core-muted">{g}</div>
              ))}
              {gunHucreleri.map((h, i) => {
                if (!h.tarih) return <div key={`bos-${i}`} />;
                const gunBilgisi = takvim?.gunler[h.tarih];
                const bugunMu = h.tarih === bugun;
                const seciliMi = h.tarih === seciliGun;
                return (
                  <button
                    key={h.tarih}
                    type="button"
                    onClick={() => setSeciliGun(h.tarih!)}
                    className={cn(
                      'flex aspect-square flex-col items-center justify-center gap-0.5 rounded-sm border text-sm transition-colors',
                      seciliMi
                        ? 'border-core-accent bg-core-accent-soft font-semibold text-core-fg'
                        : 'border-transparent hover:bg-core-surface-2',
                      bugunMu && !seciliMi && 'ring-1 ring-core-accent/50',
                    )}
                  >
                    <span>{Number(h.tarih.slice(-2))}</span>
                    {gunBilgisi && gunBilgisi.randevuSayisi > 0 && (
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          gunBilgisi.dolu ? 'bg-core-danger' : 'bg-core-accent',
                        )}
                        aria-hidden
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex items-center gap-4 text-xs text-core-muted">
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-core-accent" /> Randevu var</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-core-danger" /> Dolu</span>
          </div>
        </div>

        <div className="rounded-md border border-core-border bg-core-surface p-4">
          <p className="mb-3 font-display text-sm font-semibold text-core-fg">{seciliGun}</p>

          {gunYukleniyor ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10 rounded-sm" />)}
            </div>
          ) : gun && gun.aralikar.length === 0 ? (
            <EmptyState baslik="Bu gün kapalı" aciklama="Çalışma saati veya tatil nedeniyle bu günde slot yok." className="py-8" />
          ) : gun && gun.slotlar.length === 0 ? (
            <EmptyState baslik="Bu gün için slot yok" aciklama="Önce ayarlardan çalışma saatlerinizi tanımlayın." className="py-8" />
          ) : (
            <>
              <p className="mb-2 text-xs text-core-muted">
                {gun?.aralikar.map((a) => `${a.baslangic}–${a.bitis}`).join(' · ')}
              </p>
              <div className="max-h-[420px] space-y-1.5 overflow-y-auto">
                {gun?.slotlar.map((s) => (
                  <button
                    key={s.saat}
                    type="button"
                    onClick={() => slotaTikla(s.saat, s.dolu, s.randevu?.id)}
                    disabled={!s.dolu && !canOlustur}
                    className={cn(
                      'flex w-full items-center justify-between rounded-sm border p-2 text-left text-sm transition-colors',
                      s.dolu
                        ? 'border-core-border bg-core-surface-2/60 hover:bg-core-surface-2'
                        : 'border-dashed border-core-border text-core-muted hover:border-core-accent/50 hover:text-core-fg',
                      !s.dolu && !canOlustur && 'cursor-default hover:border-core-border hover:text-core-muted',
                    )}
                  >
                    <span className="font-mono text-xs">{s.saat}</span>
                    {s.randevu ? (
                      <span className="flex items-center gap-2 text-right">
                        <span className="truncate text-core-fg">{s.randevu.kisiAd} {s.randevu.kisiSoyad}</span>
                        <Badge variant={s.randevu.durum === 'beklemede' ? 'beklemede' : 'aktif'} dot>
                          {s.randevu.sebep ?? '—'}
                        </Badge>
                      </span>
                    ) : (
                      <span>Boş</span>
                    )}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <RandevuFormDialog
        open={formAcik}
        onOpenChange={setFormAcik}
        duzenlenecek={duzenlenecek}
        baslangicTarih={formPrefill.tarih}
        baslangicSaat={formPrefill.saat}
      />
      <RandevuDetayDrawer
        randevuId={detayId}
        onOpenChange={(o) => !o && setDetayId(null)}
        onDuzenle={(detay) => {
          setDetayId(null);
          setDuzenlenecek(detay);
          setFormAcik(true);
        }}
      />
    </div>
  );
}
