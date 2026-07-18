'use client';

/**
 * /admin/firmalar/[firmaId]/moduller — Firma entitlement yönetimi (FRONTEND.md §6.B.5, §7.6).
 *
 * Veri modeli (backend TEK doğruluk kaynağı):
 *   - GET  /moduller                 → ModuleRegistryDto[] (düz dizi: id, ad, capabilities[], icOzellikler[])
 *   - GET  /firmalar/:id/entitlements → { capabilityKeys: string[] }
 *   - PUT  /firmalar/:id/entitlements → body { capabilityKeys: string[] } (TAM set, mevcutları değiştirir)
 *
 * Eşleme:
 *   - Modül AÇIK  ⟺ firmanın capabilityKeys'inde o modülün capability'lerinden en az biri var.
 *   - Modül aç    → modülün tüm capabilities'i sete eklenir.
 *   - Modül kapa  → `<id>.` önekli tüm key'ler (capabilities + iç-özellik) setten çıkarılır.
 *   - İç-özellik  ⟺ ilgili wildcard key (örn. "qr.garson_cagri.*") sette var/yok.
 *
 * "Modülü kaldır" 3 modu (dondur/gizle/tam-silme) AYRI uçtur (modulKaldir) — burada değişmez.
 */

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Package, ChevronDown, Lock, EyeOff } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { TwoFADialog } from '@/components/core/TwoFADialog';
import type { IkinciFaktorDeger } from '@/components/core/IkinciFaktorAlani';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '@/components/ui/card';

