'use client';

/**
 * QR Menü — Masalar (/qr-menu/masalar) · FRONTEND.md §6.D.4
 * Erişim: qr.masa.yonet
 * Masa listesi + QR önizleme + misafir URL + indir/yazdır + sil.
 * QR üretimi: CLIENT-SIDE `qrcode` paketi (harici servise istek YOK —
 *   bkz. eski api.qrserver.com anti-pattern, FIX-LIST GRUP A #10).
 * Firma slug: firmaApi.getProfil() → misafir URL inşası.
 */

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Plus,
  MoreHorizontal,
  Trash2,
  LayoutGrid,
  Download,
  Printer,
  ExternalLink,
  Copy,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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
import { Input } from '@/components/ui/input';

import { qrApi, firmaApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { FirmaProfilDto } from '@kodbox/shared-types';

// ── Tipler ───────────────────────────────────────────────────────────────────

// Record<string, unknown> DataTable generic kısıtı için gerekli
interface QrMasa extends Record<string, unknown> {
  id: string;
  ad: string;
  masaKodu: string;
  created_at: string;
}

// ── Form şeması ──────────────────────────────────────────────────────────────

const masaSchema = z.object({
  ad: z
    .string()
    .min(1, 'Masa adı/numarası zorunludur')
    .max(100, 'En fazla 100 karakter'),
});

type MasaForm = z.infer<typeof masaSchema>;

// ── Sabitler ─────────────────────────────────────────────────────────────────

const APP_DOMAIN =
  process.env.NEXT_PUBLIC_APP_DOMAIN ?? 'kodbox.com.tr';
// Yerelde qr.kodbox.com.tr'ye erişilemediği için override edilebilir
// (örn. NEXT_PUBLIC_GUEST_BASE_URL="http://qr.localhost:3000").
const GUEST_BASE_URL =
  process.env.NEXT_PUBLIC_GUEST_BASE_URL ?? `https://qr.${APP_DOMAIN}`;

function misafirUrlOlustur(slug: string | undefined, masaKodu: string): string {
  // slug (firma profili) yüklenene dek geçici placeholder; QR üretimi/gösterim
  // firmaProfil geldikten sonra doğru mutlak URL'i alır.
  if (slug) return `${GUEST_BASE_URL}/${slug}/menu/${masaKodu}`;
  return `/menu/${masaKodu}`;
}

// ── QR önizleme (tablo hücresi) ──────────────────────────────────────────────

/** Küçük tablo önizlemesi — client-side üretilir, harici istek yok. */
function MasaQrOnizleme({ url, alt }: { url: string; alt: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    QRCode.toDataURL(url, { width: 144, margin: 1 })
      .then((d) => {
        if (!iptal) setDataUrl(d);
      })
      .catch(() => {
        if (!iptal) setDataUrl(null);
      });
    return () => {
      iptal = true;
    };
  }, [url]);

  if (!dataUrl) {
    return <Skeleton className="h-[72px] w-[72px] rounded-sm" />;
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={72}
      height={72}
      className="rounded-sm border border-core-border"
    />
  );
}

// ── QR indirme ────────────────────────────────────────────────────────────────

