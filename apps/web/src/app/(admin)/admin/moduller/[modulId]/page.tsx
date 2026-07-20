'use client';

/**
 * /admin/moduller/[modulId] — Modül detay ekranı (FRONTEND.md §6.B.8,
 * MODULE-STANDARD.md "Modül Özeti" §1.14 + "Modül Platform Ayarları & Kota" §1.17).
 *
 * Platform_admin. İki sekme:
 *   - Özet    : platform geneli özet (istatistikler + son hareketler — ModulOzetProvider) +
 *               katlanır teknik bilgi (capability/tablo/realtime/misafir).
 *   - Ayarlar : platform (ana) ayar/kota — manifest platformAyarSemasi/kotaSemasi'ndan
 *               otomatik üretilen form. Kota tavanı bu ekrandan; firma değeri
 *               `/admin/firmalar/[firmaId]/moduller/[modulId]`den (efektif = min).
 */

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  AlertCircle,
  Globe,
  Puzzle,
  QrCode,
  Megaphone,
  Bell,
  BellRing,
  Utensils,
  Grid2x2,
  Building2,
  List,
  Wifi,
  Table2,
  Clock,
  SlidersHorizontal,
  Save,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { EmptyState } from '@/components/ui/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { modullerApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import type {
  ModulOzetIstatistikDto,
  ModulAyarAlaniDto,
  ModulKotaTanimiDto,
} from '@kodbox/shared-types';

// ── İkon Haritası (manifest.ikon → lucide) ──────────────────────────────────

const IKON_MAP: Record<string, LucideIcon> = {
  'qr-code': QrCode,
  megaphone: Megaphone,
  bell: Bell,
  'bell-ring': BellRing,
  utensils: Utensils,
  'grid-2x2': Grid2x2,
  'building-2': Building2,
  list: List,
};

function ModulIkon({ name, className }: { name: string; className?: string }) {
  const Icon = IKON_MAP[name] ?? Puzzle;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}

function trendYonForSinyal(sinyal?: ModulOzetIstatistikDto['sinyal']) {
  if (sinyal === 'iyi') return 'yukari' as const;
  if (sinyal === 'uyari') return 'asagi' as const;
  return undefined;
}

function trendAciklamaForSinyal(sinyal?: ModulOzetIstatistikDto['sinyal']) {
  if (sinyal === 'iyi') return 'Normal';
  if (sinyal === 'uyari') return 'Dikkat gerekiyor';
  return undefined;
}

// ── İskeletler ───────────────────────────────────────────────────────────────

function BaslikIskelet() {
  return (
    <div className="flex flex-col gap-4 border-b border-core-border pb-4">
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-16 rounded-[var(--radius-sm)]" />
        <Skeleton className="h-10 w-10 rounded-md" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-64" />
        </div>
      </div>
    </div>
  );
}

function OzetIskelet() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="rounded-md border border-core-border bg-core-surface p-4">
          <Skeleton className="mb-3 h-3 w-24" />
          <Skeleton className="h-7 w-16" />
        </div>
      ))}
    </div>
  );
}

// ── Sekme: Ayarlar (platform ayar + kota, MODULE-STANDARD §1.17) ────────────

/** Form state değerini alanın tipine göre normalize eder (input her zaman string/checked verir). */
function degeriCoz(tip: 'sayi' | 'switch' | 'metin', ham: unknown): number | boolean | string | null {
  if (tip === 'switch') return Boolean(ham);
  if (tip === 'sayi') {
    if (ham === '' || ham === null || ham === undefined) return null;
    const n = Number(ham);
    return Number.isFinite(n) ? n : null;
  }
  return ham == null ? '' : String(ham);
}

function pencereEtiketi(pencere: ModulKotaTanimiDto['pencere']): string {
  if (pencere === 'aylik') return 'Aylık';
  if (pencere === 'yillik') return 'Yıllık';
  return 'Toplam';
}

