'use client';

/**
 * Duyuru form sayfası — /duyurular/yeni (oluştur) | /duyurular/[id] (düzenle)
 * (FRONTEND.md §6.E.2).
 * Form: RHF + zod; başlık, içerik (textarea), durum (aktif/taslak).
 * Cap: olustur → duyuru.duyuru.olustur | düzenle → duyuru.duyuru.duzenle.
 */

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowLeft, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from '@/components/ui/form';
import { duyurularApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';

// ─── Şema ─────────────────────────────────────────────────────────────────────

const duyuruSchema = z.object({
  baslik: z
    .string()
    .min(2, 'Başlık en az 2 karakter olmalıdır')
    .max(200, 'Başlık en fazla 200 karakter olabilir'),
  icerik: z
    .string()
    .min(1, 'İçerik boş olamaz')
    .max(5000, 'İçerik en fazla 5000 karakter olabilir'),
  durum: z.enum(['aktif', 'taslak']),
});

type DuyuruFormValues = z.infer<typeof duyuruSchema>;

interface DuyuruDto {
  id: string;
  baslik: string;
  icerik: string;
  durum: 'aktif' | 'taslak';
}

// ─── Yükleme İskeleti ─────────────────────────────────────────────────────────

function FormSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 border-b border-core-border pb-4">
        <Skeleton className="h-9 w-16 rounded-[var(--radius-sm)]" />
        <Skeleton className="h-7 w-48" />
      </div>
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6 space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-full" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-32 w-full" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-9 w-48" />
        </div>
        <div className="flex justify-end gap-3 border-t border-core-border pt-4">
          <Skeleton className="h-9 w-20" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
    </div>
  );
}

// ─── Sayfa ────────────────────────────────────────────────────────────────────

export default function DuyuruFormPage() {
  const params = useParams<{ duyuruId: string }>();
  const duyuruId = params.duyuruId ?? '';
  const isYeni = duyuruId === 'yeni';
  const router = useRouter();
  const queryClient = useQueryClient();
  const ability = useAbility();

  const canOlustur = ability.can('duyuru.duyuru.olustur');
  const canDuzenle = ability.can('duyuru.duyuru.duzenle');
  const canSave = isYeni ? canOlustur : canDuzenle;

  // ── Mevcut duyuru yükleme (düzenleme modu) ────────────────────────────────────
  const {
    data: mevcut,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.duyuru(duyuruId),
    queryFn: async () => {
      const result = await duyurularApi.detay(duyuruId);
      return result as DuyuruDto;
    },
    enabled: !isYeni,
  });

  // ── Form kurulumu ──────────────────────────────────────────────────────────────
  const form = useForm<DuyuruFormValues>({
    resolver: zodResolver(duyuruSchema),
    defaultValues: {
      baslik: '',
      icerik: '',
      durum: 'taslak',
    },
  });

  // Düzenleme modunda form doldurma
  React.useEffect(() => {
    if (mevcut) {
      form.reset({
        baslik: mevcut.baslik,
        icerik: mevcut.icerik,
        durum: mevcut.durum,
      });
    }
  }, [mevcut, form]);

  // ── Oluştur mutasyonu ──────────────────────────────────────────────────────────
  const olusturMutation = useMutation({
    mutationFn: (body: DuyuruFormValues) => duyurularApi.olustur(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.duyurular() });
      toast.success('Duyuru oluşturuldu');
      router.push('/duyurular');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Duyuru oluşturulamadı';
      toast.error(msg, { duration: Infinity });
    },
  });

  // ── Güncelle mutasyonu ────────────────────────────────────────────────────────
  const guncelleMutation = useMutation({
    mutationFn: (body: DuyuruFormValues) =>
      duyurularApi.guncelle(duyuruId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.duyurular() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.duyuru(duyuruId) });
      toast.success('Duyuru güncellendi');
      router.push('/duyurular');
    },
    onError: (err: unknown) => {
      // Sunucu alan hatalarını forma eşle (FRONTEND.md §4.7)
      if (
        err &&
        typeof err === 'object' &&
        'details' in err &&
        typeof (err as { details?: unknown }).details === 'object'
      ) {
        const details = (err as { details: Record<string, string> }).details;
        for (const [field, message] of Object.entries(details)) {
          form.setError(field as keyof DuyuruFormValues, { message });
        }
        return;
      }
      const msg = err instanceof Error ? err.message : 'Duyuru güncellenemedi';
      toast.error(msg, { duration: Infinity });
    },
  });

  const isPending = olusturMutation.isPending || guncelleMutation.isPending;
  const isDisabled = isPending || (!isYeni && !canDuzenle);

  function handleSubmit(values: DuyuruFormValues) {
    if (isYeni) {
      olusturMutation.mutate(values);
    } else {
      guncelleMutation.mutate(values);
    }
  }

  // Yükleniyor (düzenleme modu)
  if (!isYeni && isLoading) {
    return <FormSkeleton />;
  }

  // Yüklenemedi (düzenleme modu) — form yerine dürüst hata kartı
  if (!isYeni && isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          baslik="Duyuruyu Düzenle"
          aksiyon={
            <Button variant="secondary" size="md" onClick={() => router.push('/duyurular')}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Geri
            </Button>
          }
        />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Duyuru yüklenemedi.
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
      {/* PageHeader */}
      <PageHeader
        baslik={isYeni ? 'Yeni Duyuru' : 'Duyuruyu Düzenle'}
        aksiyon={
          <Button
            variant="secondary"
            size="md"
            onClick={() => router.push('/duyurular')}
            disabled={isPending}
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Geri
          </Button>
        }
      />

      {/* Form kartı */}
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-5" noValidate>
            {/* Başlık */}
            <FormField
              control={form.control}
              name="baslik"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Başlık{' '}
                    <span className="text-core-danger" aria-hidden="true">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Duyuru başlığını girin"
                      disabled={isDisabled}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* İçerik (zengin/textarea — FRONTEND.md §6.E.2) */}
            <FormField
              control={form.control}
              name="icerik"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    İçerik{' '}
                    <span className="text-core-danger" aria-hidden="true">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    {/* Textarea — DESIGN §8.7 token'larına uyumlu */}
                    <textarea
                      rows={6}
                      placeholder="Duyuru içeriğini girin"
                      disabled={isDisabled}
                      className={[
                        'flex w-full rounded-[var(--radius-sm)] border bg-core-surface',
                        'px-3 py-2 text-sm text-core-fg placeholder:text-core-muted',
                        'focus:border-core-accent focus:outline-none focus:ring-2 focus:ring-core-accent/30',
                        'disabled:cursor-not-allowed disabled:opacity-45 resize-none',
                        form.formState.errors.icerik
                          ? 'border-core-danger bg-core-danger-soft/20 focus:border-core-danger focus:ring-core-danger/30'
                          : 'border-core-border',
                      ].join(' ')}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Durum */}
            <FormField
              control={form.control}
              name="durum"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Yayın Durumu</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}
                    disabled={isDisabled}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Durum seçin" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="taslak">Taslak</SelectItem>
                      <SelectItem value="aktif">Aktif (Yayında)</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Aksiyon footer */}
            <div className="flex items-center justify-end gap-3 border-t border-core-border pt-4">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => router.push('/duyurular')}
                disabled={isPending}
              >
                Vazgeç
              </Button>
              {canSave && (
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isPending}
                >
                  {isPending ? (
                    'Kaydediliyor…'
                  ) : (
                    <>
                      <Save className="mr-1.5 h-4 w-4" />
                      Kaydet
                    </>
                  )}
                </Button>
              )}
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}
