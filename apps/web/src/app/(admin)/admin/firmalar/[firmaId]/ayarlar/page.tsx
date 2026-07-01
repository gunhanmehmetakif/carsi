'use client';

/**
 * /admin/firmalar/[firmaId]/ayarlar — Firma ayarları (FRONTEND.md §6.B.7).
 * Ad/logo/limit düzenle; slug salt-okunur.
 * "Tehlikeli bölge": Firmayı sil (TwoFADialog, ad-yazma + TOTP).
 */

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Upload, X, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { PageHeader } from '@/components/core/PageHeader';
import { TwoFADialog } from '@/components/core/TwoFADialog';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from '@/components/ui/form';

import { firmalarApi, meApi } from '@/lib/api/endpoints';
import { useAuthStore } from '@/lib/store';
import { queryKeys } from '@/lib/query/keys';

// ── Tipler ───────────────────────────────────────────────────────────────────

interface FirmaDetay {
  id: string;
  ad: string;
  slug: string;
  logoUrl?: string | null;
  kullaniciLimiti: number;
  durum: 'aktif' | 'donduruldu' | 'pasif';
}

// ── Form Şeması ───────────────────────────────────────────────────────────────

const ayarlarSchema = z.object({
  ad: z
    .string()
    .min(2, 'Firma adı en az 2 karakter olmalı')
    .max(100, 'En fazla 100 karakter'),
  kullaniciLimiti: z
    .coerce.number()
    .int('Tam sayı girin')
    .min(1, 'En az 1 kullanıcı')
    .max(500, 'En fazla 500 kullanıcı'),
});

type AyarlarForm = z.infer<typeof ayarlarSchema>;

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

