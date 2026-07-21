'use client';

/**
 * Rapor — /randevu/rapor · PRD "Frontend Sayfaları §4" (v1.8/v1.9).
 * Ayrı yetki: `randevu.rapor.goruntule` (takvim yetkisinden bağımsız).
 *
 * KPI row (Toplam/Tamamlanan/Gelmeyen/İptal/No-Show %) + 2×2 grafik grid'i:
 * günlük dağılım (bar), sebep dağılımı (donut), kaynak dağılımı (yatay bar),
 * çalışan performansı (yatay bar — yalnız cokluCalisanAcik veri döndürünce).
 * Grafikler recharts ile; renkler DESIGN token'ı `var(--core-accent-bright)` +
 * çekirdek semantic CSS değişkenleri (hardcode hex yok → light/dark otomatik).
 *
 * Veri: GET /randevu/rapor/ozet (KPI) + GET /randevu/rapor/detay (grafik verisi).
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, AlertCircle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LabelList,
} from 'recharts';

import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';

// ── Tipler (backend randevu.service.ts raporOzet/raporDetay dönüşleri) ──────────
interface RaporOzet {
  aralik: { baslangic: string; bitis: string };
  kpi: { toplam: number; tamamlanan: number; gelmedi: number; iptal: number; noShowOrani: number };
}
interface RaporDetay {
  aralik: { baslangic: string; bitis: string };
  gruplama: 'gunluk' | 'aylik';
  zamanSerisi: { etiket: string; sayi: number }[];
  sebepDagilimi: { etiket: string; sayi: number }[];
  kaynakDagilimi: { etiket: string; sayi: number }[];
  calisanPerformansi: { etiket: string; sayi: number }[];
}

// ── Tarih aralığı ön ayarları ──────────────────────────────────────────────────
type Preset = 'son7' | 'son30' | 'son90' | 'son365';
const PRESET_LABEL: Record<Preset, string> = {
  son7: 'Son 7 gün',
  son30: 'Son 30 gün',
  son90: 'Son 90 gün',
  son365: 'Son 1 yıl',
};
const PRESET_GUN: Record<Preset, number> = { son7: 7, son30: 30, son90: 90, son365: 365 };

/** Yerel tarih bileşenlerinden YYYY-MM-DD. */
function tarihStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const g = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${g}`;
}

// ── Grafik ortak parçaları (token tabanlı — theme-reactive) ─────────────────────
const AKSAN = 'var(--core-accent-bright)';
const IZGARA = 'var(--core-border)';
const EKSEN = 'var(--core-muted)';
const tooltipStil = {
  background: 'var(--core-surface)',
  border: '1px solid var(--core-border)',
  borderRadius: 6,
  color: 'var(--core-fg)',
  fontSize: 12,
} as const;
/** Donut dilimleri için mor tabanlı opaklık rampası (DESIGN: veri-viz moru). */
const DILIM_OPAKLIK = [1, 0.78, 0.6, 0.46, 0.36, 0.28, 0.22];

function GrafikKarti({ baslik, bos, children }: { baslik: string; bos: boolean; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-core-border bg-core-surface p-6">
      <h3 className="mb-4 font-display text-base font-semibold text-core-fg">{baslik}</h3>
      {bos ? (
        <p className="py-10 text-center text-sm text-core-muted">Bu dönemde veri yok.</p>
      ) : (
        <div className="h-[260px] w-full">{children}</div>
      )}
    </div>
  );
}

export default function RandevuRaporPage() {
  const ability = useAbility();
  const canGoruntule = ability.can('randevu.rapor.goruntule');
  const [preset, setPreset] = useState<Preset>('son30');

  const aralik = useMemo(() => {
    const bitis = new Date();
    const baslangic = new Date();
    baslangic.setDate(baslangic.getDate() - (PRESET_GUN[preset] - 1));
    const gruplama: 'gunluk' | 'aylik' = PRESET_GUN[preset] > 90 ? 'aylik' : 'gunluk';
    return { baslangic: tarihStr(baslangic), bitis: tarihStr(bitis), gruplama };
  }, [preset]);

  const ozetParams = { baslangic: aralik.baslangic, bitis: aralik.bitis };
  const detayParams = { baslangic: aralik.baslangic, bitis: aralik.bitis, gruplama: aralik.gruplama };

  const ozetQ = useQuery({
    queryKey: queryKeys.randevu.raporOzet(ozetParams),
    queryFn: async () => (await randevuApi.rapor.ozet(ozetParams)) as RaporOzet,
    enabled: canGoruntule,
  });
  const detayQ = useQuery({
    queryKey: queryKeys.randevu.raporDetay(detayParams),
    queryFn: async () => (await randevuApi.rapor.detay(detayParams)) as RaporDetay,
    enabled: canGoruntule,
  });

  const aralikSecici = (
    <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
      <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
      <SelectContent>
        {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
          <SelectItem key={p} value={p}>{PRESET_LABEL[p]}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  if (!canGoruntule) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Rapor" geri={{ yol: '/randevu' }} />
        <EmptyState ikon={BarChart3} baslik="Yetki yok" aciklama="Bu raporu görüntüleme yetkiniz bulunmuyor." className="py-16" />
      </div>
    );
  }

  const isError = ozetQ.isError || detayQ.isError;
  const isLoading = ozetQ.isLoading || detayQ.isLoading;
  const ozet = ozetQ.data;
  const detay = detayQ.data;

  return (
    <div className="space-y-6">
      <PageHeader baslik="Rapor" geri={{ yol: '/randevu' }} aksiyon={aralikSecici} />

      {isError ? (
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden /> Rapor yüklenirken bir hata oluştu.
          </p>
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => { void ozetQ.refetch(); void detayQ.refetch(); }}>
            Tekrar dene
          </Button>
        </div>
      ) : (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {isLoading || !ozet ? (
              Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="rounded-md border border-core-border bg-core-surface p-4">
                  <Skeleton className="mb-3 h-3 w-20" />
                  <Skeleton className="h-7 w-14" />
                </div>
              ))
            ) : (
              <>
                <StatCard etiket="Toplam" deger={ozet.kpi.toplam} />
                <StatCard etiket="Tamamlanan" deger={ozet.kpi.tamamlanan} sinyal="iyi" />
                <StatCard etiket="Gelmeyen" deger={ozet.kpi.gelmedi} sinyal="uyari" />
                <StatCard etiket="İptal" deger={ozet.kpi.iptal} />
                <StatCard etiket="No-Show Oranı" deger={`%${ozet.kpi.noShowOrani}`} sinyal={ozet.kpi.noShowOrani > 20 ? 'uyari' : 'notr'} />
              </>
            )}
          </div>

          {/* Veri yoksa tek boş durum */}
          {!isLoading && ozet && ozet.kpi.toplam === 0 ? (
            <EmptyState
              ikon={BarChart3}
              baslik="Seçili tarihte veri yok"
              aciklama="Bu dönemde kayıtlı randevu bulunmuyor. Tarih aralığını değiştirmeyi deneyin."
              className="py-16"
            />
          ) : isLoading || !detay ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="rounded-md border border-core-border bg-core-surface p-6">
                  <Skeleton className="mb-4 h-4 w-40" />
                  <Skeleton className="h-[220px] w-full" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Günlük/aylık dağılım — dikey bar */}
              <GrafikKarti baslik={aralik.gruplama === 'aylik' ? 'Aylık Randevu Dağılımı' : 'Günlük Randevu Dağılımı'} bos={detay.zamanSerisi.length === 0}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={detay.zamanSerisi} margin={{ top: 8, right: 8, bottom: 8, left: -16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={IZGARA} vertical={false} />
                    <XAxis dataKey="etiket" tick={{ fill: EKSEN, fontSize: 11 }} tickLine={false} axisLine={{ stroke: IZGARA }} minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fill: EKSEN, fontSize: 11 }} tickLine={false} axisLine={false} width={36} />
                    <Tooltip contentStyle={tooltipStil} cursor={{ fill: 'var(--core-surface-2)' }} labelStyle={{ color: 'var(--core-fg)' }} />
                    <Bar dataKey="sayi" name="Randevu" fill={AKSAN} radius={[3, 3, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </GrafikKarti>

              {/* Sebep dağılımı — donut */}
              <GrafikKarti baslik="En Çok Randevu Sebebi" bos={detay.sebepDagilimi.length === 0}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={detay.sebepDagilimi} dataKey="sayi" nameKey="etiket" cx="50%" cy="50%" innerRadius={56} outerRadius={92} paddingAngle={2}>
                      {detay.sebepDagilimi.map((_, i) => (
                        <Cell key={i} fill={AKSAN} fillOpacity={DILIM_OPAKLIK[i] ?? 0.18} stroke="var(--core-surface)" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStil} />
                  </PieChart>
                </ResponsiveContainer>
              </GrafikKarti>

              {/* Kaynak dağılımı — yatay bar */}
              <GrafikKarti baslik="Kaynak Dağılımı" bos={detay.kaynakDagilimi.length === 0}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={detay.kaynakDagilimi.map((k) => ({ ...k, etiket: k.etiket === 'api' ? 'Web sitesi' : 'Panel' }))}
                    margin={{ top: 8, right: 24, bottom: 8, left: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={IZGARA} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: EKSEN, fontSize: 11 }} tickLine={false} axisLine={{ stroke: IZGARA }} />
                    <YAxis type="category" dataKey="etiket" tick={{ fill: EKSEN, fontSize: 11 }} tickLine={false} axisLine={false} width={80} />
                    <Tooltip contentStyle={tooltipStil} cursor={{ fill: 'var(--core-surface-2)' }} />
                    <Bar dataKey="sayi" name="Randevu" fill={AKSAN} radius={[0, 3, 3, 0]} maxBarSize={28}>
                      <LabelList dataKey="sayi" position="right" fill={EKSEN} fontSize={11} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </GrafikKarti>

              {/* Çalışan performansı — yalnız veri varsa (cokluCalisanAcik) */}
              {detay.calisanPerformansi.length > 0 && (
                <GrafikKarti baslik="Çalışan Performansı" bos={false}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={detay.calisanPerformansi} margin={{ top: 8, right: 24, bottom: 8, left: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={IZGARA} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fill: EKSEN, fontSize: 11 }} tickLine={false} axisLine={{ stroke: IZGARA }} />
                      <YAxis type="category" dataKey="etiket" tick={{ fill: EKSEN, fontSize: 11 }} tickLine={false} axisLine={false} width={110} />
                      <Tooltip contentStyle={tooltipStil} cursor={{ fill: 'var(--core-surface-2)' }} />
                      <Bar dataKey="sayi" name="Randevu" fill={AKSAN} radius={[0, 3, 3, 0]} maxBarSize={28}>
                        <LabelList dataKey="sayi" position="right" fill={EKSEN} fontSize={11} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </GrafikKarti>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