function PlatformAyarlarSekmesi({ modulId }: { modulId: string }) {
  const qc = useQueryClient();
  const [degerler, setDegerler] = React.useState<Record<string, unknown>>({});

  const {
    data: ayarlar,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.modulPlatformAyar(modulId),
    queryFn: () => modullerApi.getAyarlar(modulId),
    enabled: !!modulId,
  });

  const { data: kotaDurum } = useQuery({
    queryKey: queryKeys.modulKotaDurum(modulId),
    queryFn: () => modullerApi.kotaDurum(modulId),
    enabled: !!modulId,
  });

  React.useEffect(() => {
    if (ayarlar) setDegerler(ayarlar.degerler);
  }, [ayarlar]);

  const kaydetMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      modullerApi.updateAyarlar(modulId, { ayarlar: body }),
    onSuccess: () => {
      toast.success('Platform ayarları kaydedildi');
      qc.invalidateQueries({ queryKey: queryKeys.modulPlatformAyar(modulId) });
      qc.invalidateQueries({ queryKey: queryKeys.modulKotaDurum(modulId) });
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

  const { platformAyarSemasi, kotaSemasi } = ayarlar;
  const kotaDurumMap = new Map((kotaDurum ?? []).map((k) => [k.key, k]));

  function alanDegistir(key: string, ham: unknown) {
    setDegerler((onceki) => ({ ...onceki, [key]: ham }));
  }

  function kaydet() {
    const gonderilecek: Record<string, unknown> = {};
    for (const alan of platformAyarSemasi) {
      gonderilecek[alan.key] = degeriCoz(alan.tip, degerler[alan.key]);
    }
    for (const kota of kotaSemasi) {
      gonderilecek[kota.key] = degeriCoz('sayi', degerler[kota.key]);
    }
    kaydetMutation.mutate(gonderilecek);
  }

  if (platformAyarSemasi.length === 0 && kotaSemasi.length === 0) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface">
        <EmptyState
          ikon={SlidersHorizontal}
          baslik="Bu modülün platform ayarı yok"
          aciklama="Bu modül henüz platform (ana) ayarı/kotası tanımlamıyor."
          className="py-14"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {platformAyarSemasi.length > 0 && (
        <div className="rounded-md border border-core-border bg-core-surface p-6">
          <h3 className="mb-4 font-display text-base font-semibold text-core-fg">
            Genel Ayarlar
          </h3>
          <div className="space-y-5">
            {platformAyarSemasi.map((alan: ModulAyarAlaniDto) => {
              const guncelDeger = degerler[alan.key];
              return (
                <div key={alan.key} className="space-y-1.5">
                  <Label htmlFor={`platform-ayar-${alan.key}`}>{alan.ad}</Label>

                  {alan.tip === 'switch' ? (
                    <div className="flex items-center gap-3">
                      <Switch
                        id={`platform-ayar-${alan.key}`}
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
                      id={`platform-ayar-${alan.key}`}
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
        </div>
      )}

      {kotaSemasi.length > 0 && (
        <div className="rounded-md border border-core-border bg-core-surface p-6">
          <h3 className="mb-1 font-display text-base font-semibold text-core-fg">Kotalar</h3>
          <p className="mb-4 text-xs text-core-muted">
            Platform tavanı — firma değeri bu tavanı aşamaz (efektif = min(firma, platform)).
          </p>
          <div className="space-y-6">
            {kotaSemasi.map((kota: ModulKotaTanimiDto) => {
              const guncelDeger = degerler[kota.key];
              const durum = kotaDurumMap.get(kota.key);
              const limit = durum?.platformLimit ?? null;
              const kullanim = durum?.kullanim ?? 0;
              const oran = limit && limit > 0 ? Math.min(1, kullanim / limit) : 0;
              const esik = kota.uyariEsigi ?? 0.9;

              return (
                <div key={kota.key} className="space-y-2">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <Label htmlFor={`kota-${kota.key}`}>{kota.ad}</Label>
                      <p className="text-xs text-core-muted">
                        {pencereEtiketi(kota.pencere)} ·{' '}
                        {kota.kaynak === 'sayac' ? 'işlem sayacı' : 'canlı sayım'}
                      </p>
                    </div>
                    <Input
                      id={`kota-${kota.key}`}
                      type="number"
                      min={0}
                      className="w-32"
                      placeholder="Sınırsız"
                      value={
                        guncelDeger === null || guncelDeger === undefined
                          ? ''
                          : String(guncelDeger)
                      }
                      onChange={(e) => alanDegistir(kota.key, e.target.value)}
                      disabled={kaydetMutation.isPending}
                    />
                  </div>

                  {limit != null && (
                    <div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-core-surface-2">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            oran >= 1
                              ? 'bg-core-danger'
                              : oran >= esik
                                ? 'bg-core-warn'
                                : 'bg-core-accent',
                          )}
                          style={{ width: `${oran * 100}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-core-muted">
                        Sistem geneli kullanım: {kullanim} / {limit}
                      </p>
                    </div>
                  )}

                  {kota.aciklama && <p className="text-xs text-core-muted">{kota.aciklama}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex justify-end border-t border-core-border pt-4">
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

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function ModulDetayPage() {
  const params = useParams<{ modulId: string }>();
  const modulId = params.modulId ?? '';

  const {
    data: detay,
    isLoading: detayYukleniyor,
    isError: detayHata,
    refetch: detayTekrarDene,
  } = useQuery({
    queryKey: queryKeys.modulDetay(modulId),
    queryFn: () => modullerApi.detay(modulId),
    enabled: !!modulId,
  });

  const {
    data: ozet,
    isLoading: ozetYukleniyor,
    isError: ozetHata,
  } = useQuery({
    queryKey: queryKeys.modulOzet(modulId),
    queryFn: () => modullerApi.ozet(modulId),
    enabled: !!modulId,
  });

  const geriButonu = (
    <Button asChild variant="secondary" size="md">
      <Link href="/admin/moduller">
        <ArrowLeft className="mr-1.5 h-4 w-4" />
        Geri
      </Link>
    </Button>
  );

  // Yüklenemedi — dürüst hata kartı (FRONTEND.md standart iskelet)
  if (detayHata) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Modül Detayı" aksiyon={geriButonu} />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Modül yüklenemedi.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => void detayTekrarDene()}
          >
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  if (detayYukleniyor || !detay) {
    return (
      <div className="space-y-6">
        <BaslikIskelet />
        <OzetIskelet />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Kimlik başlığı */}
      <div className="flex flex-col gap-4 border-b border-core-border pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-core-border bg-core-accent-soft">
            <ModulIkon name={detay.ikon} className="h-5 w-5 text-core-accent" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
                {detay.ad}
              </h1>
              {detay.surum && (
                <span className="font-mono text-xs text-core-muted">v{detay.surum}</span>
              )}
              <Badge variant={detay.aktif ? 'aktif' : 'pasif'} dot>
                {detay.aktif ? 'Aktif' : 'Pasif'}
              </Badge>
              {detay.misafirYuzey && (
                <Badge variant="beklemede">
                  <Globe className="mr-1 h-3 w-3" />
                  Misafir Yüzeyi
                </Badge>
              )}
            </div>
            <p className="mt-0.5 font-mono text-xs text-core-muted">{detay.id}</p>
            {detay.aciklama && (
              <p className="mt-1.5 max-w-[60ch] text-sm text-core-muted">{detay.aciklama}</p>
            )}
          </div>
        </div>
        {geriButonu}
      </div>

      <Tabs defaultValue="ozet">
        <TabsList>
          <TabsTrigger value="ozet">Özet</TabsTrigger>
          <TabsTrigger value="ayarlar">Ayarlar</TabsTrigger>
        </TabsList>

        <TabsContent value="ozet" className="space-y-8">
      {/* Modüle özel platform ekranları (R3 — PRD §FRONTEND 6b) */}
      {detay.id === 'randevu' && (
        <section className="flex items-center justify-between gap-3 rounded-md border border-core-border bg-core-surface p-4">
          <div>
            <p className="font-medium text-core-fg">Platform Varsayılan KVKK Metni</p>
            <p className="text-xs text-core-muted">
              Firma kendi KVKK metnini yayınlayana kadar servis edilen köprü metin.
            </p>
          </div>
          <Button asChild variant="secondary" size="sm">
            <Link href="/admin/randevu/kvkk-varsayilan">Yönet</Link>
          </Button>
        </section>
      )}

      {/* İstatistikler */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-core-fg">İstatistikler</h2>
        {ozetYukleniyor ? (
          <OzetIskelet />
        ) : ozetHata || !ozet || ozet.istatistikler.length === 0 ? (
          <div className="rounded-md border border-core-border bg-core-surface">
            <EmptyState
              ikon={Puzzle}
              baslik="Özet verisi yok"
              aciklama="Bu modül henüz platform özeti sağlamıyor."
              className="py-10"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ozet.istatistikler.map((ist) => (
              <StatCard
                key={ist.etiket}
                etiket={ist.etiket}
                deger={ist.deger}
                trendYon={trendYonForSinyal(ist.sinyal)}
                trendAciklama={trendAciklamaForSinyal(ist.sinyal)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Son hareketler */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-core-fg">
          <Clock className="h-4 w-4 text-core-muted" />
          Son Hareketler
        </h2>
        <div className="rounded-md border border-core-border bg-core-surface">
          {ozetYukleniyor ? (
            <div className="divide-y divide-core-border">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center gap-3 p-4">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-48" />
                </div>
              ))}
            </div>
          ) : !ozet || ozet.sonHareketler.length === 0 ? (
            <EmptyState
              ikon={Clock}
              baslik="Henüz hareket yok"
              aciklama="Bu modülde kayıtlı bir hareket bulunmuyor."
              className="py-10"
            />
          ) : (
            <ul className="divide-y divide-core-border">
              {ozet.sonHareketler.map((h, i) => (
                <li key={i} className="flex flex-col gap-0.5 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-core-fg">{h.baslik}</p>
                    {h.aciklama && <p className="text-xs text-core-muted">{h.aciklama}</p>}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-core-muted">
                    {h.firma && <span>{h.firma}</span>}
                    <time className="font-mono tabular-nums" dateTime={h.zaman}>
                      {new Date(h.zaman).toLocaleString('tr-TR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Teknik bilgi — katlanır */}
      <details className="group rounded-md border border-core-border bg-core-surface">
        <summary className="flex cursor-pointer select-none items-center justify-between p-4 font-display text-sm font-semibold text-core-fg">
          Teknik Bilgi
          <span className="text-xs font-normal text-core-muted group-open:hidden">Göster</span>
          <span className="hidden text-xs font-normal text-core-muted group-open:inline">Gizle</span>
        </summary>
        <div className="border-t border-core-border p-6">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            {/* Capability'ler */}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                Capability&apos;ler ({detay.capabilities.length})
              </p>
              {detay.capabilities.length === 0 ? (
                <p className="text-sm text-core-muted">—</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detay.capabilities.map((cap) => (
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
                İç Özellikler ({detay.icOzellikler.length})
              </p>
              {detay.icOzellikler.length === 0 ? (
                <p className="text-sm text-core-muted">—</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detay.icOzellikler.map((ic) => (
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
                Realtime Eventler ({detay.realtimeEventler.length})
              </p>
              {detay.realtimeEventler.length === 0 ? (
                <p className="text-sm text-core-muted">—</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detay.realtimeEventler.map((ev) => (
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
              {detay.tablolar.length > 0
                ? `${detay.tablolar.join(', ')} — her biri fail-closed RLS taşır.`
                : 'Bu modülün kendi tablosu yok.'}
            </p>
          </div>

          {/* Misafir yüzey + kapı */}
          {(detay.misafirYuzey || detay.kapi.length > 0) && (
            <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {detay.misafirYuzey && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    Misafir Yüzeyi
                  </p>
                  <p className="text-sm text-core-fg">
                    Yol öneki: <code className="font-mono text-xs">{detay.misafirYuzey.yolOneki}</code>
                  </p>
                  <p className="mt-1 text-xs text-core-muted">
                    Public veri: {detay.misafirYuzey.publicVeri.join(', ') || '—'}
                  </p>
                </div>
              )}
              {detay.kapi.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
                    Kapı (public interface)
                  </p>
                  <ul className="flex flex-col gap-1">
                    {detay.kapi.map((k) => (
                      <li key={k}>
                        <code className="rounded-sm bg-core-surface-2 px-1.5 py-0.5 font-mono text-xs text-core-fg">
                          {k}
                        </code>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </details>
        </TabsContent>

        <TabsContent value="ayarlar">
          <PlatformAyarlarSekmesi modulId={detay.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