async function qrIndir(misafirUrl: string, masaAd: string): Promise<void> {
  try {
    const dataUrl = await QRCode.toDataURL(misafirUrl, { width: 800, margin: 2 });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `qr-${masaAd.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  } catch {
    toast.error('QR kodu indirilemedi');
  }
}

// ── QR yazdır ─────────────────────────────────────────────────────────────────

async function qrYazdir(misafirUrl: string, masaAd: string): Promise<void> {
  try {
    const dataUrl = await QRCode.toDataURL(misafirUrl, { width: 800, margin: 2 });
    const win = window.open('', '_blank');
    if (!win) {
      toast.error('Pop-up engelleyici açık olabilir.');
      return;
    }
    win.document.write(`
      <!DOCTYPE html>
      <html lang="tr">
        <head>
          <meta charset="UTF-8">
          <title>QR Kodu — ${masaAd}</title>
          <style>
            body {
              display: flex;
              flex-direction: column;
              align-items: center;
              padding: 48px;
              font-family: sans-serif;
              background: #fff;
            }
            h2 { margin: 0 0 16px; font-size: 20px; color: #1a1d21; }
            img { width: 300px; height: 300px; }
            p { margin: 16px 0 0; font-size: 12px; color: #5b6470; word-break: break-all; text-align: center; max-width: 360px; }
          </style>
        </head>
        <body>
          <h2>${masaAd}</h2>
          <img src="${dataUrl}" alt="QR Kodu" />
          <p>${misafirUrl}</p>
          <script>
            window.onload = function () { window.print(); };
          </script>
        </body>
      </html>
    `);
    win.document.close();
  } catch {
    toast.error('QR kodu oluşturulamadı');
  }
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function MasalarPage() {
  const ability = useAbility();
  const queryClient = useQueryClient();

  const [modalAcik, setModalAcik] = useState(false);
  const [silAcik, setSilAcik] = useState(false);
  const [silHedef, setSilHedef] = useState<QrMasa | null>(null);

  const canYonet = ability.can('qr.masa.yonet');

  // Form
  const form = useForm<MasaForm>({
    resolver: zodResolver(masaSchema),
    defaultValues: { ad: '' },
  });

  // ── Sorgular ────────────────────────────────────────────────────────────────

  const { data: firmaProfil } = useQuery({
    queryKey: queryKeys.firmaProfil(),
    queryFn: () => firmaApi.getProfil() as Promise<FirmaProfilDto>,
  });

  const {
    data: masalar,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.qr.masalar(),
    queryFn: () => qrApi.masalar.liste() as Promise<QrMasa[]>,
  });

  // ── Mutasyonlar ─────────────────────────────────────────────────────────────

  const olusturMutation = useMutation({
    mutationFn: (body: MasaForm) => qrApi.masalar.olustur(body),
    onSuccess: () => {
      toast.success('Masa eklendi');
      setModalAcik(false);
      form.reset({ ad: '' });
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.masalar() });
    },
    onError: (err: Error) => {
      // Alan bazlı hata backend zarfında err.body.details altında gelir (err.details DEĞİL).
      const details = (
        err as unknown as { body?: { details?: Record<string, string> } }
      )?.body?.details;
      if (details && typeof details === 'object') {
        Object.entries(details).forEach(([alan, mesaj]) => {
          form.setError(alan as keyof MasaForm, { message: String(mesaj) });
        });
      } else {
        toast.error('Masa eklenemedi', {
          description: err.message,
          duration: Infinity,
        });
      }
    },
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => qrApi.masalar.sil(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.qr.masalar() });
      const prev = queryClient.getQueryData<QrMasa[]>(queryKeys.qr.masalar());
      queryClient.setQueryData<QrMasa[]>(queryKeys.qr.masalar(), (old) =>
        (old ?? []).filter((m) => m.id !== id),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.qr.masalar(), ctx.prev);
      toast.error('Masa silinemedi');
    },
    onSuccess: () => {
      toast.success('Masa silindi');
      setSilAcik(false);
      setSilHedef(null);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.qr.masalar() });
    },
  });

  // ── Tablo kolonları ──────────────────────────────────────────────────────────

  const kolonlar: ColumnDef<QrMasa>[] = [
    {
      key: 'ad',
      header: 'MASA',
      cell: (row) => (
        <span className="font-medium text-core-fg">{row.ad}</span>
      ),
    },
    {
      key: 'qr',
      header: 'QR KOD',
      cell: (row) => {
        const url = misafirUrlOlustur(firmaProfil?.slug, row.masaKodu);
        return <MasaQrOnizleme url={url} alt={`QR - ${row.ad}`} />;
      },
    },
    {
      key: 'misafirUrl',
      header: 'MİSAFİR ADRESİ',
      cell: (row) => {
        const url = misafirUrlOlustur(firmaProfil?.slug, row.masaKodu);
        return (
          <div className="flex items-center gap-2">
            <span className="max-w-[240px] truncate font-mono text-xs text-core-muted">
              {url}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 shrink-0 p-0"
              aria-label="Kopyala"
              onClick={() => {
                void navigator.clipboard.writeText(url);
                toast.success('Adres kopyalandı');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-core-muted hover:text-core-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
              aria-label="Misafir sayfasını aç"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      cell: (row) => {
        const url = misafirUrlOlustur(firmaProfil?.slug, row.masaKodu);
        return (
          <div className="flex items-center gap-1">
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[36px] gap-1.5"
              onClick={() => void qrIndir(url, row.ad)}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">İndir</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[36px] gap-1.5"
              onClick={() => void qrYazdir(url, row.ad)}
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Yazdır</span>
            </Button>
            {canYonet && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    aria-label="Diğer işlemler"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-core-danger focus:text-core-danger"
                    onClick={() => {
                      setSilHedef(row);
                      setSilAcik(true);
                    }}
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    Sil
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        );
      },
    },
  ];

  // ── Hata durumu ──────────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Masalar" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Masalar yüklenirken bir hata oluştu.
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
        baslik="Masalar"
        aciklama="Masa QR kodlarını oluşturun ve yönetin."
        aksiyon={
          canYonet ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => setModalAcik(true)}
              className="min-h-[44px]"
            >
              <Plus className="h-4 w-4" />
              Masa Ekle
            </Button>
          ) : undefined
        }
      />

      {/* Firma slug bilgisi yükleniyorken özel bir gösterim gerekmez; QR'lar anlık oluşuyor */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-[72px] w-[72px] rounded-sm" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/4 rounded" />
                <Skeleton className="h-3 w-1/2 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <DataTable<QrMasa>
          columns={kolonlar}
          data={masalar ?? []}
          loading={false}
          emptyTitle="Henüz masa yok"
          emptyDescription="Masa ekleyin; QR kodu otomatik oluşturulur."
          emptyAksiyon={
            canYonet ? (
              <Button
                variant="primary"
                size="md"
                onClick={() => setModalAcik(true)}
                className="min-h-[44px]"
              >
                <Plus className="h-4 w-4" />
                İlk Masayı Ekle
              </Button>
            ) : undefined
          }
          getRowKey={(row) => row.id}
        />
      )}

      {/* Masa Ekle Modal */}
      <Dialog
        open={modalAcik}
        onOpenChange={(o) => {
          if (!o) {
            setModalAcik(false);
            form.reset({ ad: '' });
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Yeni Masa</DialogTitle>
          </DialogHeader>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((values) =>
                olusturMutation.mutate(values),
              )}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Masa Adı / Numarası{' '}
                      <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="örn. Masa 5 veya Bahçe 2" {...field} />
                    </FormControl>
                    <FormMessage />
                    <p className="text-xs text-core-muted">
                      QR kodu otomatik üretilir. Masa kodu değişmez (QR
                      kırılmasın).
                    </p>
                  </FormItem>
                )}
              />

              {firmaProfil?.slug && (
                <div className="rounded-md bg-core-surface-2 px-3 py-2">
                  <p className="text-xs text-core-muted">
                    Misafir adresi:{' '}
                    <span className="font-mono text-core-fg">
                      qr.{APP_DOMAIN}/{firmaProfil.slug}/menu/&lt;otomatik-kod&gt;
                    </span>
                  </p>
                </div>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setModalAcik(false);
                    form.reset({ ad: '' });
                  }}
                  disabled={olusturMutation.isPending}
                >
                  Vazgeç
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={olusturMutation.isPending}
                >
                  {olusturMutation.isPending && <Spinner className="mr-1" />}
                  Ekle
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Sil onayı */}
      <ConfirmDialog
        open={silAcik}
        onOpenChange={(o) => {
          setSilAcik(o);
          if (!o) setSilHedef(null);
        }}
        baslik="Masayı sil"
        aciklama={`"${silHedef?.ad ?? ''}" masasını silmek istediğinizden emin misiniz? Bu masa için oluşturulan QR kod da geçersiz olur.`}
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
