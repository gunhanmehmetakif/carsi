'use client';

/**
 * /admin/firmalar/[firmaId]/moduller/[modulId] — Firma-modül detay merkezi
 * (MODULE-STANDARD §1.15 "Modül Ayar Şeması" + §1.16 "Modül İşlem Günlüğü &
 * Raporları", FRONTEND.md §6.B.5.1).
 *
 * Üç sabit sekme + opsiyonel 4.:
 *   - Ayarlar        : firma-bazlı ayar/limit formu (manifest ayarSemasi'ndan otomatik).
 *   - Kullanım & Rapor: domain KPI (opsiyonel, ModulRaporProvider) + günlük/aylık/
 *                       yıllık zaman-bazlı grafik+tablo (audit_log'tan JENERİK).
 *   - İşlem Günlüğü  : sayfalı audit akışı (audit_log'tan JENERİK) + detay dialog.
 *   - API'ler (ops.) : modül `firmaModulApiler` ilan ediyorsa görünür (MODULE-STANDARD
 *                       §1.19 "Modül Dış API'leri") — API-key üret/yenile/iptal +
 *                       origin allowlist; `ModulApiProvider` üzerinden jenerik.
 *
 * Liste sayfasındaki (moduller/page.tsx) aç/kapa toggle + iç-özellik + "Modülü
 * kaldır" akışına DOKUNMAZ — bu sayfa onlardan bağımsızdır.
 */

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  AlertCircle,
  SlidersHorizontal,
  Save,
  BarChart3,
  ScrollText,
  ChevronDown,
  KeyRound,
  Copy,
  RefreshCw,
  Ban,
  Plus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { MiniBarChart } from '@/components/core/MiniBarChart';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

import { firmalarApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import type {
  ModulAyarAlaniDto,
  ModulRaporKpiDto,
  ModulGunlukKaydiDto,
  ModulApiTanimiDto,
  ModulApiDurumDto,
} from '@kodbox/shared-types';

type ModulApiKarti = ModulApiTanimiDto & ModulApiDurumDto;

const SAYFA_BOYUTU = 20;

// ── Yardımcılar ──────────────────────────────────────────────────────────────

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

/** Form state değerini alanın tipine göre normalize eder (input her zaman string/checked verir). */
function degeriCoz(alan: ModulAyarAlaniDto, ham: unknown): number | boolean | string | null {
  if (alan.tip === 'switch') return Boolean(ham);
  if (alan.tip === 'sayi') {
    if (ham === '' || ham === null || ham === undefined) return null;
    const n = Number(ham);
    return Number.isFinite(n) ? n : null;
  }
  return ham == null ? '' : String(ham);
}

function trendYonForSinyal(sinyal?: ModulRaporKpiDto['sinyal']) {
  if (sinyal === 'iyi') return 'yukari' as const;
  if (sinyal === 'uyari') return 'asagi' as const;
  return undefined;
}

function trendAciklamaForSinyal(sinyal?: ModulRaporKpiDto['sinyal']) {
  if (sinyal === 'iyi') return 'Normal';
  if (sinyal === 'uyari') return 'Dikkat gerekiyor';
  return undefined;
}

function JsonAlan({ etiket, deger }: { etiket: string; deger: unknown }) {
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

// ── Sekme: Ayarlar ───────────────────────────────────────────────────────────

function AyarlarSekmesi({ firmaId, modulId }: { firmaId: string; modulId: string }) {
  const qc = useQueryClient();
  const [degerler, setDegerler] = React.useState<Record<string, unknown>>({});

  const {
    data: ayarlar,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.firmaModulAyar(firmaId, modulId),
    queryFn: () => firmalarApi.getModulAyarlari(firmaId, modulId),
    enabled: !!firmaId && !!modulId,
  });

  React.useEffect(() => {
    if (ayarlar) setDegerler(ayarlar.degerler);
  }, [ayarlar]);

  const kaydetMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      firmalarApi.updateModulAyarlari(firmaId, modulId, { ayarlar: body }),
    onSuccess: () => {
      toast.success('Ayarlar kaydedildi');
      qc.invalidateQueries({ queryKey: queryKeys.firmaModulAyar(firmaId, modulId) });
    },
    onError: (err: Error) => {
      toast.error('Ayarlar kaydedilemedi', { description: err.message, duration: Infinity });
    },
  });

  if (isError) {
    return (
      <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
        <p className="flex items-center gap-2 text-sm text-core-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          Ayarlar yüklenemedi.
        </p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => void refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  if (isLoading || !ayarlar) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface p-6 space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-full max-w-xs" />
        </div>
      </div>
    );
  }

  const semaAlanlari = ayarlar.semaAlanlari;

  function alanDegistir(key: string, ham: unknown) {
    setDegerler((onceki) => ({ ...onceki, [key]: ham }));
  }

  function kaydet() {
    const gonderilecek: Record<string, unknown> = {};
    for (const alan of semaAlanlari) {
      gonderilecek[alan.key] = degeriCoz(alan, degerler[alan.key]);
    }
    kaydetMutation.mutate(gonderilecek);
  }

  if (semaAlanlari.length === 0) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface">
        <EmptyState
          ikon={SlidersHorizontal}
          baslik="Bu modülün ayarı yok"
          aciklama="Bu modül henüz firma-bazlı bir ayar/limit tanımlamıyor."
          className="py-14"
        />
      </div>
    );
  }

  return (
    <div className="rounded-md border border-core-border bg-core-surface p-6">
      <div className="space-y-5">
        {semaAlanlari.map((alan) => {
          const guncelDeger = degerler[alan.key];
          return (
            <div key={alan.key} className="space-y-1.5">
              <Label htmlFor={`ayar-${alan.key}`}>{alan.ad}</Label>

              {alan.tip === 'switch' ? (
                <div className="flex items-center gap-3">
                  <Switch
                    id={`ayar-${alan.key}`}
                    checked={Boolean(guncelDeger)}
                    onCheckedChange={(val) => alanDegistir(alan.key, val)}
                    disabled={kaydetMutation.isPending}
                  />
                  <span className="text-sm text-core-muted">
                    {Boolean(guncelDeger) ? 'Açık' : 'Kapalı'}
                  </span>
                </div>
              ) : (
                <Input
                  id={`ayar-${alan.key}`}
                  type={alan.tip === 'sayi' ? 'number' : 'text'}
                  min={alan.min}
                  max={alan.max}
                  className="max-w-xs"
                  placeholder={alan.tip === 'sayi' ? 'Sınırsız' : undefined}
                  value={
                    guncelDeger === null || guncelDeger === undefined
                      ? ''
                      : String(guncelDeger)
                  }
                  onChange={(e) => alanDegistir(alan.key, e.target.value)}
                  disabled={kaydetMutation.isPending}
                />
              )}

              {alan.aciklama && <p className="text-xs text-core-muted">{alan.aciklama}</p>}
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex justify-end border-t border-core-border pt-4">
        <Button onClick={kaydet} disabled={kaydetMutation.isPending}>
          {kaydetMutation.isPending ? (
            'Kaydediliyor…'
          ) : (
            <>
              <Save className="mr-1.5 h-4 w-4" />
              Kaydet
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

// ── Sekme: Kullanım & Rapor ──────────────────────────────────────────────────

function RaporSekmesi({ firmaId, modulId }: { firmaId: string; modulId: string }) {
  const [aralik, setAralik] = React.useState<'gunluk' | 'aylik' | 'yillik'>('aylik');

  const { data: kpiData, isLoading: kpiYukleniyor } = useQuery({
    queryKey: queryKeys.firmaModulKpi(firmaId, modulId),
    queryFn: () => firmalarApi.modulKpi(firmaId, modulId),
    enabled: !!firmaId && !!modulId,
  });

  const {
    data: raporData,
    isLoading: raporYukleniyor,
    isError: raporHata,
    refetch: raporTekrarDene,
  } = useQuery({
    queryKey: queryKeys.firmaModulRapor(firmaId, modulId, aralik),
    queryFn: () => firmalarApi.modulRapor(firmaId, modulId, aralik),
    enabled: !!firmaId && !!modulId,
  });

  const kpiler = kpiData?.kpiler ?? [];

  return (
    <div className="space-y-6">
      {/* Domain KPI — opsiyonel (ModulRaporProvider) */}
      {kpiYukleniyor ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="rounded-md border border-core-border bg-core-surface p-4">
              <Skeleton className="mb-3 h-3 w-24" />
              <Skeleton className="h-7 w-16" />
            </div>
          ))}
        </div>
      ) : (
        kpiler.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {kpiler.map((k) => (
              <StatCard
                key={k.etiket}
                etiket={k.etiket}
                deger={k.deger}
                trendYon={trendYonForSinyal(k.sinyal)}
                trendAciklama={trendAciklamaForSinyal(k.sinyal)}
              />
            ))}
          </div>
        )
      )}

      {/* Zaman-bazlı rapor — jenerik (audit_log) */}
      <div className="rounded-md border border-core-border bg-core-surface p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-core-fg">
            İşlem Sayısı
          </h3>
          <Select value={aralik} onValueChange={(v) => setAralik(v as typeof aralik)}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="gunluk">Günlük</SelectItem>
              <SelectItem value="aylik">Aylık</SelectItem>
              <SelectItem value="yillik">Yıllık</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {raporHata ? (
          <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
            <p className="flex items-center gap-2 text-sm text-core-danger">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
              Rapor yüklenemedi.
            </p>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => void raporTekrarDene()}>
              Tekrar dene
            </Button>
          </div>
        ) : raporYukleniyor || !raporData ? (
          <Skeleton className="h-32 w-full" />
        ) : raporData.toplam === 0 ? (
          <EmptyState
            ikon={BarChart3}
            baslik="Bu aralıkta işlem yok"
            aciklama="Seçili dönemde bu modülde kayıtlı bir işlem bulunmuyor."
            className="py-10"
          />
        ) : (
          <>
            <MiniBarChart data={raporData.kovalar} />

            <div className="mt-6 border-t border-core-border pt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                  İşlem Türü Kırılımı
                </p>
                <p className="text-xs text-core-muted">
                  Toplam: <span className="font-mono tabular-nums">{raporData.toplam}</span>
                </p>
              </div>
              <ul className="flex flex-col gap-1.5">
                {raporData.kirilim.map((k) => (
                  <li
                    key={k.action}
                    className="flex items-center justify-between rounded-sm bg-core-surface-2 px-3 py-1.5"
                  >
                    <code className="font-mono text-xs text-core-fg">{k.action}</code>
                    <span className="font-mono text-xs tabular-nums text-core-muted">
                      {k.adet}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Sekme: İşlem Günlüğü ─────────────────────────────────────────────────────

function GunlukSekmesi({ firmaId, modulId }: { firmaId: string; modulId: string }) {
  const [sayfa, setSayfa] = React.useState(1);
  const [seciliSatir, setSeciliSatir] = React.useState<ModulGunlukKaydiDto | null>(null);

  const {
    data: gunluk,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.firmaModulGunluk(firmaId, modulId, { page: sayfa, limit: SAYFA_BOYUTU }),
    queryFn: () =>
      firmalarApi.modulGunluk(firmaId, modulId, { page: sayfa, limit: SAYFA_BOYUTU }),
    enabled: !!firmaId && !!modulId,
  });

  if (isError) {
    return (
      <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
        <p className="flex items-center gap-2 text-sm text-core-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          İşlem günlüğü yüklenemedi.
        </p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => void refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  const satirlar = gunluk?.data ?? [];

  const kolonlar: ColumnDef<ModulGunlukKaydiDto>[] = [
    {
      key: 'createdAt',
      header: 'Zaman',
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-core-muted whitespace-nowrap">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'aktorAdi',
      header: 'Aktör',
      cell: (row) => <span className="text-sm">{row.aktorAdi ?? '—'}</span>,
    },
    {
      key: 'action',
      header: 'İşlem',
      cell: (row) => (
        <code className="rounded-sm bg-core-surface-2 px-1.5 py-0.5 font-mono text-xs text-core-fg">
          {row.action}
        </code>
      ),
    },
    {
      key: 'resourceType',
      header: 'Kaynak',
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
      key: '_detay',
      header: '',
      cell: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setSeciliSatir(row)}>
          <ChevronDown className="h-4 w-4" />
          <span className="sr-only">Detay</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-md border border-core-border">
        <DataTable<ModulGunlukKaydiDto>
          columns={kolonlar}
          data={satirlar}
          loading={isLoading}
          loadingRows={SAYFA_BOYUTU}
          emptyTitle="İşlem bulunamadı"
          emptyDescription="Bu modülde bu firma için henüz kayıtlı bir işlem yok."
          emptyIkon={ScrollText}
          totalCount={gunluk?.meta.total}
          pageSize={SAYFA_BOYUTU}
          page={sayfa}
          onPageChange={setSayfa}
          getRowKey={(row) => row.id}
        />
      </div>

      <Dialog open={seciliSatir !== null} onOpenChange={(o) => !o && setSeciliSatir(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>İşlem Detayı</DialogTitle>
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
                    İşlem
                  </p>
                  <code className="rounded-sm bg-core-surface-2 px-2 py-1 font-mono text-sm text-core-fg">
                    {seciliSatir.action}
                  </code>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    Aktör
                  </p>
                  <p className="text-sm">{seciliSatir.aktorAdi ?? '—'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <JsonAlan etiket="Eski Değer" deger={seciliSatir.oldValue} />
                <JsonAlan etiket="Yeni Değer" deger={seciliSatir.newValue} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Sekme: API'ler (MODULE-STANDARD §1.19 "Modül Dış API'leri") ─────────────

function durumBadgeVaryanti(durum: ModulApiDurumDto['durum']) {
  if (durum === 'aktif') return 'aktif' as const;
  if (durum === 'iptal') return 'donduruldu' as const;
  return 'pasif' as const;
}

function durumEtiketi(durum: ModulApiDurumDto['durum']) {
  if (durum === 'aktif') return 'Aktif';
  if (durum === 'iptal') return 'İptal edildi';
  return 'Üretilmedi';
}

/** Ham anahtarı bir kez gösteren dialog — kopyala, kapatınca bir daha görünmez. */
function HamAnahtarDialog({
  apiKey,
  onClose,
}: {
  apiKey: string | null;
  onClose: () => void;
}) {
  const [kopyalandi, setKopyalandi] = React.useState(false);

  function kopyala() {
    navigator.clipboard.writeText(apiKey ?? '').then(() => {
      setKopyalandi(true);
      setTimeout(() => setKopyalandi(false), 2500);
    });
  }

  return (
    <Dialog open={apiKey !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>API anahtarı üretildi</DialogTitle>
          <DialogDescription>
            Bu anahtar yalnız bir kez gösterilir — kopyalayıp entegratöre siz iletin.
            Kapattıktan sonra tekrar gösterilmez (yalnız hash saklanır).
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-core-border bg-core-surface-2 px-3 py-2">
          <code className="flex-1 overflow-x-auto font-mono text-xs text-core-fg">{apiKey}</code>
        </div>

        <DialogFooter>
          <Button variant="secondary" size="md" onClick={kopyala}>
            <Copy className="mr-2 h-4 w-4" />
            {kopyalandi ? 'Kopyalandı!' : 'Kopyala'}
          </Button>
          <Button size="md" onClick={onClose}>
            Kapat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Origin allowlist küçük editörü (ekle/sil) — yalnız `originDestekli:true` API'lerde. */
function OriginEditor({
  originler,
  onSave,
  saving,
}: {
  originler: string[];
  onSave: (yeni: string[]) => void;
  saving: boolean;
}) {
  const [liste, setListe] = React.useState(originler);
  const [yeniOrigin, setYeniOrigin] = React.useState('');

  React.useEffect(() => setListe(originler), [originler]);

  const degisti = JSON.stringify(liste) !== JSON.stringify(originler);

  function ekle() {
    const deger = yeniOrigin.trim();
    if (!deger || liste.includes(deger)) return;
    setListe((onceki) => [...onceki, deger]);
    setYeniOrigin('');
  }

  function sil(origin: string) {
    setListe((onceki) => onceki.filter((o) => o !== origin));
  }

  return (
    <div className="space-y-2 border-t border-core-border pt-4">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
        İzinli Origin&apos;ler
      </p>
      {liste.length === 0 ? (
        <p className="text-sm text-core-muted">Henüz origin eklenmedi.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {liste.map((origin) => (
            <li
              key={origin}
              className="flex items-center justify-between rounded-sm bg-core-surface-2 px-3 py-1.5"
            >
              <code className="font-mono text-xs text-core-fg">{origin}</code>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => sil(origin)}
                disabled={saving}
              >
                <X className="h-3.5 w-3.5" />
                <span className="sr-only">Kaldır</span>
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2">
        <Input
          value={yeniOrigin}
          onChange={(e) => setYeniOrigin(e.target.value)}
          placeholder="https://firma-sitesi.com"
          className="max-w-xs"
          disabled={saving}
        />
        <Button variant="secondary" size="sm" onClick={ekle} disabled={saving || !yeniOrigin.trim()}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          Ekle
        </Button>
      </div>

      {degisti && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => onSave(liste)} disabled={saving}>
            {saving ? 'Kaydediliyor…' : 'Origin listesini kaydet'}
          </Button>
        </div>
      )}
    </div>
  );
}

function ApiKarti({
  firmaId,
  modulId,
  api,
  onHamAnahtar,
}: {
  firmaId: string;
  modulId: string;
  api: ModulApiKarti;
  onHamAnahtar: (apiKey: string) => void;
}) {
  const qc = useQueryClient();
  const [iptalOnayAcik, setIptalOnayAcik] = React.useState(false);

  function invalidate() {
    qc.invalidateQueries({ queryKey: queryKeys.firmaModulApi(firmaId, modulId) });
  }

  const uretMutation = useMutation({
    mutationFn: () => firmalarApi.modulApi.uret(firmaId, modulId, api.id),
    onSuccess: (sonuc) => {
      onHamAnahtar(sonuc.apiKey);
      invalidate();
    },
    onError: (err: Error) => {
      toast.error('API anahtarı üretilemedi', { description: err.message, duration: Infinity });
    },
  });

  const yenileMutation = useMutation({
    mutationFn: () => firmalarApi.modulApi.yenile(firmaId, modulId, api.id),
    onSuccess: (sonuc) => {
      onHamAnahtar(sonuc.apiKey);
      invalidate();
    },
    onError: (err: Error) => {
      toast.error('API anahtarı yenilenemedi', { description: err.message, duration: Infinity });
    },
  });

  const iptalMutation = useMutation({
    mutationFn: () => firmalarApi.modulApi.iptal(firmaId, modulId, api.id),
    onSuccess: () => {
      toast.success('API anahtarı iptal edildi');
      invalidate();
    },
    onError: (err: Error) => {
      toast.error('İptal edilemedi', { description: err.message, duration: Infinity });
    },
  });

  const originlerMutation = useMutation({
    mutationFn: (izinliOriginler: string[]) =>
      firmalarApi.modulApi.originlerGuncelle(firmaId, modulId, api.id, { izinliOriginler }),
    onSuccess: () => {
      toast.success('Origin listesi kaydedildi');
      invalidate();
    },
    onError: (err: Error) => {
      toast.error('Origin listesi kaydedilemedi', { description: err.message, duration: Infinity });
    },
  });

  return (
    <div className="rounded-md border border-core-border bg-core-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-core-muted" aria-hidden />
            <h3 className="font-display text-base font-semibold text-core-fg">{api.ad}</h3>
            <Badge variant={durumBadgeVaryanti(api.durum)} dot>
              {durumEtiketi(api.durum)}
            </Badge>
          </div>
          {api.aciklama && <p className="mt-1 text-xs text-core-muted">{api.aciklama}</p>}
          {api.durum !== 'yok' && (
            <p className="mt-2 text-xs text-core-muted">
              Anahtar yalnız üretim/yenileme anında bir kez gösterilir — burada saklanmaz.
              {api.createdAt && (
                <> Üretildi: {new Date(api.createdAt).toLocaleDateString('tr-TR')}.</>
              )}
              {api.revokedAt && (
                <> İptal: {new Date(api.revokedAt).toLocaleDateString('tr-TR')}.</>
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 gap-2">
          {api.durum === 'yok' ? (
            <Button size="sm" onClick={() => uretMutation.mutate()} disabled={uretMutation.isPending}>
              {uretMutation.isPending ? 'Üretiliyor…' : 'Üret'}
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => yenileMutation.mutate()}
                disabled={yenileMutation.isPending}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Yenile
              </Button>
              {api.durum === 'aktif' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setIptalOnayAcik(true)}
                  disabled={iptalMutation.isPending}
                >
                  <Ban className="mr-1.5 h-3.5 w-3.5" />
                  İptal
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {api.originDestekli && api.durum !== 'yok' && (
        <OriginEditor
          originler={api.izinliOriginler ?? []}
          onSave={(yeni) => originlerMutation.mutate(yeni)}
          saving={originlerMutation.isPending}
        />
      )}

      <ConfirmDialog
        open={iptalOnayAcik}
        onOpenChange={setIptalOnayAcik}
        baslik="API anahtarını iptal et"
        aciklama={`"${api.ad}" için aktif anahtar anında geçersiz olur — entegratörün bir sonraki isteği 401 alır.`}
        onayButonu="İptal et"
        yikici
        onConfirm={async () => {
          await iptalMutation.mutateAsync();
        }}
      />
    </div>
  );
}

function ApilerSekmesi({ firmaId, modulId }: { firmaId: string; modulId: string }) {
  const [hamAnahtar, setHamAnahtar] = React.useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.firmaModulApi(firmaId, modulId),
    queryFn: () => firmalarApi.modulApi.liste(firmaId, modulId),
    enabled: !!firmaId && !!modulId,
  });

  if (isError) {
    return (
      <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
        <p className="flex items-center gap-2 text-sm text-core-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          API&apos;ler yüklenemedi.
        </p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => void refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface p-6 space-y-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-9 w-full max-w-sm" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {data.apiler.map((api) => (
        <ApiKarti
          key={api.id}
          firmaId={firmaId}
          modulId={modulId}
          api={api}
          onHamAnahtar={setHamAnahtar}
        />
      ))}
      <HamAnahtarDialog apiKey={hamAnahtar} onClose={() => setHamAnahtar(null)} />
    </div>
  );
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function FirmaModulDetayPage() {
  const { firmaId, modulId } = useParams<{ firmaId: string; modulId: string }>();

  // Modülün dış API'si var mı? (MODULE-STANDARD §1.19) — varsa 4. sekme
  // "API'ler" gösterilir; yoksa (çoğu modül) sekme hiç render edilmez.
  const { data: apiData } = useQuery({
    queryKey: queryKeys.firmaModulApi(firmaId, modulId),
    queryFn: () => firmalarApi.modulApi.liste(firmaId, modulId),
    enabled: !!firmaId && !!modulId,
  });
  const apiSekmesiVar = (apiData?.apiler.length ?? 0) > 0;

  const geriButonu = (
    <Button asChild variant="secondary" size="md">
      <Link href={`/admin/firmalar/${firmaId}/moduller`}>
        <ArrowLeft className="mr-1.5 h-4 w-4" />
        Geri
      </Link>
    </Button>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Modül Detayı"
        aciklama={`"${modulId}" modülünün bu firmaya özel ayar, kullanım ve işlem günlüğü.`}
        aksiyon={geriButonu}
      />

      <Tabs defaultValue="ayarlar">
        <TabsList>
          <TabsTrigger value="ayarlar">Ayarlar</TabsTrigger>
          <TabsTrigger value="rapor">Kullanım & Rapor</TabsTrigger>
          <TabsTrigger value="gunluk">İşlem Günlüğü</TabsTrigger>
          {apiSekmesiVar && <TabsTrigger value="api">API&apos;ler</TabsTrigger>}
        </TabsList>

        <TabsContent value="ayarlar">
          <AyarlarSekmesi firmaId={firmaId} modulId={modulId} />
        </TabsContent>
        <TabsContent value="rapor">
          <RaporSekmesi firmaId={firmaId} modulId={modulId} />
        </TabsContent>
        <TabsContent value="gunluk">
          <GunlukSekmesi firmaId={firmaId} modulId={modulId} />
        </TabsContent>
        {apiSekmesiVar && (
          <TabsContent value="api">
            <ApilerSekmesi firmaId={firmaId} modulId={modulId} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