import { firmalarApi, modullerApi, meApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';

// ── Tipler ───────────────────────────────────────────────────────────────────

/** GET /moduller cevabındaki modül kaydı (ModuleRegistryDto). */
interface ModulKayit {
  id: string;
  ad: string;
  /** Registry aktif mi (kodda kayıtlı) — false → tarihsel/kaldırılmış modül. */
  aktif: boolean;
  /** Sağladığı capability'ler, örn. ["qr.kategori.yonet", ...]. */
  capabilities: string[];
  /** Toggle'lanabilir iç-özellik entitlement'ları, örn. ["qr.garson_cagri.*"]. */
  icOzellikler: string[];
}

type ModulKaldirMod = 'tam-silme' | 'dondur' | 'gizle';

interface TamSilmeDialog {
  modul: ModulKayit;
}

interface OnayDialogState {
  modul: ModulKayit;
  mod: 'dondur' | 'gizle';
}

// ── Yardımcılar ──────────────────────────────────────────────────────────────

/** Cevabı normalize eder: düz dizi / { data } / { items } → dizi. */
function diziCoz<T>(veri: unknown): T[] {
  if (Array.isArray(veri)) return veri as T[];
  const o = veri as { data?: unknown; items?: unknown } | null | undefined;
  if (o && Array.isArray(o.data)) return o.data as T[];
  if (o && Array.isArray(o.items)) return o.items as T[];
  return [];
}

/** "qr.garson_cagri.*" → "Garson Cagri" (okunur etiket, modül önekini atar). */
function icOzellikEtiketi(key: string): string {
  const parcalar = key.split('.');
  const orta = parcalar.length >= 2 ? parcalar[1]! : key;
  return orta
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toLocaleUpperCase('tr') + w.slice(1))
    .join(' ');
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function FirmaModullerPage() {
  const { firmaId } = useParams<{ firmaId: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  // Tam silme dialogu (2FA) + Dondur/Gizle onay dialogu
  const [tamSilmeDialog, setTamSilmeDialog] = React.useState<TamSilmeDialog | null>(null);
  const [onayDialog, setOnayDialog] = React.useState<OnayDialogState | null>(null);

  // Yıkıcı işlem (tam silme, TwoFADialog) açılmadan önce kendi 2FA durumu kontrol edilir.
  const { data: me } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => meApi.get(),
  });

  // Kayıtlı modüller (platform registry) — düz ModuleRegistryDto[]
  const { data: modullerData, isLoading: modullerYukleniyor } = useQuery({
    queryKey: queryKeys.moduller(),
    queryFn: () => modullerApi.liste(),
  });

  // Firma entitlements — { capabilityKeys: string[] }
  const {
    data: entitlementData,
    isLoading: entYukleniyor,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.firmaEntitlements(firmaId),
    queryFn: () => firmalarApi.getEntitlements(firmaId),
    enabled: !!firmaId,
  });

  const moduller = React.useMemo(
    () => diziCoz<ModulKayit>(modullerData),
    [modullerData],
  );

  const capabilityKeys: string[] = React.useMemo(
    () => (entitlementData as { capabilityKeys?: string[] } | undefined)?.capabilityKeys ?? [],
    [entitlementData],
  );
  const capSet = React.useMemo(() => new Set(capabilityKeys), [capabilityKeys]);

  /** Bir modül firma için açık mı? (capability'lerinden biri verilmişse). */
  const modulAcikMi = React.useCallback(
    (modul: ModulKayit) => modul.capabilities.some((c) => capSet.has(c)),
    [capSet],
  );

  // ── Entitlement güncelle (optimistic) ──────────────────────────────────────

  const guncelleEntMutation = useMutation({
    mutationFn: (yeniKeyler: string[]) =>
      firmalarApi.updateEntitlements(firmaId, { capabilityKeys: yeniKeyler }),
    onMutate: async (yeniKeyler) => {
      await qc.cancelQueries({ queryKey: queryKeys.firmaEntitlements(firmaId) });
      const onceki = qc.getQueryData(queryKeys.firmaEntitlements(firmaId));
      qc.setQueryData(queryKeys.firmaEntitlements(firmaId), (old: unknown) => ({
        ...(old as object),
        capabilityKeys: yeniKeyler,
      }));
      return { onceki };
    },
    onError: (_err, _vars, context) => {
      if (context?.onceki !== undefined) {
        qc.setQueryData(queryKeys.firmaEntitlements(firmaId), context.onceki);
      }
      toast.error('Entitlement güncellenemedi', { duration: Infinity });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: queryKeys.firmaEntitlements(firmaId) });
    },
  });

  function modulToggle(modul: ModulKayit, yeniAktif: boolean) {
    const next = new Set(capSet);
    if (yeniAktif) {
      modul.capabilities.forEach((c) => next.add(c));
    } else {
      // Modüle ait tüm key'leri çıkar (capability + iç-özellik wildcard'ları)
      for (const k of Array.from(next)) {
        if (k === modul.id || k.startsWith(`${modul.id}.`)) next.delete(k);
      }
    }
    guncelleEntMutation.mutate(Array.from(next));
    toast.success(yeniAktif ? 'Modül açıldı' : 'Modül kapatıldı');
  }

  function icOzellikToggle(icKey: string, yeniAktif: boolean) {
    const next = new Set(capSet);
    if (yeniAktif) next.add(icKey);
    else next.delete(icKey);
    guncelleEntMutation.mutate(Array.from(next));
    toast.success(yeniAktif ? 'Özellik açıldı' : 'Özellik kapatıldı');
  }

  // ── Modül kaldır mutation ─────────────────────────────────────────────────

  const kaldirMutation = useMutation({
    mutationFn: (vars: {
      moduleId: string;
      mod: ModulKaldirMod;
      onayAdi?: string;
      faktor?: IkinciFaktorDeger;
    }) =>
      firmalarApi.modulKaldir(firmaId, vars.moduleId, {
        mod: vars.mod === 'tam-silme' ? 'silindi' : vars.mod === 'dondur' ? 'donduruldu' : 'gizli',
        ...(vars.onayAdi ? { onayAdi: vars.onayAdi } : {}),
        ...(vars.faktor ?? {}),
      }),
    onSuccess: (_data, vars) => {
      const mesajlar: Record<ModulKaldirMod, string> = {
        'tam-silme': 'Modül tamamen kaldırıldı. Verisi 30 gün çöp kutusunda bekleyecek.',
        'dondur': 'Modül donduruldu. Firma salt-okunur modda görmeye devam eder.',
        'gizle': 'Modül gizlendi. Firma bu modülü artık görmeyecek.',
      };
      toast.success(mesajlar[vars.mod]);
      qc.invalidateQueries({ queryKey: queryKeys.firmaEntitlements(firmaId) });
      setTamSilmeDialog(null);
      setOnayDialog(null);
    },
    onError: (err: Error) => {
      toast.error('İşlem başarısız', { description: err.message, duration: Infinity });
    },
  });

  function handleKaldirSec(modul: ModulKayit, mod: ModulKaldirMod) {
    if (mod === 'tam-silme') {
      if (!me?.ikiFaAktif) {
        toast.error('Önce 2FA kurun', {
          description:
            'Bu yıkıcı işlem için hesabınızda iki adımlı doğrulama etkin olmalı.',
          duration: Infinity,
          action: {
            label: 'Güvenlik ayarları',
            onClick: () => router.push('/admin/ayarlar/guvenlik'),
          },
        });
        return;
      }
      setTamSilmeDialog({ modul });
    } else {
      setOnayDialog({ modul, mod });
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const yukleniyor = modullerYukleniyor || entYukleniyor;
  const islemYapiliyor = guncelleEntMutation.isPending || kaldirMutation.isPending;

  if (isError) {
    return (
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-8 text-center">
        <p className="text-sm text-core-muted">Entitlements yüklenirken hata oluştu.</p>
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Modüller"
        aciklama="Firmaya atanan modülleri ve iç özelliklerini yönetin."
      />

      {yukleniyor ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 rounded-[var(--radius-md)]" />
          ))}
        </div>
      ) : moduller.length === 0 ? (
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-8 text-center">
          <Package className="mx-auto h-8 w-8 text-core-muted" aria-hidden />
          <p className="mt-2 text-sm text-core-muted">
            Sistemde kayıtlı modül bulunamadı.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {moduller.map((modul) => {
            const aktif = modulAcikMi(modul);

            return (
              <Card key={modul.id} className="overflow-hidden">
                {/* Modül başlık satırı */}
                <CardHeader className="flex flex-row items-center gap-3 pb-3 pt-4 px-4">
                  <Package
                    className="h-5 w-5 shrink-0 text-core-muted"
                    aria-hidden
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/firmalar/${firmaId}/moduller/${modul.id}`}
                        className="hover:underline"
                      >
                        <CardTitle className="text-base font-semibold text-core-fg">
                          {modul.ad}
                        </CardTitle>
                      </Link>
                      {!modul.aktif && (
                        <Badge variant="pasif" className="text-xs">
                          Kayıt dışı
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Kaldır dropdown — yalnız aktif modüllerde */}
                    {aktif && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            disabled={islemYapiliyor}
                          >
                            Modülü kaldır
                            <ChevronDown className="h-3 w-3" aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuLabel className="text-xs font-medium text-core-muted">
                            Kaldırma modu seçin
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => handleKaldirSec(modul, 'dondur')}
                          >
                            <Lock className="mr-2 h-3.5 w-3.5" aria-hidden />
                            <div>
                              <p className="font-medium">Dondur</p>
                              <p className="text-xs text-core-muted">
                                Firma salt-okunur görür
                              </p>
                            </div>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => handleKaldirSec(modul, 'gizle')}
                          >
                            <EyeOff className="mr-2 h-3.5 w-3.5" aria-hidden />
                            <div>
                              <p className="font-medium">Gizle</p>
                              <p className="text-xs text-core-muted">
                                Firma görmez, veri durur
                              </p>
                            </div>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-core-danger focus:bg-core-danger-soft focus:text-core-danger"
                            onSelect={() => handleKaldirSec(modul, 'tam-silme')}
                          >
                            <div>
                              <p className="font-medium">Tam Silme</p>
                              <p className="text-xs opacity-75">
                                Veri çöp kutusuna (30 gün)
                              </p>
                            </div>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                    {/* Aç / Kapa toggle */}
                    <div className="flex items-center gap-2 min-w-[70px] justify-end">
                      <span className="text-xs text-core-muted select-none">
                        {aktif ? 'Açık' : 'Kapalı'}
                      </span>
                      <Switch
                        checked={aktif}
                        onCheckedChange={(val) => modulToggle(modul, val)}
                        disabled={islemYapiliyor}
                        aria-label={`${modul.ad} modülünü ${aktif ? 'kapat' : 'aç'}`}
                      />
                    </div>
                  </div>
                </CardHeader>

                {/* İç özellikler — modül açıkken gösterilir */}
                {aktif && modul.icOzellikler.length > 0 && (
                  <CardContent className="border-t border-core-border bg-core-surface-2/50 px-4 py-3">
                    <p className="mb-2 text-xs font-medium text-core-muted uppercase tracking-wide">
                      İç Özellikler
                    </p>
                    <div className="space-y-2">
                      {modul.icOzellikler.map((icKey) => {
                        const ozellikAktif = capSet.has(icKey);
                        return (
                          <div
                            key={icKey}
                            className="flex items-center gap-3 py-0.5"
                          >
                            <Switch
                              checked={ozellikAktif}
                              onCheckedChange={(val) => icOzellikToggle(icKey, val)}
                              disabled={islemYapiliyor}
                              aria-label={`${icOzellikEtiketi(icKey)} özelliğini ${ozellikAktif ? 'kapat' : 'aç'}`}
                            />
                            <span className="flex-1 text-sm text-core-fg">
                              {icOzellikEtiketi(icKey)}
                            </span>
                            <Badge
                              variant={ozellikAktif ? 'aktif' : 'pasif'}
                              className="text-xs"
                            >
                              {ozellikAktif ? 'Açık' : 'Kapalı'}
                            </Badge>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Tam silme 2FA dialogu */}
      {tamSilmeDialog && (
        <TwoFADialog
          open={!!tamSilmeDialog}
          onOpenChange={(o) => !o && setTamSilmeDialog(null)}
          baslik={`"${tamSilmeDialog.modul.ad}" modülünü tamamen kaldır`}
          aciklama="Bu işlem geri alınamaz. Modül verisi 30 gün çöp kutusunda bekleyecektir. İşlemden sonra firmada bu modül görünmez."
          onayAdi={tamSilmeDialog.modul.ad}
          onayButonu="Tamamen Kaldır"
          islem={kaldirMutation.isPending}
          onConfirm={async (payload) => {
            const { onayAdi, ...faktor } = payload;
            await kaldirMutation.mutateAsync({
              moduleId: tamSilmeDialog.modul.id,
              mod: 'tam-silme',
              onayAdi,
              faktor,
            });
          }}
        />
      )}

      {/* Dondur / Gizle onay dialogu (firma-seviyesi Dondur ile tutarlı) */}
      {onayDialog && (
        <ConfirmDialog
          open={!!onayDialog}
          onOpenChange={(o) => !o && setOnayDialog(null)}
          baslik={
            onayDialog.mod === 'dondur'
              ? `"${onayDialog.modul.ad}" modülünü dondur?`
              : `"${onayDialog.modul.ad}" modülünü gizle?`
          }
          aciklama={
            onayDialog.mod === 'dondur'
              ? 'Firma salt-okunur modda görmeye devam eder; veri korunur.'
              : 'Firma bu modülü artık görmez; veri durur, kaybolmaz.'
          }
          onayButonu={onayDialog.mod === 'dondur' ? 'Dondur' : 'Gizle'}
          yikici
          islem={kaldirMutation.isPending}
          onConfirm={async () => {
            await kaldirMutation.mutateAsync({
              moduleId: onayDialog.modul.id,
              mod: onayDialog.mod,
            });
          }}
        />
      )}
    </div>
  );
}
