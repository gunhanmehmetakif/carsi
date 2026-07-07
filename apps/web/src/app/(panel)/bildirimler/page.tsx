'use client';

/**
 * Bildirimler — /bildirimler (FRONTEND.md §6.C.7, Bildirim Çekirdek Servisi CORE).
 * Erişim: girişli her kullanıcı; ek capability gerekmez (yalnız kendi
 * `notification_receipt` kayıtları, BACKEND.md §5.5).
 *
 * Tür/önem/okunma filtresi client-side uygulanır: BACKEND.md §5.5'te GET
 * /bildirimler için sayfalama (§5.3: page/limit) dışında bir sorgu parametresi
 * TANIMLI DEĞİL — bu yüzden filtre, o an yüklü sayfa verisi üzerinde çalışır
 * (yeni bir backend sözleşmesi icat edilmedi).
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { tr } from 'date-fns/locale';
import {
  BellRing,
  Info,
  AlertTriangle,
  AlertOctagon,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { bildirimlerApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useRealtime } from '@/lib/realtime';
import { onemRengi } from '@/lib/notifications/onem';
import { resolveBildirimUrl } from '@/lib/notifications/deep-link';
import type { BildirimOnem, BildirimOzetDto } from '@/lib/notifications/types';
import { cn } from '@/lib/utils';

const SAYFA_BOYUTU = 20;

type OkunmaFiltre = 'hepsi' | 'okunmadi' | 'okundu';

const ONEM_IKON: Record<BildirimOnem, typeof Info> = {
  info: Info,
  uyari: AlertTriangle,
  kritik: AlertOctagon,
};

function zamanFarkiStr(tarih: string): string {
  try {
    return formatDistanceToNow(new Date(tarih), { addSuffix: true, locale: tr });
  } catch {
    return tarih;
  }
}

export default function BildirimlerPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [sayfa, setSayfa] = React.useState(1);
  const [turFlt, setTurFlt] = React.useState<string>('hepsi');
  const [onemFlt, setOnemFlt] = React.useState<'hepsi' | BildirimOnem>('hepsi');
  const [okunmaFlt, setOkunmaFlt] = React.useState<OkunmaFiltre>('hepsi');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
    queryFn: () => bildirimlerApi.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
  });

  const bildirimler = data?.data ?? [];
  const meta = data?.meta;

  // ── Realtime senk ────────────────────────────────────────────────────────────
  useRealtime('notification.yeni', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.bildirimler.liste() });
  });
  useRealtime('notification.okundu', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.bildirimler.liste() });
  });

  // ── Mutasyonlar ──────────────────────────────────────────────────────────────
  const okunduMutation = useMutation({
    mutationFn: (id: string) => bildirimlerApi.okundu(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({
        queryKey: queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
      });
      const prev = queryClient.getQueryData(
        queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
      );
      queryClient.setQueryData(
        queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
        (old: typeof data) =>
          old && {
            ...old,
            data: old.data.map((b) =>
              b.id === id ? { ...b, okunduAt: new Date().toISOString() } : b,
            ),
          },
      );
      return { prev };
    },
    onSuccess: () => {
      queryClient.setQueryData<number>(
        queryKeys.bildirimler.okunmamisSayisi(),
        (old) => (old ? Math.max(0, old - 1) : old),
      );
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(
          queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
          ctx.prev,
        );
      }
    },
  });

  const tumunuOkunduMutation = useMutation({
    mutationFn: () => bildirimlerApi.tumunuOkundu(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: queryKeys.bildirimler.liste() });
      const prev = queryClient.getQueryData(
        queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
      );
      queryClient.setQueryData(
        queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
        (old: typeof data) =>
          old && {
            ...old,
            data: old.data.map((b) => ({
              ...b,
              okunduAt: b.okunduAt ?? new Date().toISOString(),
            })),
          },
      );
      return { prev };
    },
    onSuccess: () => {
      toast.success('Tüm bildirimler okundu olarak işaretlendi');
      queryClient.setQueryData(queryKeys.bildirimler.okunmamisSayisi(), 0);
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(
          queryKeys.bildirimler.liste({ page: sayfa, limit: SAYFA_BOYUTU }),
          ctx.prev,
        );
      }
      toast.error('İşlem başarısız oldu. Lütfen tekrar deneyin.');
    },
  });

  function handleSatirTikla(bildirim: BildirimOzetDto) {
    if (!bildirim.okunduAt) okunduMutation.mutate(bildirim.id);
    const url = resolveBildirimUrl(bildirim);
    if (url) router.push(url);
  }

  // ── Tür seçenekleri — yüklü veriden türetilir (backend'de sabit bir tur listesi yok) ──
  const turSecenekleri = React.useMemo(() => {
    const s = new Set(bildirimler.map((b) => b.tur));
    return Array.from(s).sort();
  }, [bildirimler]);

  // ── Filtre uygulanmış liste (client-side — bkz. dosya başı not) ─────────────
  const filtrelenmis = bildirimler.filter((b) => {
    if (turFlt !== 'hepsi' && b.tur !== turFlt) return false;
    if (onemFlt !== 'hepsi' && b.onem !== onemFlt) return false;
    if (okunmaFlt === 'okunmadi' && b.okunduAt) return false;
    if (okunmaFlt === 'okundu' && !b.okunduAt) return false;
    return true;
  });

  const okunmamisVar = bildirimler.some((b) => !b.okunduAt);

  // ── Hata durumu ──────────────────────────────────────────────────────────────
  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Bildirimler" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Bildirimler yüklenirken bir hata oluştu.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => void refetch()}
          >
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Bildirimler"
        aciklama="Hesabınıza gelen tüm sistem ve modül bildirimleri."
        aksiyon={
          okunmamisVar ? (
            <Button
              variant="secondary"
              size="md"
              onClick={() => tumunuOkunduMutation.mutate()}
              disabled={tumunuOkunduMutation.isPending}
            >
              <CheckCheck className="mr-1.5 h-4 w-4" />
              Tümünü okundu işaretle
            </Button>
          ) : undefined
        }
      />

      {/* Filtre çubuğu */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={turFlt} onValueChange={setTurFlt}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Tür" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hepsi">Tüm türler</SelectItem>
            {turSecenekleri.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={onemFlt}
          onValueChange={(v) => setOnemFlt(v as 'hepsi' | BildirimOnem)}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Önem" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hepsi">Tüm önemler</SelectItem>
            <SelectItem value="info">Bilgi</SelectItem>
            <SelectItem value="uyari">Uyarı</SelectItem>
            <SelectItem value="kritik">Kritik</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={okunmaFlt}
          onValueChange={(v) => setOkunmaFlt(v as OkunmaFiltre)}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Durum" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hepsi">Tüm durumlar</SelectItem>
            <SelectItem value="okunmadi">Okunmadı</SelectItem>
            <SelectItem value="okundu">Okundu</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Yükleme skeleton */}
      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-md" />
          ))}
        </div>
      )}

      {/* Boş durum */}
      {!isLoading && filtrelenmis.length === 0 && (
        <EmptyState
          ikon={BellRing}
          baslik="Henüz bildiriminiz yok"
          aciklama="Sistem veya modül olayları oluştukça burada listelenecek."
        />
      )}

      {/* Liste */}
      {!isLoading && filtrelenmis.length > 0 && (
        <div className="overflow-hidden rounded-md border border-core-border">
          {filtrelenmis.map((b) => {
            const renk = onemRengi(b.onem);
            const Ikon = ONEM_IKON[b.onem] ?? Info;
            const okunmadi = !b.okunduAt;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => handleSatirTikla(b)}
                className={cn(
                  'flex w-full items-start gap-3 border-b border-core-border bg-core-surface px-4 py-3 text-left transition-colors last:border-b-0',
                  'hover:bg-core-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 focus-visible:ring-inset',
                  okunmadi && 'bg-core-accent-soft/40',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                    renk.soft,
                    renk.text,
                  )}
                  aria-hidden
                >
                  <Ikon className="h-4 w-4" strokeWidth={2} />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        'truncate text-sm',
                        okunmadi ? 'font-semibold text-core-fg' : 'font-medium text-core-fg',
                      )}
                    >
                      {b.baslik}
                    </span>
                  </span>
                  {b.govde && (
                    <span className="mt-0.5 block truncate text-sm text-core-muted">
                      {b.govde}
                    </span>
                  )}
                </span>

                <span className="ml-2 flex shrink-0 flex-col items-end gap-1.5">
                  <span className="whitespace-nowrap text-xs text-core-muted">
                    {zamanFarkiStr(b.createdAt)}
                  </span>
                  {okunmadi ? (
                    <Badge variant="beklemede" dot>
                      Yeni
                    </Badge>
                  ) : (
                    <Badge variant="pasif" dot>
                      Okundu
                    </Badge>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Sayfalama — BACKEND.md §5.3 meta (page/limit/total/totalPages) */}
      {!isLoading && meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between px-1 text-sm text-core-muted">
          <span>
            {(meta.page - 1) * meta.limit + 1}–
            {Math.min(meta.page * meta.limit, meta.total)} / {meta.total} kayıt
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSayfa((p) => Math.max(1, p - 1))}
              disabled={sayfa <= 1}
              aria-label="Önceki sayfa"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2 font-mono text-xs tabular-nums">
              {meta.page} / {meta.totalPages}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSayfa((p) => Math.min(meta.totalPages, p + 1))}
              disabled={sayfa >= meta.totalPages}
              aria-label="Sonraki sayfa"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
