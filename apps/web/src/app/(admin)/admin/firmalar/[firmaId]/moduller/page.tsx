'use client';

/**
 * /admin/firmalar/[firmaId]/moduller — Firma entitlement yönetimi (FRONTEND.md §6.B.5, §7.6).
 * Kayıtlı modüller (modullerApi) + firma entitlement (firmalarApi.getEntitlements/updateEntitlements).
 * Modül aç/kapa toggle + iç-özellik toggle'ları.
 * "Modülü kaldır" 3 mod: Tam Silme → TwoFADialog / Dondur / Gizle.
 * Optimistic update + toast.
 */

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Package, ChevronDown, Lock, EyeOff } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { TwoFADialog } from '@/components/core/TwoFADialog';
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

interface IcOzellik {
  id: string;
  ad: string;
}

interface ModulKayit {
  id: string;
  ad: string;
  icOzellikler?: IcOzellik[];
}

interface FirmaEntitlement {
  moduleId: string;
  aktif: boolean;
  mod?: 'aktif' | 'donduruldu' | 'gizli';
  icOzellikler?: Record<string, boolean>;
}

type ModulKaldirMod = 'tam-silme' | 'dondur' | 'gizle';

interface TamSilmeDialog {
  modul: ModulKayit;
}

interface OnayDialogState {
  modul: ModulKayit;
  mod: 'dondur' | 'gizle';
}

// ── Yardımcı ─────────────────────────────────────────────────────────────────

function entitlementBul(
  entitlements: FirmaEntitlement[],
  moduleId: string,
): FirmaEntitlement | undefined {
  return entitlements.find((e) => e.moduleId === moduleId);
}