export default function FirmaAyarlarPage() {
  const { firmaId } = useParams<{ firmaId: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const [silDialog, setSilDialog] = React.useState(false);
  const [logoFile, setLogoFile] = React.useState<File | null>(null);
  const [logoOnizleme, setLogoOnizleme] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // ── Veri sorgusu ──────────────────────────────────────────────────────────

  const {
    data: firmaData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.firma(firmaId),
    queryFn: () => firmalarApi.detay(firmaId),
    enabled: !!firmaId,
  });

  const firma = firmaData as FirmaDetay | undefined;

  // ── Form ──────────────────────────────────────────────────────────────────

  const form = useForm<AyarlarForm>({
    resolver: zodResolver(ayarlarSchema) as Resolver<AyarlarForm>,
    defaultValues: { ad: '', kullaniciLimiti: 5 },
  });

  // Firma verisi gelince formu doldur
  React.useEffect(() => {
    if (firma) {
      form.reset({
        ad: firma.ad,
        kullaniciLimiti: firma.kullaniciLimiti,
      });
      // Mevcut logo
      if (firma.logoUrl) {
        setLogoOnizleme(firma.logoUrl);
      }
    }
  }, [firma, form]);

  // ── Logo ──────────────────────────────────────────────────────────────────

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
    if (logoOnizleme?.startsWith('blob:')) {
      URL.revokeObjectURL(logoOnizleme);
    }
    setLogoOnizleme(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  // ── Güncelleme ────────────────────────────────────────────────────────────

  const guncellemeMutation = useMutation({
    mutationFn: async (values: AyarlarForm) => {
      // Logo seçildiyse önce gerçekten R2'ye yükle; başarısızsa mutasyon
      // bütünüyle başarısız sayılır (yükleme olmadan sahte başarı YOK).
      let logoUrl: string | undefined;
      if (logoFile) {
        logoUrl = await logoYukle(firmaId, logoFile);
      }
      return firmalarApi.guncelle(firmaId, {
        ad: values.ad,
        kullaniciLimiti: values.kullaniciLimiti,
        ...(logoUrl ? { logoUrl } : {}),
      } as any);
    },
    onSuccess: () => {
      toast.success('Firma ayarları güncellendi');
      qc.invalidateQueries({ queryKey: queryKeys.firma(firmaId) });
      qc.invalidateQueries({ queryKey: queryKeys.firmalar() });
      setLogoFile(null);
    },
    onError: (err: Error) => {
      const details = (err as any)?.details;
      if (details && typeof details === 'object') {
        Object.entries(details).forEach(([alan, mesaj]) => {
          form.setError(alan as keyof AyarlarForm, { message: String(mesaj) });
        });
      } else {
        toast.error('Güncelleme başarısız', {
          description: err.message,
          duration: Infinity,
        });
      }
    },
  });

  // ── Silme ─────────────────────────────────────────────────────────────────

  const silMutation = useMutation({
    mutationFn: (payload: { onayAdi: string; totpKodu: string }) =>
      firmalarApi.sil(firmaId, payload),
    onSuccess: () => {
      toast.success('Firma silindi', {
        description: '30 gün çöp kutusunda bekleyecek.',
      });
      qc.invalidateQueries({ queryKey: queryKeys.firmalar() });
      router.push('/admin/firmalar');
    },
    onError: (err: Error) => {
      toast.error('Firma silinemedi', {
        description: err.message,
        duration: Infinity,
      });
    },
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

  // ── Yükleme / Hata ────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-8 text-center">
        <p className="text-sm text-core-muted">
          Firma bilgileri yüklenirken hata oluştu.
        </p>
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6 max-w-2xl mx-auto">
        <Skeleton className="h-8 w-48" />
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6 space-y-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 rounded-[var(--radius-sm)]" />
          ))}
        </div>
      </div>
    );
  }

  if (!firma) return null;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Ayarlar"
        aciklama="Firma bilgilerini ve limitlerini düzenleyin."
      />

      <div className="mx-auto max-w-2xl space-y-8">
        {/* Firma bilgileri formu */}
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6">
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((v) => guncellemeMutation.mutate(v))}
              className="space-y-6"
            >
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
                        disabled={guncellemeMutation.isPending}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Slug — salt-okunur */}
              <div className="flex flex-col gap-2">
                <Label className="text-sm font-medium text-core-fg">
                  Slug
                  <span className="ml-2 text-xs font-normal text-core-muted">
                    (değiştirilemez)
                  </span>
                </Label>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                  <Input
                    value={firma.slug}
                    readOnly
                    disabled
                    className="bg-core-surface-2 font-mono text-core-muted sm:flex-1"
                    aria-readonly
                  />
                  <span className="shrink-0 text-sm text-core-muted font-mono">
                    .kodbox.com.tr
                  </span>
                </div>
                <p className="flex items-center gap-1 text-xs text-core-muted">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden />
                  Slug QR kodlarına bağlı olduğundan sonradan değiştirilemez.
                </p>
              </div>

              {/* Logo */}
              <div className="flex flex-col gap-2">
                <Label>Logo</Label>
                <div className="flex items-center gap-4">
                  {logoOnizleme ? (
                    <div className="relative h-16 w-16 shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={logoOnizleme}
                        alt="Firma logosu önizleme"
                        className="h-full w-full rounded-[var(--radius-sm)] object-contain border border-core-border bg-core-surface-2"
                      />
                      <button
                        type="button"
                        onClick={logoKaldir}
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-core-danger text-white hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-core-accent"
                        aria-label="Logoyu kaldır"
                        disabled={guncellemeMutation.isPending}
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </div>
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed border-core-border bg-core-surface-2 text-core-muted">
                      <Upload className="h-6 w-6" aria-hidden />
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={guncellemeMutation.isPending}
                    >
                      {logoOnizleme ? 'Değiştir' : 'Logo yükle'}
                    </Button>
                    <p className="text-xs text-core-muted">PNG, SVG veya JPEG · maks 2 MB</p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/svg+xml,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={logoSec}
                      tabIndex={-1}
                      aria-label="Logo dosyası seç"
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
                        className="max-w-[8rem]"
                        disabled={guncellemeMutation.isPending}
                      />
                    </FormControl>
                    <p className="text-xs text-core-muted">
                      Aktif (silinmemiş) kullanıcı sayısı bu değeri aşamaz.
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Footer */}
              <div className="flex justify-end border-t border-core-border pt-4">
                <Button
                  type="submit"
                  size="md"
                  disabled={guncellemeMutation.isPending}
                >
                  {guncellemeMutation.isPending ? (
                    <>
                      <Spinner className="mr-2 h-4 w-4" />
                      Kaydediliyor…
                    </>
                  ) : (
                    'Kaydet'
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </div>

        <Separator />

        {/* Tehlikeli Bölge */}
        <div className="rounded-[var(--radius-md)] border border-core-danger/30 bg-core-danger-soft/20 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-core-danger">
            Tehlikeli Bölge
          </h2>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-core-fg">Firmayı sil</p>
              <p className="text-xs text-core-muted">
                Firma ve tüm verisi silinir. Veri 30 gün çöp kutusunda bekler;
                bu süre içinde geri yüklenebilir.
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              onClick={silDialogAc}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              Firmayı sil
            </Button>
          </div>
        </div>
      </div>

      {/* Firma silme 2FA dialogu */}
      <TwoFADialog
        open={silDialog}
        onOpenChange={setSilDialog}
        baslik={`"${firma.ad}" firmasını sil`}
        aciklama="Bu işlem geri alınamaz (30 gün çöp kutusu). Tüm firma verisi ve kullanıcı erişimi silinecektir."
        onayAdi={firma.ad}
        onayButonu="Sil"
        islem={silMutation.isPending}
        onConfirm={async (payload) => { await silMutation.mutateAsync(payload); }}
      />
    </div>
  );
}
