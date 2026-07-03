'use client';

/**
 * QR Menü — Ayarlar (/qr-menu/ayarlar) · FRONTEND.md §6.D
 * Erişim: qr.ayarlar.yonet
 * Misafir açılış animasyonu aç/kapat + tür seçimi (ACILIS_ANIMASYON_KATALOGU).
 * GET/PATCH /qr/ayarlar — tenant başına tek satır (qr_menu_ayarlari).
 */

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import { Check, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
} from '@/components/ui/form';

import { qrApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { cn } from '@/lib/utils';
import { ACILIS_ANIMASYON_KATALOGU } from '@/lib/qr-animasyonlari';

// ── Form şeması ──────────────────────────────────────────────────────────────

const ayarlarSchema = z.object({
  acilisAnimasyonuAktif: z.boolean(),
  acilisAnimasyonuTuru: z.string().min(1, 'Bir animasyon seçin'),
});

type AyarlarForm = z.infer<typeof ayarlarSchema>;

const defaultValues: AyarlarForm = {
  acilisAnimasyonuAktif: false,
  acilisAnimasyonuTuru: ACILIS_ANIMASYON_KATALOGU[0]?.anahtar ?? 'coffee-love',
};

interface QrAyarlar {
  acilisAnimasyonuAktif: boolean;
  acilisAnimasyonuTuru: string;
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function QrMenuAyarlarPage() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('qr.ayarlar.yonet');

  const form = useForm<AyarlarForm>({
    resolver: zodResolver(ayarlarSchema),
    defaultValues,
  });

  const {
    data: ayarlar,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.qr.ayarlar(),
    queryFn: () => qrApi.ayarlar.getir() as Promise<QrAyarlar>,
    enabled: canYonet,
  });

  useEffect(() => {
    if (ayarlar) form.reset(ayarlar);
  }, [ayarlar, form]);

  const guncelleMutation = useMutation({
    mutationFn: (body: AyarlarForm) => qrApi.ayarlar.guncelle(body),
    onSuccess: (guncel) => {
      queryClient.setQueryData(queryKeys.qr.ayarlar(), guncel);
      toast.success('Ayarlar kaydedildi');
    },
    onError: () => {
      toast.error('Ayarlar kaydedilemedi', {
        description: 'Lütfen tekrar deneyin.',
      });
    },
  });

  function onSubmit(values: AyarlarForm) {
    guncelleMutation.mutate(values);
  }

  const acilisAktif = form.watch('acilisAnimasyonuAktif');
  const seciliTur = form.watch('acilisAnimasyonuTuru');

  if (!canYonet) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Ayarlar" />
        <div className="rounded-md border border-core-border bg-core-surface p-6">
          <p className="text-sm text-core-muted">Bu sayfaya erişim yetkiniz yok.</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Ayarlar" />
        <Skeleton className="h-64 rounded-md" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Ayarlar" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Ayarlar yüklenirken bir hata oluştu.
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
        baslik="Ayarlar"
        aciklama="Misafir menüsünün genel davranışını yönetin."
      />

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">Açılış Animasyonu</CardTitle>
          <CardDescription className="text-sm">
            Misafir QR menüyü açtığında kısa bir karşılama animasyonu
            gösterilir. Her ziyarette oynar; misafir dokunarak veya
            &quot;Atla&quot;ya basarak geçebilir.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
              <FormField
                control={form.control}
                name="acilisAnimasyonuAktif"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-4">
                    <div>
                      <FormLabel className="text-sm font-medium text-core-fg">
                        Açılış animasyonu aktif
                      </FormLabel>
                      <p className="mt-0.5 text-xs text-core-muted">
                        Kapalıyken misafir doğrudan menüyü görür.
                      </p>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        aria-label="Açılış animasyonunu aç/kapat"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              {/* Animasyon seçimi — kart listesi + canlı önizleme */}
              <div
                className={cn(
                  'space-y-2 transition-opacity',
                  !acilisAktif && 'opacity-60',
                )}
              >
                <p className="text-sm font-medium text-core-fg">Animasyon seçimi</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {ACILIS_ANIMASYON_KATALOGU.map((tanim) => {
                    const secili = seciliTur === tanim.anahtar;
                    return (
                      <button
                        key={tanim.anahtar}
                        type="button"
                        aria-pressed={secili}
                        onClick={() =>
                          form.setValue('acilisAnimasyonuTuru', tanim.anahtar, {
                            shouldDirty: true,
                          })
                        }
                        className={cn(
                          'relative flex flex-col items-center gap-2 rounded-md border p-3 transition-colors',
                          'focus:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
                          secili
                            ? 'border-core-accent bg-core-accent-soft'
                            : 'border-core-border bg-core-surface hover:border-core-border-strong',
                        )}
                      >
                        {secili && (
                          <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-core-accent text-white">
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                        )}
                        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-md bg-core-surface-2">
                          <DotLottieReact
                            src={tanim.src}
                            autoplay
                            loop
                            className="h-full w-full"
                          />
                        </div>
                        <span className="flex items-center gap-1 text-xs font-medium text-core-fg">
                          <Sparkles className="h-3 w-3 text-core-muted" aria-hidden />
                          {tanim.ad}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" size="md" disabled={guncelleMutation.isPending}>
                  {guncelleMutation.isPending && <Spinner className="mr-1" />}
                  Kaydet
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
