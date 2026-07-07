'use client';

/**
 * QR Menü — Garson Çağrı (/qr-menu/garson-cagri) · FRONTEND.md §6.D.5
 * Erişim: İç-özellik entitlement qr.garson_cagri.* (yoksa sayfa erişim engeli).
 * Canlı çağrı listesi. Ses/toast artık sayfa-bağımsız (FRONTEND.md §4.11) —
 * `NotificationProvider` bunu `notification.yeni` üzerinden uygulama-geneli
 * yapar. Bu sayfanın kendi `useRealtime('qr.garson_cagri.yeni', …)` aboneliği
 * YALNIZ listeyi optimistik güncellemek + badge saymak için bir süre daha
 * korunur (deprecate-then-delete — bkz. PRD Faz B).
 * "İlgilenildi" → qrApi.garsonCagri.ilgilenildi → tüm çalışanlarda realtime güncellenir.
 */

import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { tr } from 'date-fns/locale';
import {
  Bell,
  CheckCircle2,
  BellOff,
  ShieldAlert,
  Settings,
  Lock,
  Play,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { qrApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtime } from '@/lib/realtime';
import { cn } from '@/lib/utils';
import {
  getNotificationSoundPlayer,
  SOUND_LABELS,
  type SoundKey,
} from '@/lib/notifications/sounds';
import { masaAnonsuSoyle, sesVarMi } from '@/lib/notifications/konusma';

// ── Garson ses ayarları tipleri (GET/PATCH /qr/garson-cagri/ses-ayarlari) ────

interface GarsonSesAyarlari {
  firma: {
    sesliAnonsIzin: boolean;
    bildirimSesiIzin: boolean;
    bildirimSesiTuru: SoundKey;
  };
  kullanici: {
    sesliAnons: boolean | null;
    bildirimSesi: boolean | null;
    bildirimSesiTuru: SoundKey | null;
  };
  etkin: {
    anons: boolean;
    can: boolean;
    sesTuru: SoundKey;
  };
}

interface GarsonSesTercihiPatch {
  sesliAnons?: boolean | null;
  bildirimSesi?: boolean | null;
  bildirimSesiTuru?: SoundKey | null;
}

/** Select'te "firma varsayılanını kullan" seçeneği için sentinel (Radix Select null değeri desteklemez). */
const FIRMA_VARSAYILANI = '__firma_varsayilani__';

// ── Tipler ───────────────────────────────────────────────────────────────────

interface GarsonCagri {
  id: string;
  masaAd: string;
  masaKodu?: string;
  durum: 'yeni' | 'ilgilenildi';
  created_at: string;
}

// ── Süre yardımcısı ──────────────────────────────────────────────────────────

function zamanFarkiStr(tarih: string): string {
  try {
    return formatDistanceToNow(new Date(tarih), {
      addSuffix: true,
      locale: tr,
    });
  } catch {
    return tarih;
  }
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function GarsonCagriPage() {
  const ability = useAbility();
  const queryClient = useQueryClient();

  // Yeni çağrı badge sayacı (query invalidate sonrası sıfırlanır)
  const [yeniBadge, setYeniBadge] = useState(0);

  // Zaman görüntüsünü 30 saniyede bir tazele
  const [, forceUpdate] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => {
    timerRef.current = setInterval(() => forceUpdate((n) => n + 1), 30_000);
    return () => clearInterval(timerRef.current);
  }, []);

  // ── Yetki kontrolü ────────────────────────────────────────────────────────

  // İç-özellik: qr.garson_cagri.* (entitlement + grant gerekli)
  // NOT: Bu değer render'lar arasında değişebildiği için (yetki store'dan
  // gecikmeli gelebilir), erken `return` YAPILMAZ — aşağıdaki tüm hook'lar
  // koşulsuz çağrılmalı (Rules of Hooks). Yetki reddi render aşamasında,
  // hook'lardan SONRA ele alınır.
  const canYonet = ability.can('qr.garson_cagri.yonet');

  // ── Sorgu ─────────────────────────────────────────────────────────────────

  const {
    data: cagrilar,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.qr.garsonCagri(),
    queryFn: async () => {
      // Backend `masa: { ad, masaKodu }` iç içe + `createdAt` döner;
      // sayfa düz alanlar bekliyor (realtime `setQueryData` ile tutarlı olsun diye).
      const raw = (await qrApi.garsonCagri.liste()) as any[];
      return raw.map((c) => ({
        id: c.id,
        masaAd: c.masa?.ad ?? c.masaAd ?? 'Masa',
        masaKodu: c.masa?.masaKodu ?? c.masaKodu,
        durum: c.durum,
        created_at: c.createdAt ?? c.created_at,
      })) as GarsonCagri[];
    },
    enabled: canYonet,
    refetchInterval: 60_000, // arka plan tazeleme (fallback)
  });

  // ── Realtime ──────────────────────────────────────────────────────────────

  useRealtime('qr.garson_cagri.yeni', (payload: unknown) => {
    // Ses + toast artık burada değil — NotificationProvider `notification.yeni`
    // üzerinden uygulama-geneli çalar/gösterir (FRONTEND.md §4.11). Bu abonelik
    // yalnız listeyi optimistik güncellemek + badge saymak için korunur.

    // Backend payload'ı `{ cagriId, masaAd, masaKodu, olusturulduAt }` şeklinde
    // gönderir (bkz. qr-menu.service.ts publicGarsonCagir) — `id`/`created_at`
    // değil. İkisini de kabul et ki alan adı değişse bile kırılmasın.
    const yeni = payload as Record<string, unknown>;
    const yeniId = (yeni.cagriId ?? yeni.id) as string | undefined;
    const yeniMasaAd = (yeni.masaAd as string | undefined) ?? 'Masa';
    const yeniOlusturulduAt =
      (yeni.olusturulduAt as string | undefined) ??
      (yeni.created_at as string | undefined);

    // Cache'i optimistik güncelle — yeni çağrıyı listeye ekle
    queryClient.setQueryData<GarsonCagri[]>(
      queryKeys.qr.garsonCagri(),
      (old) => {
        if (!yeniId) return old;
        const tamCagri: GarsonCagri = {
          id: yeniId,
          masaAd: yeniMasaAd,
          masaKodu: yeni.masaKodu as string | undefined,
          durum: 'yeni',
          created_at: yeniOlusturulduAt ?? new Date().toISOString(),
        };
        return [tamCagri, ...(old ?? [])];
      },
    );

    setYeniBadge((prev) => prev + 1);
  });

  useRealtime('qr.garson_cagri.guncellendi', () => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.qr.garsonCagri(),
    });
  });

  // ── Mutasyon: ilgilenildi ─────────────────────────────────────────────────

  const ilgilenildiMutation = useMutation({
    mutationFn: (id: string) => qrApi.garsonCagri.ilgilenildi(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.garsonCagri() });
      const prev = queryClient.getQueryData<GarsonCagri[]>(
        queryKeys.qr.garsonCagri(),
      );
      queryClient.setQueryData<GarsonCagri[]>(
        queryKeys.qr.garsonCagri(),
        (old) =>
          (old ?? []).map((c) =>
            c.id === id ? { ...c, durum: 'ilgilenildi' as const } : c,
          ),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(queryKeys.qr.garsonCagri(), ctx.prev);
      }
      toast.error('İşlem başarısız oldu. Lütfen tekrar deneyin.');
    },
    onSuccess: () => {
      toast.success('İlgilenildi olarak işaretlendi');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.qr.garsonCagri(),
      });
    },
  });

  // Badge temizle (sayfaya gelince)
  useEffect(() => {
    setYeniBadge(0);
  }, []);

  // ── Yetki reddi ──────────────────────────────────────────────────────────────
  // Tüm hook'lardan SONRA — Rules of Hooks ihlali (React #310) yaratmaz.

  if (!canYonet) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Garson Çağrı" />
        <EmptyState
          ikon={ShieldAlert}
          baslik="Bu özellik etkin değil"
          aciklama="Garson çağırma özelliğine erişmek için gerekli entitlement veya yetki tanımlanmamış. Lütfen yöneticinizle iletişime geçin."
        />
      </div>
    );
  }

  // ── Hata durumu ──────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Garson Çağrı" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Çağrılar yüklenirken bir hata oluştu.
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

  // Aktif (yeni) çağrılar
  const yeniCagrilar = (cagrilar ?? []).filter((c) => c.durum === 'yeni');
  const ilgilenildiCagrilar = (cagrilar ?? []).filter(
    (c) => c.durum === 'ilgilenildi',
  );

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Garson Çağrı"
        aciklama="Masalardan gelen çağrıları canlı takip edin."
        aksiyon={
          <div className="flex items-center gap-2">
            {/* Canlı bağlantı göstergesi */}
            <span className="flex items-center gap-1.5 text-xs text-core-muted">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-core-success" />
              Canlı
            </span>
            {/* Yeni çağrı badge */}
            {yeniBadge > 0 && (
              <Badge variant="donduruldu">
                <Bell className="h-3 w-3" />
                {yeniBadge} yeni
              </Badge>
            )}
            {/* Ses ayarları — hesap bazlı (bkz. GarsonSesAyarlariPaneli) */}
            <GarsonSesAyarlariPaneli />
          </div>
        }
      />

      {/* Yükleme skeleton */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[72px] rounded-md" />
          ))}
        </div>
      )}

      {/* Tamamen boş durum */}
      {!isLoading && (cagrilar ?? []).length === 0 && (
        <EmptyState
          ikon={BellOff}
          baslik="Aktif çağrı yok"
          aciklama="Misafirler garson çağırdığında burada görünecek."
        />
      )}

      {/* Aktif çağrılar */}
      {!isLoading && yeniCagrilar.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-core-muted">
            Bekleyen Çağrılar ({yeniCagrilar.length})
          </h2>
          <div className="space-y-2">
            {yeniCagrilar.map((cagri) => (
              <CagriKarti
                key={cagri.id}
                cagri={cagri}
                isPending={
                  ilgilenildiMutation.isPending &&
                  ilgilenildiMutation.variables === cagri.id
                }
                onIlgilenildi={() => ilgilenildiMutation.mutate(cagri.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* İlgilenilmiş çağrılar */}
      {!isLoading && ilgilenildiCagrilar.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-core-muted">
            İlgilenildi ({ilgilenildiCagrilar.length})
          </h2>
          <div className="space-y-2">
            {ilgilenildiCagrilar.map((cagri) => (
              <CagriKarti
                key={cagri.id}
                cagri={cagri}
                isPending={false}
                onIlgilenildi={() => {}}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ── Alt bileşen: Çağrı kartı ─────────────────────────────────────────────────

interface CagriKartiProps {
  cagri: GarsonCagri;
  isPending: boolean;
  onIlgilenildi: () => void;
}

function CagriKarti({ cagri, isPending, onIlgilenildi }: CagriKartiProps) {
  const yeni = cagri.durum === 'yeni';

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 rounded-md border p-4 transition-colors',
        yeni
          ? 'border-core-warn/30 bg-core-warn-soft'
          : 'border-core-border bg-core-surface',
      )}
    >
      <div className="flex items-center gap-3">
        {/* İkon */}
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
            yeni
              ? 'bg-core-warn/20 text-core-warn'
              : 'bg-core-success-soft text-core-success',
          )}
        >
          {yeni ? (
            <Bell className="h-5 w-5" strokeWidth={2} />
          ) : (
            <CheckCircle2 className="h-5 w-5" strokeWidth={2} />
          )}
        </div>

        {/* Bilgi */}
        <div>
          <p className="text-sm font-semibold text-core-fg">{cagri.masaAd}</p>
          <p className="text-xs text-core-muted">
            {zamanFarkiStr(cagri.created_at)}
          </p>
        </div>
      </div>

      {/* Sağ taraf */}
      <div className="flex shrink-0 items-center gap-3">
        {yeni ? (
          <>
            <Badge variant="beklemede" dot>
              Yeni
            </Badge>
            <Button
              variant="primary"
              size="sm"
              className="min-h-[44px] min-w-[110px]"
              onClick={onIlgilenildi}
              disabled={isPending}
            >
              {isPending ? (
                <Spinner className="mr-1" />
              ) : (
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
              )}
              İlgilenildi
            </Button>
          </>
        ) : (
          <Badge variant="aktif" dot>
            İlgilenildi
          </Badge>
        )}
      </div>
    </div>
  );
}

// ── Ses ayarları paneli — hesap bazlı (2. katman), firma izinlerine tabi ─────

function GarsonSesAyarlariPaneli() {
  const queryClient = useQueryClient();
  const [acik, setAcik] = useState(false);
  const cihazdaTurkceSesVar = sesVarMi();

  const { data: ayarlar, isLoading } = useQuery({
    queryKey: queryKeys.qr.garsonSesAyarlari(),
    queryFn: () =>
      qrApi.garsonCagri.sesAyarlari() as Promise<GarsonSesAyarlari>,
    staleTime: 60 * 1000,
  });

  const guncelleMutation = useMutation({
    mutationFn: (patch: GarsonSesTercihiPatch) =>
      qrApi.garsonCagri.sesTercihiGuncelle(patch) as Promise<GarsonSesAyarlari>,
    onSuccess: (guncel) => {
      queryClient.setQueryData(queryKeys.qr.garsonSesAyarlari(), guncel);
    },
    onError: () => {
      toast.error('Ayar kaydedilemedi', { description: 'Lütfen tekrar deneyin.' });
    },
  });

  if (isLoading || !ayarlar) {
    return (
      <Button variant="ghost" size="sm" disabled aria-label="Ses ayarları">
        <Settings className="h-4 w-4" />
      </Button>
    );
  }

  const { firma, kullanici } = ayarlar;
  const anonsKilitli = !firma.sesliAnonsIzin;
  const canKilitli = !firma.bildirimSesiIzin;
  const seciliSesTuru = kullanici.bildirimSesiTuru ?? FIRMA_VARSAYILANI;

  return (
    <Dialog open={acik} onOpenChange={setAcik}>
      <Button
        variant="ghost"
        size="sm"
        aria-label="Ses ayarları"
        onClick={() => setAcik(true)}
      >
        <Settings className="h-4 w-4" />
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ses Ayarları</DialogTitle>
          <DialogDescription>
            Bu ayarlar hesabınıza kayıtlıdır — hangi cihazdan giriş yaparsanız
            yapın sizinle gelir.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Sesli masa anonsu */}
          <div className="flex items-start justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-4">
            <div className="space-y-1">
              <Label className="flex items-center gap-1.5">
                Sesli masa anonsu
                {anonsKilitli && <Lock className="h-3.5 w-3.5 text-core-muted" />}
              </Label>
              {anonsKilitli ? (
                <p className="text-xs text-core-muted">
                  Firma tarafından kapatıldı.
                </p>
              ) : (
                <p className="text-xs text-core-muted">
                  Bildirim sesinden sonra &quot;Masa X garson çağırıyor&quot; diye
                  seslendirir.
                </p>
              )}
              {!cihazdaTurkceSesVar && !anonsKilitli && (
                <Badge variant="beklemede" className="mt-1">
                  Bu cihazda Türkçe ses bulunamadı
                </Badge>
              )}
            </div>
            <Switch
              checked={!anonsKilitli && (kullanici.sesliAnons ?? false)}
              disabled={anonsKilitli || guncelleMutation.isPending}
              onCheckedChange={(checked) =>
                guncelleMutation.mutate({ sesliAnons: checked })
              }
              aria-label="Sesli masa anonsunu aç/kapat"
            />
          </div>

          {/* Anonsu dene */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={anonsKilitli || !cihazdaTurkceSesVar}
            onClick={() => masaAnonsuSoyle('Masa 5 garson çağırıyor')}
          >
            <Play className="mr-1.5 h-4 w-4" />
            Anonsu dene
          </Button>

          {/* Bildirim sesi aç/kapa */}
          <div className="flex items-start justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-4">
            <div className="space-y-1">
              <Label className="flex items-center gap-1.5">
                Bildirim sesi
                {canKilitli && <Lock className="h-3.5 w-3.5 text-core-muted" />}
              </Label>
              {canKilitli ? (
                <p className="text-xs text-core-muted">
                  Firma tarafından kapatıldı.
                </p>
              ) : (
                <p className="text-xs text-core-muted">
                  Yeni garson çağrısında çan sesi çalar.
                </p>
              )}
            </div>
            <Switch
              checked={!canKilitli && (kullanici.bildirimSesi ?? true)}
              disabled={canKilitli || guncelleMutation.isPending}
              onCheckedChange={(checked) =>
                guncelleMutation.mutate({ bildirimSesi: checked })
              }
              aria-label="Bildirim sesini aç/kapat"
            />
          </div>

          {/* Bildirim sesi türü */}
          <div className="space-y-2">
            <Label>Bildirim sesi türü</Label>
            <div className="flex items-center gap-2">
              <Select
                value={seciliSesTuru}
                onValueChange={(deger) =>
                  guncelleMutation.mutate({
                    bildirimSesiTuru:
                      deger === FIRMA_VARSAYILANI ? null : (deger as SoundKey),
                  })
                }
              >
                <SelectTrigger className="flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={FIRMA_VARSAYILANI}>
                    Firma varsayılanı ({SOUND_LABELS[firma.bildirimSesiTuru]})
                  </SelectItem>
                  {(Object.keys(SOUND_LABELS) as SoundKey[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {SOUND_LABELS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Sesi dinle"
                onClick={() =>
                  getNotificationSoundPlayer().play(
                    seciliSesTuru === FIRMA_VARSAYILANI
                      ? firma.bildirimSesiTuru
                      : (seciliSesTuru as SoundKey),
                  )
                }
              >
                <Volume2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
