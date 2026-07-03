'use client';

/**
 * QR Menü — Ürünler (/qr-menu/urunler) · FRONTEND.md §6.D.3
 * Erişim: qr.urun.* (olustur/duzenle/sil ayrı can)
 * Kart grid; filtre (kategori+durum)+arama; form modal (RHF+zod, görsel yükle);
 * optimistic update; realtime qr.urun.degisti.
 */

import { useState, useRef, type ChangeEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  ShoppingBag,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Spinner } from '@/components/ui/spinner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';

import { qrApi } from '@/lib/api/endpoints';
import { apiUpload } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtime } from '@/lib/realtime';
import { cn } from '@/lib/utils';
import { ImageCropDialog } from '@/components/qr/ImageCropDialog';

// ── Tipler ───────────────────────────────────────────────────────────────────

interface QrKategori {
  id: string;
  ad: string;
}

interface QrUrun {
  id: string;
  ad: string;
  aciklama?: string;
  fiyat: number;
  kategoriId: string;
  kategoriAd?: string;
  gorselUrl?: string;
  durum: 'gorunur' | 'tukendi' | 'gizli';
  created_at: string;
}

// ── Form şeması ──────────────────────────────────────────────────────────────

const urunSchema = z.object({
  ad: z
    .string()
    .min(1, 'Ürün adı zorunludur')
    .max(200, 'En fazla 200 karakter'),
  aciklama: z.string().max(1000, 'En fazla 1000 karakter').optional(),
  fiyat: z
    .number({ message: 'Geçerli bir fiyat girin' })
    .min(0, 'Fiyat 0 veya daha büyük olmalı'),
  kategoriId: z.string().min(1, 'Kategori seçiniz'),
  gorselUrl: z.string().optional(),
  durum: z.enum(['gorunur', 'tukendi', 'gizli']),
});

type UrunForm = z.infer<typeof urunSchema>;

const defaultValues: UrunForm = {
  ad: '',
  aciklama: '',
  fiyat: 0,
  kategoriId: '',
  gorselUrl: '',
  durum: 'gorunur',
};

// ── Durum badge haritası ─────────────────────────────────────────────────────

const DURUM_BADGE: Record<
  QrUrun['durum'],
  { variant: 'aktif' | 'beklemede' | 'pasif'; label: string }
> = {
  gorunur: { variant: 'aktif', label: 'Görünür' },
  tukendi: { variant: 'beklemede', label: 'Tükendi' },
  gizli: { variant: 'pasif', label: 'Gizli' },
};

// ── Görsel yükleme (R2 public, FilesService.uploadPublic) ───────────────────

