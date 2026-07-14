'use client';

/**
 * /admin/ayarlar/e-posta-sablonlari/[sablonId] — Şablon düzenle (FRONTEND.md §6.B.13).
 * Subject + HTML gövde + placeholder listesi + önizleme render + kaydet.
 * ayarlarApi.getEpostaSablonu / updateEpostaSablonu.
 */

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { ArrowLeft, Eye, Save, Tag } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { ayarlarApi } from '@/lib/api/endpoints';
import { ApiRequestError } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import type { EmailTemplateDto } from '@kodbox/shared-types';

// ── Zod şeması ────────────────────────────────────────────────────────────────

const sablonSchema = z.object({
  subject: z.string().min(1, 'Başlık zorunludur'),
  html: z.string().min(1, 'HTML gövde zorunludur'),
});

type SablonForm = z.infer<typeof sablonSchema>;

// ── Önizleme placeholder değiştirme ──────────────────────────────────────────

const ORNEK_DEGERLER: Record<string, string> = {
  '{{ad}}': 'Mehmet Akif',
  '{{eposta}}': 'mehmet@ornek.com',
  '{{link}}': 'https://my.kodbox.com.tr/ornek',
  '{{token}}': 'ABC123XYZ',
  '{{firma}}': 'Örnek Firma A.Ş.',
  '{{tarih}}': new Date().toLocaleDateString('tr-TR'),
};

function onizlemeHtmlOlustur(html: string): string {
  let sonuc = html;
  for (const [placeholder, deger] of Object.entries(ORNEK_DEGERLER)) {
    sonuc = sonuc.replaceAll(placeholder, deger);
  }
  return sonuc;
}

// ── Ana bileşen ───────────────────────────────────────────────────────────────

