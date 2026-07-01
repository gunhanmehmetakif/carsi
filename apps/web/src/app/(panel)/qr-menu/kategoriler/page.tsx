'use client';

/**
 * QR Menü — Kategoriler (/qr-menu/kategoriler) · FRONTEND.md §6.D.2
 * Erişim: qr.kategori.yonet
 * Liste + ekle/düzenle modal + sil ConfirmDialog + optimistic + realtime.
 */

import { useState } from 'react';
import {
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, MoreHorizontal, Pencil, Trash2, Tag } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Spinner } from '@/components/ui/spinner';

import { qrApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtime } from '@/lib/realtime';

// --- tipler ---------------------------------------------------------------

interface QrKategori {
  id: string;
  ad: string;
  sira: number;
  gorunur: boolean;
  urunSayisi: number;
  created_at: string;
}

// --- form şeması ----------------------------------------------------------

const kategoriSchema = z.object({
  ad: z.string().min(1, 'Kategori adı zorunludur').max(100, 'En fazla 100 karakter'),
  sira: z.coerce.number().int().min(0, 'Sıra 0 veya daha büyük olmalıdır'),
  gorunur: z.boolean(),
});

type KategoriForm = z.infer<typeof kategoriSchema>;

// --- yardımcı: varsayılan form değerleri ----------------------------------

const defaultValues: KategoriForm = { ad: '', sira: 0, gorunur: true };

// --- sayfa ----------------------------------------------------------------

