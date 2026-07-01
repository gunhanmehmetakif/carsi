'use client';

/**
 * /admin/firmalar/yeni — Yeni firma oluştur (FRONTEND.md §6.B.3, §7.3).
 * Form: ad, slug (debounce canlı kontrol), logo yükleme önizleme, kullanıcı limiti.
 * Slug sonradan değişmez uyarısı + {slug}.kodbox.com.tr önizleme.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from '@/components/ui/form';

import { firmalarApi } from '@/lib/api/endpoints';
import { useAuthStore } from '@/lib/store';
import { queryKeys } from '@/lib/query/keys';
import { cn } from '@/lib/utils';

// ── Slug yardımcıları ─────────────────────────────────────────────────────────

function slugKilitleme(value: string): string {
  return value
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');
}

// ── Zod Şeması ────────────────────────────────────────────────────────────────

const yeniFirmaSchema = z.object({
  ad: z.string().min(2, 'Firma adı en az 2 karakter olmalı').max(100, 'En fazla 100 karakter'),
  slug: z
    .string()
    .min(2, 'Slug en az 2 karakter olmalı')
    .max(63, 'En fazla 63 karakter')
    .regex(/^[a-z0-9-]+$/, 'Yalnızca küçük harf, rakam ve tire kullanın')
    .regex(/^[a-z0-9]/, 'Slug harf veya rakamla başlamalı')
    .regex(/[a-z0-9]$/, 'Slug harf veya rakamla bitmeli'),
  kullaniciLimiti: z
    .coerce.number()
    .int('Tam sayı girin')
    .min(1, 'En az 1 kullanıcı')
    .max(500, 'En fazla 500 kullanıcı'),
});

type YeniFirmaForm = z.infer<typeof yeniFirmaSchema>;

// ── Logo yükleme (R2 public, FilesService.uploadPublic — qr-menu/urunler'deki
//    gorselYukle deseni örnek alınmıştır) ─────────────────────────────────────

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3001/api/v1';

async function logoYukle(firmaId: string, dosya: File): Promise<string> {
  const fd = new FormData();
  fd.append('logo', dosya);
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`${API_BASE}/firmalar/${firmaId}/logo`, {
    method: 'POST',
    body: fd,
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Logo yüklenemedi');
  const json = (await res.json()) as { data: { logoUrl: string } };
  return json.data.logoUrl;
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function YeniFirmaPage() {
  const router = useRouter();
  const qc = useQueryClient();

  const form = useForm<YeniFirmaForm>({
    resolver: zodResolver(yeniFirmaSchema) as Resolver<YeniFirmaForm>,
    defaultValues: { ad: '', slug: '', kullaniciLimiti: 5 },
  });

  // Logo dosyası ve önizlemesi
  const [logoFile, setLogoFile] = React.useState<File | null>(null);
  const [logoOnizleme, setLogoOnizleme] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Slug kontrol debounce
  const slugDeger = form.watch('slug');
  const [debouncedSlug, setDebouncedSlug] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedSlug(slugDeger), 400);
    return () => clearTimeout(t);
  }, [slugDeger]);

  const {
    data: slugKontrolData,
    isFetching: slugKontrolYukleniyor,
  } = useQuery({
    queryKey: queryKeys.slugKontrol(debouncedSlug),
    queryFn: () => firmalarApi.slugKontrol(debouncedSlug),
    enabled: debouncedSlug.length >= 2,
    retry: false,
  });

  const slugMevcut: boolean =
    !!slugKontrolData && (slugKontrolData as any)?.mevcut === true;
  const slugUygun: boolean =
    !!slugKontrolData &&
    (slugKontrolData as any)?.mevcut === false &&
    debouncedSlug.length >= 2;

  // Logo seçimi
  function logoSec(e: React.ChangeEvent<HTMLInputElement>) {
    const dosya = e.target.files?.[0];
    if (!dosya) return;
    if (dosya.size > 2 * 1024 * 1024) {
      toast.error('Logo en fazla 2 MB olabilir');
      return;
    }
    setLogoFile(dosya);
    const url = URL.createObjectURL(dosya);
    setLogoOnizleme(url);
  }

  function logoKaldir() {
    setLogoFile(null);
    if (logoOnizleme) URL.revokeObjectURL(logoOnizleme);
    setLogoOnizleme(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  // Firma oluştur mutation
  const olusturMutation = useMutation({
    mutationFn: async (values: YeniFirmaForm) => {
      const firma = await firmalarApi.olustur({
        ad: values.ad,
        slug: values.slug,
        kullaniciLimiti: values.kullaniciLimiti,
      });
      // Logo seçildiyse firma oluştuktan hemen sonra gerçekten R2'ye yükle;
      // yükleme başarısızsa mutasyon bütünüyle başarısız sayılır — sahte
      // başarı toast'ı YOK (FIX-LIST B3).
      if (logoFile) {
        const logoUrl = await logoYukle((firma as any).id, logoFile);
        return firmalarApi.guncelle((firma as any).id, { logoUrl } as any);
      }
      return firma;
    },
    onSuccess: (firma) => {
      toast.success('Firma oluşturuldu!');
      qc.invalidateQueries({ queryKey: queryKeys.firmalar() });
      router.push(`/admin/firmalar/${(firma as any).id}`);
    },
    onError: (err: Error) => {
      // Sunucudan gelen alan hataları
      const details = (err as any)?.details;
      if (details && typeof details === 'object') {
        Object.entries(details).forEach(([alan, mesaj]) => {
          form.setError(alan as keyof YeniFirmaForm, {
            message: String(mesaj),
          });
        });
      } else {
        toast.error('Firma oluşturulamadı', {
          description: err.message,
          duration: Infinity,
        });
      }
    },
  });

  function onSubmit(values: YeniFirmaForm) {
    if (slugMevcut) {
      form.setError('slug', { message: 'Bu slug zaten kullanımda' });
      return;
    }
    olusturMutation.mutate(values);
  }

  // Ad değişince slug öner
  const adDeger = form.watch('ad');
  const [slugDokunuldu, setSlugDokunuldu] = React.useState(false);
  React.useEffect(() => {
    if (!slugDokunuldu && adDeger) {
      form.setValue('slug', slugKilitleme(adDeger), { shouldValidate: false });
    }
  }, [adDeger, slugDokunuldu, form]);

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Yeni Firma"
        aciklama="Platforma yeni bir müşteri firması ekleyin."
      />

      <div className="mx-auto max-w-2xl">
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6 shadow-none">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">

              {/* Firma Adı */}
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Firma adı <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Örn: Köşe Kafe"
                        autoComplete="organization"
                        disabled={olusturMutation.isPending}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Slug */}
              <FormField
                control={form.control}
                name="slug"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Slug <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          {...field}
                          placeholder="kosekafe"
                          autoComplete="off"
                          disabled={olusturMutation.isPending}
                          onChange={(e) => {
                            setSlugDokunuldu(true);
                            field.onChange(slugKilitleme(e.target.value));
                          }}
                          className={cn(
                            'pr-8',
                            slugMevcut && 'border-core-danger bg-core-danger-soft',
                            slugUygun && 'border-core-success',
                          )}
                        />
                        <div className="absolute right-2 top-1/2 -translate-y-1/2">
                          {slugKontrolYukleniyor && debouncedSlug.length >= 2 ? (
                            <Loader2 className="h-4 w-4 animate-spin text-core-muted" />
                          ) : slugMevcut ? (
                            <AlertCircle className="h-4 w-4 text-core-danger" />
                          ) : slugUygun ? (
                            <CheckCircle2 className="h-4 w-4 text-core-success" />
                          ) : null}
                        </div>
                      </div>
                    </FormControl>

                    {/* Önizleme + uyarı */}
                    {field.value && (
                      <div className="flex flex-col gap-1 mt-1">
                        <p className="text-sm text-core-muted">
                          Misafir adresi:{' '}
                          <span className="font-mono font-medium text-core-fg">
                            {field.value}.kodbox.com.tr
                          </span>{' '}
                          {slugUygun && (
                            <span className="text-core-success">✓ uygun</span>
                          )}
                          {slugMevcut && (
                            <span className="text-core-danger">✗ kullanımda</span>
                          )}
                        </p>
                        <p className="flex items-center gap-1 text-xs text-core-warn">
                          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden />
                          Slug sonradan değiştirilemez (QR kodları buna bağlı).
                        </p>
                      </div>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Logo Yükleme */}
              <div className="flex flex-col gap-2">
                <Label>Logo</Label>
                <div className="flex items-center gap-4">
                  {logoOnizleme ? (
                    <div className="relative h-16 w-16 shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={logoOnizleme}
                        alt="Logo önizleme"
                        className="h-full w-full rounded-[var(--radius-sm)] object-contain border border-core-border bg-core-surface-2"
                      />
                      <button
                        type="button"
                        onClick={logoKaldir}
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-core-danger text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-core-accent"
                        aria-label="Logoyu kaldır"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed border-core-border bg-core-surface-2 text-core-muted">
                      <Upload className="h-6 w-6" />
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={olusturMutation.isPending}
                    >
                      {logoOnizleme ? 'Değiştir' : 'Logo yükle'}
                    </Button>
                    <p className="text-xs text-core-muted">PNG veya SVG, maks 2 MB</p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/svg+xml,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={logoSec}
                      tabIndex={-1}
                    />
                  </div>
                </div>
              </div>

              {/* Kullanıcı Limiti */}
              <FormField
                control={form.control}
                name="kullaniciLimiti"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Kullanıcı limiti <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        max={500}
                        {...field}
                        onChange={(e) =>
                          field.onChange(parseInt(e.target.value, 10) || 0)
                        }
                        className="max-w-32"
                        disabled={olusturMutation.isPending}
                      />
                    </FormControl>
                    <p className="text-xs text-core-muted">Önerilen: 2–10 kullanıcı</p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Aksiyon butonları */}
              <div className="flex items-center justify-end gap-3 border-t border-core-border pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => router.push('/admin/firmalar')}
                  disabled={olusturMutation.isPending}
                >
                  İptal
                </Button>
                <Button
                  type="submit"
                  size="md"
                  disabled={olusturMutation.isPending || slugMevcut || slugKontrolYukleniyor}
                >
                  {olusturMutation.isPending ? (
                    <>
                      <Spinner className="mr-2 h-4 w-4" />
                      Oluşturuluyor…
                    </>
                  ) : (
                    'Oluştur'
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </div>
      </div>
    </div>
  );
}