// Görsel yükleme MEVCUT bir ürün id'si gerektirir: POST /qr/urunler/:id/gorsel.
// (Backend id'siz route tanımlamaz → id'siz çağrı 404 alır.)
async function gorselYukle(id: string, dosya: File): Promise<string> {
  const fd = new FormData();
  fd.append('gorsel', dosya);
  // apiUpload: apiFetch ile aynı token + 401 refresh-retry + zarf mantığı.
  const { gorselUrl } = await apiUpload<{ gorselUrl: string }>(
    `/qr/urunler/${id}/gorsel`,
    fd,
  );
  return gorselUrl;
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function UrunlerPage() {
  const ability = useAbility();
  const queryClient = useQueryClient();

  // Modal / sil state
  const [modalAcik, setModalAcik] = useState(false);
  const [duzenle, setDuzenle] = useState<QrUrun | null>(null);
  const [silAcik, setSilAcik] = useState(false);
  const [silHedef, setSilHedef] = useState<QrUrun | null>(null);

  // Filtreler
  const [aramaText, setAramaText] = useState('');
  const [filterKategori, setFilterKategori] = useState('');
  const [filterDurum, setFilterDurum] = useState('');

  // Görsel yükleme
  const [gorselDosya, setGorselDosya] = useState<File | null>(null);
  const [gorselOnizleme, setGorselOnizleme] = useState<string | null>(null);
  const [cropKaynak, setCropKaynak] = useState<string | null>(null);
  const gorselInputRef = useRef<HTMLInputElement>(null);

  // Yetkiler
  const canOlustur = ability.can('qr.urun.olustur');
  const canDuzenle = ability.can('qr.urun.duzenle');
  const canSil = ability.can('qr.urun.sil');

  // Form — zodResolver ile tip uyumu için açık cast (Zod 4 + RHF 7)
  const form = useForm<UrunForm>({
    resolver: zodResolver(urunSchema) as Resolver<UrunForm>,
    defaultValues,
  });

  // ── Sorgular ────────────────────────────────────────────────────────────────

  const { data: kategoriler } = useQuery({
    queryKey: queryKeys.qr.kategoriler(),
    queryFn: () => qrApi.kategoriler.liste() as Promise<QrKategori[]>,
  });

  const {
    data: urunler,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.qr.urunler(),
    queryFn: () => qrApi.urunler.liste() as Promise<QrUrun[]>,
  });

  // ── Mutasyonlar ─────────────────────────────────────────────────────────────

  const olusturMutation = useMutation({
    mutationFn: async (body: UrunForm) => {
      // Görsel yüklemek için önce ürünü oluştur (id gerekir), sonra görseli yükle.
      // Upload servisi gorselUrl'i ürüne kalıcı yazar → ekstra PATCH gerekmez.
      const created = (await qrApi.urunler.olustur({
        ...body,
        gorselUrl: body.gorselUrl ?? '',
      })) as { id: string };
      if (gorselDosya) await gorselYukle(created.id, gorselDosya);
      return created;
    },
    onMutate: async (yeni) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.urunler() });
      const prev = queryClient.getQueryData<QrUrun[]>(queryKeys.qr.urunler());
      const opt: QrUrun = {
        id: `temp-${Date.now()}`,
        kategoriAd: kategoriler?.find((k) => k.id === yeni.kategoriId)?.ad,
        created_at: new Date().toISOString(),
        ...yeni,
        gorselUrl: gorselOnizleme ?? undefined,
      };
      queryClient.setQueryData<QrUrun[]>(queryKeys.qr.urunler(), (old) => [
        opt,
        ...(old ?? []),
      ]);
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.qr.urunler(), ctx.prev);
      toast.error('Ürün eklenemedi', { description: 'Lütfen tekrar deneyin.' });
    },
    onSuccess: () => {
      toast.success('Ürün eklendi');
      modalKapat();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.urunler() });
    },
  });

  const guncelleMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: UrunForm }) => {
      let gorselUrl = body.gorselUrl ?? '';
      if (gorselDosya) gorselUrl = await gorselYukle(id, gorselDosya);
      return qrApi.urunler.guncelle(id, { ...body, gorselUrl });
    },
    onMutate: async ({ id, body }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.urunler() });
      const prev = queryClient.getQueryData<QrUrun[]>(queryKeys.qr.urunler());
      queryClient.setQueryData<QrUrun[]>(queryKeys.qr.urunler(), (old) =>
        (old ?? []).map((u) =>
          u.id === id
            ? {
                ...u,
                ...body,
                gorselUrl: gorselDosya
                  ? (gorselOnizleme ?? u.gorselUrl)
                  : (body.gorselUrl ?? u.gorselUrl),
              }
            : u,
        ),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.qr.urunler(), ctx.prev);
      toast.error('Ürün güncellenemedi');
    },
    onSuccess: () => {
      toast.success('Ürün güncellendi');
      modalKapat();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.urunler() });
    },
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => qrApi.urunler.sil(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.urunler() });
      const prev = queryClient.getQueryData<QrUrun[]>(queryKeys.qr.urunler());
      queryClient.setQueryData<QrUrun[]>(queryKeys.qr.urunler(), (old) =>
        (old ?? []).filter((u) => u.id !== id),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.qr.urunler(), ctx.prev);
      toast.error('Ürün silinemedi');
    },
    onSuccess: () => {
      toast.success('Ürün silindi');
      setSilAcik(false);
      setSilHedef(null);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.urunler() });
    },
  });

  // ── Realtime ─────────────────────────────────────────────────────────────────

  useRealtime('qr.urun.degisti', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.qr.urunler() });
  });

  // ── Yardımcılar ──────────────────────────────────────────────────────────────

  function resetGorsel() {
    setGorselDosya(null);
    if (gorselOnizleme && gorselOnizleme.startsWith('blob:')) {
      URL.revokeObjectURL(gorselOnizleme);
    }
    setGorselOnizleme(null);
    if (cropKaynak) URL.revokeObjectURL(cropKaynak);
    setCropKaynak(null);
    if (gorselInputRef.current) gorselInputRef.current.value = '';
  }

  function modalAc(urun?: QrUrun) {
    resetGorsel();
    if (urun) {
      setDuzenle(urun);
      form.reset({
        ad: urun.ad,
        aciklama: urun.aciklama ?? '',
        fiyat: urun.fiyat,
        kategoriId: urun.kategoriId,
        gorselUrl: urun.gorselUrl ?? '',
        durum: urun.durum,
      });
      if (urun.gorselUrl) setGorselOnizleme(urun.gorselUrl);
    } else {
      setDuzenle(null);
      form.reset(defaultValues);
    }
    setModalAcik(true);
  }

  function modalKapat() {
    setModalAcik(false);
    setDuzenle(null);
    form.reset(defaultValues);
    resetGorsel();
  }

  function gorselSec(e: ChangeEvent<HTMLInputElement>) {
    const dosya = e.target.files?.[0];
    if (!dosya) return;
    if (dosya.size > 5 * 1024 * 1024) {
      toast.error('Görsel en fazla 5 MB olabilir');
      return;
    }
    if (!dosya.type.startsWith('image/')) {
      toast.error('Lütfen bir görsel dosyası seçin');
      return;
    }
    // Kırpma zorunlu — ham dosya doğrudan kullanılmaz, önce kadraj seçtirilir.
    if (cropKaynak) URL.revokeObjectURL(cropKaynak);
    setCropKaynak(URL.createObjectURL(dosya));
  }

  async function onSubmit(values: UrunForm) {
    if (duzenle) {
      guncelleMutation.mutate({ id: duzenle.id, body: values });
    } else {
      olusturMutation.mutate(values);
    }
  }

  // Filtrelenmiş veri
  const filtrelenmis = (urunler ?? []).filter((u) => {
    const aramaEslesti =
      !aramaText ||
      u.ad.toLowerCase().includes(aramaText.toLowerCase()) ||
      (u.kategoriAd ?? '').toLowerCase().includes(aramaText.toLowerCase());
    const katEslesti = !filterKategori || u.kategoriId === filterKategori;
    const durumEslesti = !filterDurum || u.durum === filterDurum;
    return aramaEslesti && katEslesti && durumEslesti;
  });

  const islemYapiliyor =
    olusturMutation.isPending || guncelleMutation.isPending;

  // ── Hata durumu ──────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Ürünler" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Ürünler yüklenirken bir hata oluştu.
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

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Ürünler"
        aciklama="Menü ürünlerinizi yönetin."
        aksiyon={
          canOlustur ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => modalAc()}
              className="min-h-[44px]"
            >
              <Plus className="h-4 w-4" />
              Ürün Ekle
            </Button>
          ) : undefined
        }
      />

      {/* Filtreler */}
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-core-muted" />
          <Input
            placeholder="Ürün ara…"
            value={aramaText}
            onChange={(e) => setAramaText(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterKategori} onValueChange={setFilterKategori}>
          <SelectTrigger className="w-[160px] min-h-[44px]">
            <SelectValue placeholder="Kategori" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Tüm kategoriler</SelectItem>
            {kategoriler?.map((k) => (
              <SelectItem key={k.id} value={k.id}>
                {k.ad}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterDurum} onValueChange={setFilterDurum}>
          <SelectTrigger className="w-[140px] min-h-[44px]">
            <SelectValue placeholder="Durum" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Tüm durumlar</SelectItem>
            <SelectItem value="gorunur">Görünür</SelectItem>
            <SelectItem value="tukendi">Tükendi</SelectItem>
            <SelectItem value="gizli">Gizli</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Yükleme skeleton */}
      {isLoading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-64 rounded-md" />
          ))}
        </div>
      )}

      {/* Boş durum */}
      {!isLoading && filtrelenmis.length === 0 && (
        <EmptyState
          ikon={ShoppingBag}
          baslik={
            (urunler?.length ?? 0) === 0
              ? 'Henüz ürün yok'
              : 'Sonuç bulunamadı'
          }
          aciklama={
            (urunler?.length ?? 0) === 0
              ? 'İlk menü ürününüzü ekleyerek başlayın.'
              : 'Filtre veya arama kriterlerini değiştirin.'
          }
          aksiyon={
            (urunler?.length ?? 0) === 0 && canOlustur ? (
              <Button
                variant="primary"
                size="md"
                onClick={() => modalAc()}
                className="min-h-[44px]"
              >
                <Plus className="h-4 w-4" />
                İlk Ürünü Ekle
              </Button>
            ) : undefined
          }
        />
      )}

      {/* Kart grid */}
      {!isLoading && filtrelenmis.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {filtrelenmis.map((urun) => {
            const durum = DURUM_BADGE[urun.durum];
            return (
              <div
                key={urun.id}
                className="relative flex flex-col overflow-hidden rounded-md border border-core-border bg-core-surface"
              >
                {/* Görsel alanı */}
                <div className="aspect-square w-full overflow-hidden bg-core-surface-2">
                  {urun.gorselUrl ? (
                    <img
                      src={urun.gorselUrl}
                      alt={urun.ad}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <ShoppingBag
                        className="h-10 w-10 text-core-border"
                        strokeWidth={1.5}
                      />
                    </div>
                  )}
                </div>

                {/* İçerik */}
                <div className="flex flex-1 flex-col gap-1.5 p-3">
                  <p className="line-clamp-2 text-sm font-medium text-core-fg leading-snug">
                    {urun.ad}
                  </p>
                  {urun.kategoriAd && (
                    <p className="text-xs text-core-muted">{urun.kategoriAd}</p>
                  )}
                  <p className="font-mono text-base font-semibold tabular-nums text-core-fg">
                    ₺{urun.fiyat.toFixed(2)}
                  </p>
                  <Badge variant={durum.variant} dot>
                    {durum.label}
                  </Badge>
                </div>

                {/* Aksiyon menüsü */}
                {(canDuzenle || canSil) && (
                  <div className="absolute right-2 top-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-8 w-8 bg-core-surface/80 p-0 backdrop-blur-sm"
                          aria-label="İşlemler"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canDuzenle && (
                          <DropdownMenuItem onClick={() => modalAc(urun)}>
                            <Pencil className="mr-2 h-3.5 w-3.5" />
                            Düzenle
                          </DropdownMenuItem>
                        )}
                        {canDuzenle && canSil && <DropdownMenuSeparator />}
                        {canSil && (
                          <DropdownMenuItem
                            className="text-core-danger focus:text-core-danger"
                            onClick={() => {
                              setSilHedef(urun);
                              setSilAcik(true);
                            }}
                          >
                            <Trash2 className="mr-2 h-3.5 w-3.5" />
                            Sil
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Ekle / Düzenle Modal */}
      <Dialog
        open={modalAcik}
        onOpenChange={(o) => {
          if (!o) modalKapat();
        }}
      >
        <DialogContent className="max-w-lg overflow-y-auto max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>
              {duzenle ? 'Ürünü Düzenle' : 'Yeni Ürün'}
            </DialogTitle>
          </DialogHeader>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-4"
            >
              {/* Ad */}
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Ürün Adı{' '}
                      <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="örn. Latte" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Açıklama */}
              <FormField
                control={form.control}
                name="aciklama"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Açıklama</FormLabel>
                    <FormControl>
                      <textarea
                        {...field}
                        rows={3}
                        placeholder="Ürün açıklaması (opsiyonel)"
                        className="flex w-full resize-none rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm text-core-fg placeholder:text-core-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 disabled:opacity-50"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Fiyat + Kategori */}
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="fiyat"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Fiyat (₺){' '}
                        <span className="text-core-danger">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder="0.00"
                          value={field.value}
                          name={field.name}
                          ref={field.ref}
                          onBlur={field.onBlur}
                          onChange={(e) => {
                            const val = e.target.valueAsNumber;
                            field.onChange(isNaN(val) ? 0 : val);
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="kategoriId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Kategori{' '}
                        <span className="text-core-danger">*</span>
                      </FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Seçin" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {kategoriler?.map((k) => (
                            <SelectItem key={k.id} value={k.id}>
                              {k.ad}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Görsel yükleme */}
              <div className="space-y-2">
                <FormLabel>Görsel (R2 Public)</FormLabel>
                {gorselOnizleme ? (
                  <div className="relative overflow-hidden rounded-md border border-core-border">
                    <img
                      src={gorselOnizleme}
                      alt="Görsel önizleme"
                      className="aspect-square w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={resetGorsel}
                      className="absolute right-2 top-2 rounded-full bg-core-surface/80 p-1 backdrop-blur-sm hover:bg-core-surface transition-colors"
                      aria-label="Görseli kaldır"
                    >
                      <X className="h-3.5 w-3.5 text-core-fg" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => gorselInputRef.current?.click()}
                    className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-core-border bg-core-surface-2/50 py-6 text-sm text-core-muted transition-colors hover:border-core-accent/50 hover:bg-core-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
                  >
                    <Upload className="h-6 w-6" />
                    <span>Görsel seç — JPG, PNG, WebP · maks. 5 MB</span>
                  </button>
                )}
                <input
                  ref={gorselInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={gorselSec}
                />
              </div>

              {/* Durum */}
              <FormField
                control={form.control}
                name="durum"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Durum</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="gorunur">Görünür</SelectItem>
                        <SelectItem value="tukendi">Tükendi</SelectItem>
                        <SelectItem value="gizli">Gizli</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={modalKapat}
                  disabled={islemYapiliyor}
                >
                  Vazgeç
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={islemYapiliyor}
                >
                  {islemYapiliyor && <Spinner className="mr-1" />}
                  {duzenle ? 'Kaydet' : 'Ekle'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Görsel kırpma — zorunlu 1:1 kadraj seçimi */}
      <ImageCropDialog
        open={!!cropKaynak}
        imageSrc={cropKaynak}
        aspect={1}
        onCropped={(file) => {
          if (gorselOnizleme && gorselOnizleme.startsWith('blob:')) {
            URL.revokeObjectURL(gorselOnizleme);
          }
          setGorselDosya(file);
          setGorselOnizleme(URL.createObjectURL(file));
          if (cropKaynak) URL.revokeObjectURL(cropKaynak);
          setCropKaynak(null);
          form.setValue('gorselUrl', '');
        }}
        onCancel={() => {
          if (cropKaynak) URL.revokeObjectURL(cropKaynak);
          setCropKaynak(null);
          if (gorselInputRef.current) gorselInputRef.current.value = '';
        }}
      />

      {/* Sil onayı */}
      <ConfirmDialog
        open={silAcik}
        onOpenChange={(o) => {
          setSilAcik(o);
          if (!o) setSilHedef(null);
        }}
        baslik="Ürünü sil"
        aciklama={`"${silHedef?.ad ?? ''}" ürününü silmek istediğinizden emin misiniz?`}
        onayButonu="Sil"
        yikici
        islem={silMutation.isPending}
        onConfirm={() => {
          if (silHedef) silMutation.mutate(silHedef.id);
        }}
      />
    </div>
  );
}
