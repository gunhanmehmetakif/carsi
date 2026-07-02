'use client';

/**
 * /admin/firmalar/[firmaId]/kullanicilar — Firma kullanıcıları (FRONTEND.md §6.B.6).
 * DataTable: Ad · E-posta · Rol · Durum · Son giriş · ⋯ menü.
 * [+ Kullanıcı]: kullanıcı limiti doluysa disabled.
 * Yeni firma_admin → davet linki ekranda gösterilir + kopyala (otomatik mail YOK, 72s uyarı).
 * Satır aksiyonları: Davet linkini yeniden üret · Kullanıcıyı sil.
 */

import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Copy,
  Check,
  RefreshCw,
  UserX,
  MoreHorizontal,
  AlertTriangle,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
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

import { firmalarApi, kullanicilarApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';

// ── Tipler ───────────────────────────────────────────────────────────────────

interface FirmaKullanici {
  id: string;
  ad: string;
  eposta: string;
  rol: 'tenant_admin' | 'tenant_user';
  durum: 'aktif' | 'pasif' | 'beklemede';
  sonGiris?: string | null;
  davetToken?: string | null;
}

interface FirmaDetay {
  id: string;
  kullaniciSayisi: number;
  kullaniciLimiti: number;
}

// ── Form Şeması ───────────────────────────────────────────────────────────────

const yeniKullaniciSchema = z.object({
  ad: z
    .string()
    .min(2, 'Ad en az 2 karakter olmalı')
    .max(100, 'En fazla 100 karakter'),
  eposta: z
    .string()
    .email('Geçerli bir e-posta adresi girin')
    .max(200, 'En fazla 200 karakter'),
});

type YeniKullaniciForm = z.infer<typeof yeniKullaniciSchema>;

// ── Yardımcılar ───────────────────────────────────────────────────────────────

function tarihBicimle(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function rolEtiketi(rol: FirmaKullanici['rol']): string {
  return rol === 'tenant_admin' ? 'Firma Admini' : 'Çalışan';
}

function durumBadge(durum: FirmaKullanici['durum']) {
  switch (durum) {
    case 'aktif':
      return <Badge variant="aktif" dot>Aktif</Badge>;
    case 'pasif':
      return <Badge variant="pasif" dot>Pasif</Badge>;
    default:
      return <Badge variant="beklemede" dot>Beklemede</Badge>;
  }
}

// ── Davet Modal ───────────────────────────────────────────────────────────────

interface DavetModalProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  ad: string;
  link: string;
}

function DavetModal({ open, onOpenChange, ad, link }: DavetModalProps) {
  const [kopyalandi, setKopyalandi] = React.useState(false);

  function kopyala() {
    navigator.clipboard.writeText(link).then(() => {
      setKopyalandi(true);
      setTimeout(() => setKopyalandi(false), 2500);
    });
  }

  React.useEffect(() => {
    if (!open) setKopyalandi(false);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Kullanıcı oluşturuldu</DialogTitle>
          <DialogDescription>
            <strong>{ad}</strong> için kurulum linki oluşturuldu. Bu linki kullanıcıya siz iletmelisiniz.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          {/* Link kutusu */}
          <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-core-border bg-core-surface-2 px-3 py-2">
            <span className="flex-1 break-all font-mono text-xs text-core-fg select-all">
              {link}
            </span>
            <button
              type="button"
              onClick={kopyala}
              className="shrink-0 flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] hover:bg-core-surface transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-core-accent"
              aria-label="Linki kopyala"
            >
              {kopyalandi ? (
                <Check className="h-4 w-4 text-core-success" />
              ) : (
                <Copy className="h-4 w-4 text-core-muted" />
              )}
            </button>
          </div>

          {/* Uyarı */}
          <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-core-warn/30 bg-core-warn-soft/40 px-3 py-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-core-warn" aria-hidden />
            <p className="text-xs text-core-warn">
              Bu link otomatik olarak e-posta ile gönderilmez. Kullanıcıya{' '}
              <strong>siz iletmeniz</strong> gerekir.{' '}
              <strong>72 saat</strong> geçerlidir; süresi dolarsa yeniden üretebilirsiniz.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="secondary"
            size="md"
            onClick={kopyala}
          >
            <Copy className="mr-2 h-4 w-4" />
            {kopyalandi ? 'Kopyalandı!' : 'Kopyala'}
          </Button>
          <Button size="md" onClick={() => onOpenChange(false)}>
            Tamam
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function FirmaKullanicilarPage() {
  const { firmaId } = useParams<{ firmaId: string }>();
  const qc = useQueryClient();

  const [yeniDialog, setYeniDialog] = React.useState(false);
  const [davetModal, setDavetModal] = React.useState<{ ad: string; link: string } | null>(null);
  const [silDialog, setSilDialog] = React.useState<FirmaKullanici | null>(null);

  // Firma detayı (kullanıcı sayısı/limiti)
  const { data: firmaData } = useQuery({
    queryKey: queryKeys.firma(firmaId),
    queryFn: () => firmalarApi.detay(firmaId),
    enabled: !!firmaId,
  });
  const firma = firmaData as FirmaDetay | undefined;

  // Kullanıcı listesi
  const {
    data: kullaniciData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.firmaKullanicilar(firmaId),
    queryFn: () => firmalarApi.firmaKullanicilar(firmaId),
    enabled: !!firmaId,
  });

  // API `{ data: items, meta }` döndürür → apiFetch `data`'yı açınca düz dizi gelir.
  // Geriye dönük uyum için hem dizi hem `{ items }` biçimini karşılar.
  const kullanicilar: FirmaKullanici[] = (
    Array.isArray(kullaniciData)
      ? kullaniciData
      : (kullaniciData as any)?.items ?? []
  ) as FirmaKullanici[];

  const kullaniciSayisi = firma?.kullaniciSayisi ?? kullanicilar.length;
  const kullaniciLimiti = firma?.kullaniciLimiti;
  const limitDoldu =
    kullaniciLimiti !== undefined && kullaniciSayisi >= kullaniciLimiti;

  // ── Form ──────────────────────────────────────────────────────────────────

  const form = useForm<YeniKullaniciForm>({
    resolver: zodResolver(yeniKullaniciSchema),
    defaultValues: { ad: '', eposta: '' },
  });

  function yeniDialogAc() {
    form.reset();
    setYeniDialog(true);
  }
  function yeniDialogKapat() {
    setYeniDialog(false);
    form.reset();
  }

  // ── Kullanıcı oluştur ─────────────────────────────────────────────────────

  const olusturMutation = useMutation({
    mutationFn: (values: YeniKullaniciForm) =>
      firmalarApi.firmaKullaniciOlustur(firmaId, {
        ad: values.ad,
        eposta: values.eposta,
        rol: 'tenant_admin',
      } as any),
    onSuccess: (result) => {
      const res = result as any;
      qc.invalidateQueries({ queryKey: queryKeys.firmaKullanicilar(firmaId) });
      qc.invalidateQueries({ queryKey: queryKeys.firma(firmaId) });
      yeniDialogKapat();

      // Backend `kurulumLinki` döndürür (firmalar.service.ts olusturKullanici).
      const link =
        res?.kurulumLinki ?? res?.davetLinki ?? res?.setupLink ?? res?.inviteLink;
      if (link) {
        setDavetModal({
          ad: res?.kullanici?.ad ?? res?.ad ?? form.getValues('ad'),
          link,
        });
      } else {
        toast.success('Kullanıcı oluşturuldu');
      }
    },
    onError: (err: Error) => {
      const details = (err as any)?.details;
      if (details && typeof details === 'object') {
        Object.entries(details).forEach(([alan, mesaj]) => {
          form.setError(alan as keyof YeniKullaniciForm, {
            message: String(mesaj),
          });
        });
      } else {
        toast.error('Kullanıcı oluşturulamadı', {
          description: err.message,
          duration: Infinity,
        });
      }
    },
  });

  // ── Davet linki yenile ────────────────────────────────────────────────────

  const davetYenileMutation = useMutation({
    mutationFn: (kullaniciId: string) =>
      firmalarApi.firmaKullaniciOlustur(firmaId, {
        yeniLink: true,
        kullaniciId,
      } as any),
    onSuccess: (result, kullaniciId) => {
      const res = result as any;
      const kullanici = kullanicilar.find((k) => k.id === kullaniciId);
      const link = res?.davetLinki ?? res?.setupLink ?? res?.inviteLink;
      if (link) {
        setDavetModal({ ad: kullanici?.ad ?? 'Kullanıcı', link });
      } else {
        toast.success('Davet linki yenilendi');
      }
    },
    onError: (err: Error) => {
      toast.error('Link yenilenemedi', {
        description: err.message,
        duration: Infinity,
      });
    },
  });

  // ── Kullanıcı sil ─────────────────────────────────────────────────────────

  const silMutation = useMutation({
    mutationFn: (kullaniciId: string) => kullanicilarApi.sil(kullaniciId),
    onSuccess: () => {
      toast.success('Kullanıcı silindi');
      qc.invalidateQueries({ queryKey: queryKeys.firmaKullanicilar(firmaId) });
      qc.invalidateQueries({ queryKey: queryKeys.firma(firmaId) });
      setSilDialog(null);
    },
    onError: (err: Error) => {
      toast.error('Kullanıcı silinemedi', {
        description: err.message,
        duration: Infinity,
      });
    },
  });

  // ── Tablo kolonları ───────────────────────────────────────────────────────

  const kolonlar: ColumnDef<FirmaKullanici>[] = [
    {
      key: 'ad',
      header: 'Ad',
      cell: (row) => (
        <span className="font-medium text-core-fg">{row.ad}</span>
      ),
    },
    {
      key: 'eposta',
      header: 'E-posta',
      cell: (row) => (
        <span className="text-sm text-core-muted">{row.eposta}</span>
      ),
    },
    {
      key: 'rol',
      header: 'Rol',
      cell: (row) => (
        <span className="text-sm text-core-fg">{rolEtiketi(row.rol)}</span>
      ),
    },
    {
      key: 'durum',
      header: 'Durum',
      cell: (row) => durumBadge(row.durum),
    },
    {
      key: 'sonGiris',
      header: 'Son Giriş',
      cell: (row) => (
        <span className="text-sm text-core-muted tabular-nums">
          {tarihBicimle(row.sonGiris)}
        </span>
      ),
    },
    {
      key: 'menu',
      header: '',
      className: 'w-10',
      cell: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              aria-label="Kullanıcı menüsü"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {/* Davet link yenile — beklemede veya token varsa göster */}
            {(row.durum === 'beklemede' || row.davetToken) && (
              <>
                <DropdownMenuItem
                  onSelect={() => davetYenileMutation.mutate(row.id)}
                  disabled={davetYenileMutation.isPending}
                >
                  <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden />
                  Davet linkini yenile
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              className="text-core-danger focus:bg-core-danger-soft focus:text-core-danger"
              onSelect={() => setSilDialog(row)}
            >
              <UserX className="mr-2 h-3.5 w-3.5" aria-hidden />
              Kullanıcıyı sil
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  // ── Hata durumu ───────────────────────────────────────────────────────────

  if (isError) {
    return (
      <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-8 text-center">
        <p className="text-sm text-core-muted">
          Kullanıcılar yüklenirken hata oluştu.
        </p>
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const baslik =
    kullaniciLimiti !== undefined
      ? `Kullanıcılar (${kullaniciSayisi}/${kullaniciLimiti})`
      : 'Kullanıcılar';

  return (
    <div className="space-y-6">
      <PageHeader
        baslik={baslik}
        aksiyon={
          <Button
            size="md"
            onClick={yeniDialogAc}
            disabled={limitDoldu}
            title={limitDoldu ? 'Kullanıcı limiti doldu' : undefined}
          >
            <Plus className="mr-2 h-4 w-4" />
            Kullanıcı
            {limitDoldu && (
              <span className="ml-1.5 text-xs opacity-70">(limit doldu)</span>
            )}
          </Button>
        }
      />

      {/* Tablo */}
      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-core-border">
        <DataTable<FirmaKullanici>
          columns={kolonlar}
          data={kullanicilar}
          loading={isLoading}
          loadingRows={4}
          emptyTitle="Henüz kullanıcı yok"
          emptyDescription="Bu firmada kayıtlı kullanıcı bulunamadı. İlk firma adminini oluşturmak için Kullanıcı butonunu kullanın."
          emptyIkon={Users}
          emptyAksiyon={
            !limitDoldu ? (
              <Button size="md" onClick={yeniDialogAc}>
                <Plus className="mr-2 h-4 w-4" />
                Kullanıcı ekle
              </Button>
            ) : undefined
          }
          getRowKey={(row) => row.id}
        />
      </div>

      {/* Yeni kullanıcı dialogu */}
      <Dialog
        open={yeniDialog}
        onOpenChange={(o) => (o ? setYeniDialog(true) : yeniDialogKapat())}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Yeni Firma Admini</DialogTitle>
            <DialogDescription>
              Oluşturulduktan sonra davet linki gösterilecek. Linki kullanıcıya{' '}
              <strong>siz iletmelisiniz</strong>.
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((v) => olusturMutation.mutate(v))}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Ad Soyad <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="Ahmet Yılmaz"
                        autoComplete="name"
                        disabled={olusturMutation.isPending}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="eposta"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      E-posta <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="email"
                        placeholder="ahmet@firma.com"
                        autoComplete="email"
                        disabled={olusturMutation.isPending}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <p className="text-xs text-core-muted">
                Rol: <strong>Firma Admini</strong> — kendi çalışanlarını yönetebilir,
                grant atayabilir.
              </p>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={yeniDialogKapat}
                  disabled={olusturMutation.isPending}
                >
                  İptal
                </Button>
                <Button
                  type="submit"
                  size="md"
                  disabled={olusturMutation.isPending}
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
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Davet linki modalı */}
      {davetModal && (
        <DavetModal
          open={!!davetModal}
          onOpenChange={(o) => !o && setDavetModal(null)}
          ad={davetModal.ad}
          link={davetModal.link}
        />
      )}

      {/* Kullanıcı silme onayı */}
      {silDialog && (
        <ConfirmDialog
          open={!!silDialog}
          onOpenChange={(o) => !o && setSilDialog(null)}
          baslik={`"${silDialog.ad}" kullanıcısını sil?`}
          aciklama="Kullanıcı pasifleştirilecek ve firmadan ayrılacaktır. Geçmiş işlem kayıtları korunur (soft-delete)."
          onayButonu="Sil"
          yikici
          islem={silMutation.isPending}
          onConfirm={async () => { await silMutation.mutateAsync(silDialog.id); }}
        />
      )}
    </div>
  );
}