export default function KategorilerPage() {
  const ability = useAbility();
  const queryClient = useQueryClient();

  const [modalAcik, setModalAcik] = useState(false);
  const [duzenle, setDuzenle] = useState<QrKategori | null>(null);
  const [silAcik, setSilAcik] = useState(false);
  const [silHedef, setSilHedef] = useState<QrKategori | null>(null);

  const canYonet = ability.can('qr.kategori.yonet');

  // --- form ---------------------------------------------------------------

  const form = useForm<KategoriForm>({
    resolver: zodResolver(kategoriSchema) as Resolver<KategoriForm>,
    defaultValues,
  });

  // --- sorgular -----------------------------------------------------------

  const {
    data: kategoriler,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.qr.kategoriler(),
    queryFn: () => qrApi.kategoriler.liste() as Promise<QrKategori[]>,
  });

  // --- mutasyonlar --------------------------------------------------------

  const olusturMutation = useMutation({
    mutationFn: (body: KategoriForm) => qrApi.kategoriler.olustur(body),
    onMutate: async (yeni) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.kategoriler() });
      const prev = queryClient.getQueryData<QrKategori[]>(queryKeys.qr.kategoriler());
      const optimistik: QrKategori = {
        id: `temp-${Date.now()}`,
        urunSayisi: 0,
        created_at: new Date().toISOString(),
        ...yeni,
      };
      queryClient.setQueryData<QrKategori[]>(
        queryKeys.qr.kategoriler(),
        (old) => [optimistik, ...(old ?? [])],
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev !== undefined) {
        queryClient.setQueryData(queryKeys.qr.kategoriler(), ctx.prev);
      }
      toast.error('Kategori eklenemedi', { description: 'Lütfen tekrar deneyin.' });
    },
    onSuccess: () => {
      toast.success('Kategori eklendi');
      setModalAcik(false);
      form.reset(defaultValues);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.kategoriler() });
    },
  });

  const guncelleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: KategoriForm }) =>
      qrApi.kategoriler.guncelle(id, body),
    onMutate: async ({ id, body }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.kategoriler() });
      const prev = queryClient.getQueryData<QrKategori[]>(queryKeys.qr.kategoriler());
      queryClient.setQueryData<QrKategori[]>(
        queryKeys.qr.kategoriler(),
        (old) =>
          (old ?? []).map((k) => (k.id === id ? { ...k, ...body } : k)),
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev !== undefined) {
        queryClient.setQueryData(queryKeys.qr.kategoriler(), ctx.prev);
      }
      toast.error('Kategori güncellenemedi');
    },
    onSuccess: () => {
      toast.success('Kategori güncellendi');
      setModalAcik(false);
      setDuzenle(null);
      form.reset(defaultValues);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.kategoriler() });
    },
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => qrApi.kategoriler.sil(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.kategoriler() });
      const prev = queryClient.getQueryData<QrKategori[]>(queryKeys.qr.kategoriler());
      queryClient.setQueryData<QrKategori[]>(
        queryKeys.qr.kategoriler(),
        (old) => (old ?? []).filter((k) => k.id !== id),
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev !== undefined) {
        queryClient.setQueryData(queryKeys.qr.kategoriler(), ctx.prev);
      }
      toast.error('Kategori silinemedi');
    },
    onSuccess: () => {
      toast.success('Kategori silindi');
      setSilAcik(false);
      setSilHedef(null);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.kategoriler() });
    },
  });

  // --- realtime -----------------------------------------------------------

  useRealtime('qr.kategori.degisti', () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.qr.kategoriler() });
  });

  // --- yardımcılar --------------------------------------------------------

  function modalAc(kategori?: QrKategori) {
    if (kategori) {
      setDuzenle(kategori);
      form.reset({ ad: kategori.ad, sira: kategori.sira, gorunur: kategori.gorunur });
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
  }

  function silBaslat(kategori: QrKategori) {
    setSilHedef(kategori);
    setSilAcik(true);
  }

  async function onSubmit(values: KategoriForm) {
    if (duzenle) {
      guncelleMutation.mutate({ id: duzenle.id, body: values });
    } else {
      olusturMutation.mutate(values);
    }
  }

  const islemYapiliyor = olusturMutation.isPending || guncelleMutation.isPending;

  // --- tablo kolonları ----------------------------------------------------

  const kolonlar: ColumnDef<QrKategori>[] = [
    {
      key: 'ad',
      header: 'KATEGORİ ADI',
      cell: (row) => (
        <span className="font-medium text-core-fg">{row.ad}</span>
      ),
    },
    {
      key: 'sira',
      header: 'SIRA',
      numeric: true,
      cell: (row) => (
        <span className="font-mono tabular-nums text-core-muted">{row.sira}</span>
      ),
    },
    {
      key: 'urunSayisi',
      header: 'ÜRÜN',
      numeric: true,
      cell: (row) => (
        <span className="font-mono tabular-nums">{row.urunSayisi}</span>
      ),
    },
    {
      key: 'gorunur',
      header: 'GÖRÜNÜRLÜK',
      cell: (row) => (
        <Badge variant={row.gorunur ? 'aktif' : 'pasif'} dot>
          {row.gorunur ? 'Görünür' : 'Gizli'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      cell: (row) =>
        canYonet ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                aria-label="İşlemler"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => modalAc(row)}>
                <Pencil className="mr-2 h-3.5 w-3.5" />
                Düzenle
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-core-danger focus:text-core-danger"
                onClick={() => silBaslat(row)}
              >
                <Trash2 className="mr-2 h-3.5 w-3.5" />
                Sil
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null,
    },
  ];

  // --- render -------------------------------------------------------------

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Kategoriler" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Kategoriler yüklenirken bir hata oluştu.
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
        baslik="Kategoriler"
        aciklama="Menü kategorilerini yönetin."
        aksiyon={
          canYonet ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => modalAc()}
              className="min-h-[44px]"
            >
              <Plus className="h-4 w-4" />
              Kategori Ekle
            </Button>
          ) : undefined
        }
      />

      <DataTable<QrKategori>
        columns={kolonlar}
        data={kategoriler ?? []}
        loading={isLoading}
        loadingRows={4}
        emptyTitle="Henüz kategori yok"
        emptyDescription="İlk menü kategorinizi ekleyerek başlayın."
        emptyAksiyon={
          canYonet ? (
            <Button variant="primary" size="md" onClick={() => modalAc()} className="min-h-[44px]">
              <Plus className="h-4 w-4" />
              İlk Kategoriyi Ekle
            </Button>
          ) : undefined
        }
        getRowKey={(row) => row.id}
      />

      {/* Ekle / Düzenle Modal */}
      <Dialog open={modalAcik} onOpenChange={(o) => { if (!o) modalKapat(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {duzenle ? 'Kategoriyi Düzenle' : 'Yeni Kategori'}
            </DialogTitle>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {/* Ad */}
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Kategori Adı <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="örn. Kahveler" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Sıra */}
              <FormField
                control={form.control}
                name="sira"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sıra</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        placeholder="0"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Görünürlük */}
              <FormField
                control={form.control}
                name="gorunur"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between gap-3 rounded-md border border-core-border p-3">
                      <div>
                        <FormLabel className="cursor-pointer">Menüde Görünür</FormLabel>
                        <p className="text-xs text-core-muted">
                          Kapalıysa misafirler bu kategoriyi görmez.
                        </p>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          className="shrink-0"
                        />
                      </FormControl>
                    </div>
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

      {/* Sil Onayı */}
      <ConfirmDialog
        open={silAcik}
        onOpenChange={(o) => {
          setSilAcik(o);
          if (!o) setSilHedef(null);
        }}
        baslik="Kategoriyi sil"
        aciklama={`"${silHedef?.ad ?? ''}" kategorisini silmek istediğinizden emin misiniz? Bu kategorideki ürünler kategorisiz kalır.`}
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