export default function AdminEpostaSablonDuzenle() {
  const params = useParams<{ sablonId: string }>();
  const { sablonId } = params;
  const qc = useQueryClient();
  const [onizlemeAcik, setOnizlemeAcik] = React.useState(false);

  const {
    data: sablon,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<EmailTemplateDto>({
    queryKey: queryKeys.ayarlar.epostaSablonu(sablonId),
    queryFn: () => ayarlarApi.getEpostaSablonu(sablonId),
    enabled: !!sablonId,
  });

  // 404 (şablon gerçekten yok) ile ağ/sunucu hatası ayrı ele alınır (boş≠hata).
  const sablonBulunamadi = error instanceof ApiRequestError && error.status === 404;

  const form = useForm<SablonForm>({
    resolver: zodResolver(sablonSchema),
    defaultValues: { subject: '', html: '' },
  });

  // Veriler yüklendiğinde formu doldur
  React.useEffect(() => {
    if (!sablon) return;
    form.reset({ subject: sablon.subject, html: sablon.html });
  }, [sablon]); // eslint-disable-line react-hooks/exhaustive-deps

  const { mutate: kaydet, isPending } = useMutation({
    mutationFn: (data: SablonForm) =>
      ayarlarApi.updateEpostaSablonu(sablonId, {
        subject: data.subject,
        html: data.html,
      }),
    onSuccess: () => {
      toast.success('Şablon başarıyla kaydedildi');
      qc.invalidateQueries({
        queryKey: queryKeys.ayarlar.epostaSablonu(sablonId),
      });
      qc.invalidateQueries({
        queryKey: queryKeys.ayarlar.epostaSablonlari(),
      });
    },
    onError: (err: Error) => {
      toast.error('Şablon kaydedilemedi', {
        description: err.message,
        duration: Infinity,
      });
    },
  });

  const izlenenHtml = form.watch('html');
  const onizlemeHtml = onizlemeHtmlOlustur(izlenenHtml);

  if (isLoading) {
    return (
      <div className="max-w-3xl space-y-6">
        <Skeleton className="h-10 w-64 rounded-md" />
        <Skeleton className="h-64 rounded-md" />
      </div>
    );
  }

  if (isError && sablonBulunamadi) {
    return (
      <div className="space-y-4">
        <PageHeader
          baslik="Şablon Bulunamadı"
          aksiyon={
            <Link
              href="/admin/ayarlar/e-posta-sablonlari"
              className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Şablonlar
            </Link>
          }
        />
        <Card className="max-w-sm">
          <CardContent className="pt-6">
            <p className="text-sm text-core-muted">
              İstenen şablon bulunamadı veya silinmiş.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isError || !sablon) {
    return (
      <div className="space-y-4">
        <PageHeader
          baslik="Şablon"
          aksiyon={
            <Link
              href="/admin/ayarlar/e-posta-sablonlari"
              className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Şablonlar
            </Link>
          }
        />
        <div className="max-w-sm rounded-md border border-core-border bg-core-surface p-6 text-center">
          <p className="text-sm text-core-muted">Şablon yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        baslik={sablon?.ad ?? 'Şablon Düzenle'}
        aciklama={`Şablon anahtarı: ${sablon?.anahtar ?? ''}`}
        aksiyon={
          <Link
            href="/admin/ayarlar/e-posta-sablonlari"
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
          >
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Şablonlar
          </Link>
        }
      />

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit((data) => kaydet(data))}
          className="space-y-6"
        >
          {/* ── E-posta Başlığı ──────────────────────────────────────────── */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">E-posta Başlığı</CardTitle>
            </CardHeader>
            <CardContent>
              <FormField
                control={form.control}
                name="subject"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Konu <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="örn: Şifrenizi sıfırlayın"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription className="text-xs">
                      Placeholder kullanabilirsiniz: {sablon?.placeholders.slice(0, 3).join(', ')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* ── HTML Gövde ───────────────────────────────────────────────── */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">HTML Gövde</CardTitle>
                  <CardDescription className="mt-0.5 text-xs">
                    Tam HTML e-posta içeriği. Placeholder&apos;lar gönderim sırasında değiştirilir.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setOnizlemeAcik(true)}
                  disabled={!izlenenHtml}
                >
                  <Eye className="mr-1.5 h-4 w-4" />
                  Önizleme
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <FormField
                control={form.control}
                name="html"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <textarea
                        rows={20}
                        placeholder="<!DOCTYPE html>&#10;<html>&#10;  <body>&#10;    <p>Merhaba {{ad}},</p>&#10;  </body>&#10;</html>"
                        spellCheck={false}
                        className={[
                          'w-full resize-y rounded-sm border border-core-border bg-core-surface',
                          'px-3 py-2 font-mono text-xs text-core-fg',
                          'placeholder:text-core-muted',
                          'focus:border-core-accent focus:outline-none focus:ring-2 focus:ring-core-accent/30',
                          'disabled:cursor-not-allowed disabled:opacity-45',
                          'dark:bg-core-surface-2',
                        ].join(' ')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* ── Kullanılabilir Placeholder'lar ───────────────────────────── */}
          {sablon && sablon.placeholders.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-core-muted" />
                  <CardTitle className="text-sm">Kullanılabilir Placeholder&apos;lar</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {sablon.placeholders.map((ph) => (
                    <Badge key={ph} variant="pasif">
                      <code className="font-mono text-[11px]">{ph}</code>
                    </Badge>
                  ))}
                </div>
                <p className="mt-2 text-xs text-core-muted">
                  Yukarıdaki placeholder&apos;ları konu ve HTML gövdede kullanabilirsiniz.
                  Gönderim sırasında gerçek değerlerle değiştirilir.
                </p>
              </CardContent>
            </Card>
          )}

          <Separator />

          {/* ── Aksiyon çubuğu ───────────────────────────────────────────── */}
          <div className="flex items-center justify-between">
            <Link
              href="/admin/ayarlar/e-posta-sablonlari"
              className={cn(buttonVariants({ variant: 'ghost', size: 'md' }))}
            >
              İptal
            </Link>
            <Button type="submit" size="md" disabled={isPending}>
              {isPending ? (
                <>
                  <Spinner className="h-4 w-4" />
                  Kaydediliyor…
                </>
              ) : (
                <>
                  <Save className="mr-1.5 h-4 w-4" />
                  Kaydet
                </>
              )}
            </Button>
          </div>
        </form>
      </Form>

      {/* ── Önizleme Dialog ──────────────────────────────────────────────── */}
      <Dialog open={onizlemeAcik} onOpenChange={setOnizlemeAcik}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Şablon Önizleme</DialogTitle>
            <DialogDescription>
              Örnek verilerle render edilmiş hali. Gerçek gönderimde değerler
              kullanıcıya özgü olacak.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60vh] overflow-auto rounded-md border border-core-border bg-white p-4">
            <div
              dangerouslySetInnerHTML={{ __html: onizlemeHtml }}
              className="prose prose-sm max-w-none"
            />
          </div>

          <DialogFooter>
            <Button
              variant="secondary"
              size="md"
              onClick={() => setOnizlemeAcik(false)}
            >
              Kapat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