function modulDurumBadge(ent: FirmaEntitlement | undefined) {
  if (!ent || !ent.aktif) return null;
  if (ent.mod === 'donduruldu') {
    return (
      <Badge variant="donduruldu" className="text-xs">
        <Lock className="mr-1 h-2.5 w-2.5" aria-hidden />
        Salt-okunur
      </Badge>
    );
  }
  if (ent.mod === 'gizli') {
    return (
      <Badge variant="pasif" className="text-xs">
        <EyeOff className="mr-1 h-2.5 w-2.5" aria-hidden />
        Gizli
      </Badge>
    );
  }
  return null;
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

  // Kayıtlı modüller (platform registry)
  const { data: modullerData, isLoading: modullerYukleniyor } = useQuery({
    queryKey: queryKeys.moduller(),
    queryFn: () => modullerApi.liste(),
  });

  // Firma entitlements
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

  const moduller: ModulKayit[] = ((modullerData as any)?.items ?? []) as ModulKayit[];
  const entitlements: FirmaEntitlement[] =
    ((entitlementData as any)?.items ?? []) as FirmaEntitlement[];

  // ── Entitlement güncelle (optimistic) ──────────────────────────────────────

  const guncelleEntMutation = useMutation({
    mutationFn: (yeniItems: FirmaEntitlement[]) =>
      firmalarApi.updateEntitlements(firmaId, { items: yeniItems } as any),
    onMutate: async (yeniItems) => {
      await qc.cancelQueries({ queryKey: queryKeys.firmaEntitlements(firmaId) });
      const onceki = qc.getQueryData(queryKeys.firmaEntitlements(firmaId));
      qc.setQueryData(queryKeys.firmaEntitlements(firmaId), (old: unknown) => ({
        ...(old as object),
        items: yeniItems,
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

  // Tüm modüller için güncel items oluşturur
  function yeniEntitlementItems(
    moduleId: string,
    patch: Partial<FirmaEntitlement>,
  ): FirmaEntitlement[] {
    return moduller.map((m) => {
      const mevcut = entitlementBul(entitlements, m.id);
      if (m.id === moduleId) {
        return {
          moduleId: m.id,
          aktif: mevcut?.aktif ?? false,
          mod: mevcut?.mod ?? 'aktif',
          icOzellikler: mevcut?.icOzellikler ?? {},
          ...patch,
        };
      }
      return {
        moduleId: m.id,
        aktif: mevcut?.aktif ?? false,
        mod: mevcut?.mod ?? 'aktif',
        icOzellikler: mevcut?.icOzellikler ?? {},
      };
    });
  }

  function modulToggle(moduleId: string, yeniAktif: boolean) {
    const yeniItems = yeniEntitlementItems(moduleId, { aktif: yeniAktif, mod: yeniAktif ? 'aktif' : 'aktif' });
    guncelleEntMutation.mutate(yeniItems);
    toast.success(yeniAktif ? 'Modül açıldı' : 'Modül kapatıldı');
  }

  function icOzellikToggle(moduleId: string, ozellikId: string, yeniAktif: boolean) {
    const mevcut = entitlementBul(entitlements, moduleId);
    const yeniIcOzellikler = {
      ...(mevcut?.icOzellikler ?? {}),
      [ozellikId]: yeniAktif,
    };
    const yeniItems = yeniEntitlementItems(moduleId, { icOzellikler: yeniIcOzellikler });
    guncelleEntMutation.mutate(yeniItems);
    toast.success(yeniAktif ? 'Özellik açıldı' : 'Özellik kapatıldı');
  }

  // ── Modül kaldır mutation ─────────────────────────────────────────────────

  const kaldirMutation = useMutation({
    mutationFn: (vars: {
      moduleId: string;
      mod: ModulKaldirMod;
      onayAdi?: string;
      totpKodu?: string;
    }) =>
      firmalarApi.modulKaldir(firmaId, vars.moduleId, {
        mod: vars.mod,
        ...(vars.onayAdi ? { onayAdi: vars.onayAdi } : {}),
        ...(vars.totpKodu ? { totpKodu: vars.totpKodu } : {}),
      } as any),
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
            const ent = entitlementBul(entitlements, modul.id);
            const aktif = ent?.aktif ?? false;
            const donduruldu = ent?.mod === 'donduruldu';
            const gizli = ent?.mod === 'gizli';
            const durum = modulDurumBadge(ent);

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
                      <CardTitle className="text-base font-semibold text-core-fg">
                        {modul.ad}
                      </CardTitle>
                      {durum}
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
                        onCheckedChange={(val) => modulToggle(modul.id, val)}
                        disabled={islemYapiliyor || donduruldu}
                        aria-label={`${modul.ad} modülünü ${aktif ? 'kapat' : 'aç'}`}
                      />
                    </div>
                  </div>
                </CardHeader>

                {/* İç özellikler — modül açıkken gösterilir */}
                {aktif && !gizli && modul.icOzellikler && modul.icOzellikler.length > 0 && (
                  <CardContent className="border-t border-core-border bg-core-surface-2/50 px-4 py-3">
                    <p className="mb-2 text-xs font-medium text-core-muted uppercase tracking-wide">
                      İç Özellikler
                    </p>
                    <div className="space-y-2">
                      {modul.icOzellikler.map((ozellik) => {
                        const ozellikAktif =
                          ent?.icOzellikler?.[ozellik.id] ?? false;
                        return (
                          <div
                            key={ozellik.id}
                            className="flex items-center gap-3 py-0.5"
                          >
                            <Switch
                              checked={ozellikAktif}
                              onCheckedChange={(val) =>
                                icOzellikToggle(modul.id, ozellik.id, val)
                              }
                              disabled={islemYapiliyor || donduruldu}
                              aria-label={`${ozellik.ad} özelliğini ${ozellikAktif ? 'kapat' : 'aç'}`}
                            />
                            <span className="flex-1 text-sm text-core-fg">
                              {ozellik.ad}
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
            await kaldirMutation.mutateAsync({
              moduleId: tamSilmeDialog.modul.id,
              mod: 'tam-silme',
              onayAdi: payload.onayAdi,
              totpKodu: payload.totpKodu,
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
