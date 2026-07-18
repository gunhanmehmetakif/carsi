'use client';

/**
 * /admin/firmalar/[firmaId] — Firma detay (Genel sekmesi) (FRONTEND.md §6.B.4).
 * Özet kartlar (kullanıcı n/limit, aktif modüller, son olaylar).
 * Aksiyonlar: Dondur, Firmayı sil (TwoFADialog).
 */

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Snowflake, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { StatCard } from '@/components/core/StatCard';
import {
  TwoFADialog,
  type TwoFADialogConfirmPayload,
} from '@/components/core/TwoFADialog';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

import { firmalarApi, auditLogApi, meApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';

// ── Tipler ───────────────────────────────────────────────────────────────────

interface FirmaDetay {
  id: string;
  ad: string;
  slug: string;
  logoUrl?: string | null;
  durum: string;
  kullaniciLimiti: number;
  aktifKullaniciSayisi: number;
  modulSayisi: number;
  createdAt: string;
}

interface AuditOlay {
  id: string;
  action: string;
  actorAd?: string;
  createdAt: string;
  resourceType?: string;
}

function tarihBicimle(iso: string | undefined | null): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function FirmaDetayPage() {
  const { firmaId } = useParams<{ firmaId: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const [silDialog, setSilDialog] = React.useState(false);
  const [dondurDialog, setDondurDialog] = React.useState(false);

  const {
    data: firma,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.firma(firmaId),
    queryFn: () => firmalarApi.detay(firmaId),
    enabled: !!firmaId,
  });

  // Yıkıcı işlem (firma sil, TwoFADialog) açılmadan önce kendi 2FA durumu kontrol edilir.
  const { data: me } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => meApi.get(),
  });

  function silDialogAc() {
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
    setSilDialog(true);
  }

  const firmaData = firma as FirmaDetay | undefined;

  const { data: auditData, isLoading: auditYukleniyor } = useQuery({
    queryKey: queryKeys.auditLog({ firmaId, limit: 5 }),
    queryFn: () => auditLogApi.liste({ firmaId, limit: 5 } as any),
    enabled: !!firmaId,
  });
  const sonOlaylar: AuditOlay[] = ((auditData as any)?.items ?? []) as AuditOlay[];

  const silMutation = useMutation({
    mutationFn: (payload: TwoFADialogConfirmPayload) =>
      firmalarApi.sil(firmaId, payload),
    onSuccess: () => {
      toast.success('Firma silindi', { description: '30 gün çöp kutusunda bekleyecek.' });
      qc.invalidateQueries({ queryKey: queryKeys.firmalar() });
      router.push('/admin/firmalar');
    },
    onError: (err: Error) => {
      toast.error('Firma silinemedi', { description: err.message, duration: Infinity });
    },
  });

  const dondurMutation = useMutation({
    mutationFn: () =>
      firmalarApi.guncelle(firmaId, { durum: 'donduruldu' } as any),
    onSuccess: () => {
      toast.success('Firma donduruldu.');
      qc.invalidateQueries({ queryKey: queryKeys.firma(firmaId) });
      setDondurDialog(false);
    },
    onError: (err: Error) => {
      toast.error('Dondurma başarısız', { description: err.message, duration: Infinity });
    },
  });

  if (isError) {
    return (
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-8 text-center">
        <p className="text-sm text-core-muted">Firma bilgileri yüklenirken hata oluştu.</p>
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-[var(--radius-md)]" />
          ))}
        </div>
        <Skeleton className="h-48 rounded-[var(--radius-md)]" />
      </div>
    );
  }

  if (!firmaData) return null;

  return (
    <div className="space-y-6">
      {/* Özet Stat Kartları */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          etiket="Kullanıcı"
          deger={`${firmaData.aktifKullaniciSayisi}/${firmaData.kullaniciLimiti}`}
          trendAciklama="Aktif kullanıcı / limit"
        />
        <StatCard
          etiket="Aktif Modül"
          deger={String(firmaData.modulSayisi ?? 0)}
          trendAciklama="Entitlement açık modül"
        />
        <StatCard
          etiket="Oluşturma"
          deger={firmaData.createdAt ? tarihBicimle(firmaData.createdAt).split(' ').slice(0, 2).join(' ') : '-'}
          trendAciklama={firmaData.createdAt ? tarihBicimle(firmaData.createdAt) : '-'}
        />
      </div>

      {/* Son Olaylar */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Son Olaylar</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {auditYukleniyor ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="ml-auto h-4 w-24" />
                </div>
              ))}
            </div>
          ) : sonOlaylar.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-core-muted">
              Henüz kayıtlı olay yok.
            </p>
          ) : (
            <ul className="divide-y divide-core-border">
              {sonOlaylar.map((olay) => (
                <li key={olay.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <Badge variant="pasif" className="shrink-0 text-xs">
                    {olay.resourceType ?? 'sistem'}
                  </Badge>
                  <span className="flex-1 text-core-fg truncate">{olay.action}</span>
                  <span className="shrink-0 text-xs text-core-muted tabular-nums">
                    {tarihBicimle(olay.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Tehlikeli Bölge */}
      <div className="rounded-[var(--radius-md)] border border-core-danger/30 bg-core-danger-soft/30 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-core-danger">Tehlikeli Bölge</h3>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {firmaData.durum !== 'donduruldu' && (
            <div className="flex-1">
              <p className="text-sm text-core-fg font-medium">Firmayı Dondur</p>
              <p className="text-xs text-core-muted">
                Firma salt-okunur olur; kullanıcılar giriş yapamaz.
              </p>
            </div>
          )}
          <div className="flex gap-2">
            {firmaData.durum !== 'donduruldu' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDondurDialog(true)}
                className="border-core-danger/30 text-core-danger hover:bg-core-danger-soft"
              >
                <Snowflake className="mr-1.5 h-3.5 w-3.5" />
                Dondur
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              onClick={silDialogAc}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Firmayı sil
            </Button>
          </div>
        </div>
      </div>

      {/* Dondurma onay */}
      <ConfirmDialog
        open={dondurDialog}
        onOpenChange={setDondurDialog}
        baslik={`"${firmaData.ad}" firmasını dondur?`}
        aciklama="Firma salt-okunur olur. Kullanıcılar giriş yapamaz, veri korunur."
        onayButonu="Dondur"
        yikici
        islem={dondurMutation.isPending}
        onConfirm={async () => { await dondurMutation.mutateAsync(); }}
      />

      {/* Silme 2FA */}
      <TwoFADialog
        open={silDialog}
        onOpenChange={setSilDialog}
        baslik={`"${firmaData.ad}" firmasını sil`}
        aciklama="Bu işlem geri alınamaz (30 gün çöp kutusu). Tüm firma verisi silinecektir."
        onayAdi={firmaData.ad}
        onayButonu="Sil"
        islem={silMutation.isPending}
        onConfirm={async (payload) => { await silMutation.mutateAsync(payload); }}
      />
    </div>
  );
}
