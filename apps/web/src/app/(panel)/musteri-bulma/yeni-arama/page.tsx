'use client';

/**
 * Yeni Arama — /musteri-bulma/yeni-arama (FRONTEND.md §6.E.1 iskelet deseni).
 * Kök route (/musteri-bulma) modülün ana sayfası (hub) olduğundan (MODULE-STANDARD
 * §1.18) bu form alt route'a taşındı.
 * Form: sektör + il/ilçe (cascading select) + yarıçap. Submit → arama kuyruğa
 * alınır (202); canlı ilerleme `musteri-bulma.arama.durum` realtime event'i ile
 * izlenir (mount'ta abone, unmount'ta temizlik — MODULE-STANDARD §1.5).
 * Cap: musteri-bulma.arama.olustur.
 */

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Search, Loader2, CheckCircle2, XCircle, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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
import { musteriBulmaApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRealtime } from '@/lib/realtime';
import { trKonumlar, ilceleriGetir } from '@/modules/musteri-bulma/data/tr-konumlar';
import { KotaGosterge } from '@/modules/musteri-bulma/components/KotaGosterge';

// ─── Şema ─────────────────────────────────────────────────────────────────────

const YARICAP_SECENEKLERI = [
  { value: '5km', label: '5 km' },
  { value: '10km', label: '10 km' },
  { value: '20km', label: '20 km' },
  { value: '50km', label: '50 km' },
  { value: '100km', label: '100 km' },
] as const;

const aramaSchema = z.object({
  sektor: z
    .string()
    .min(2, 'Sektör en az 2 karakter olmalıdır')
    .max(100, 'Sektör en fazla 100 karakter olabilir'),
  ilSlug: z.string().min(1, 'İl seçin'),
  ilceSlug: z.string().min(1, 'İlçe seçin'),
  yaricap: z.enum(['5km', '10km', '20km', '50km', '100km']),
});

type AramaFormValues = z.infer<typeof aramaSchema>;

interface AramaDto {
  id: string;
  durum: 'bekliyor' | 'calisiyor' | 'tamamlandi' | 'hata';
}

interface AramaDurumPayload {
  aramaId: string;
  durum: 'bekliyor' | 'calisiyor' | 'tamamlandi' | 'hata';
  sonucSayisi?: number;
  hataMesaji?: string;
}

const DURUM_BADGE: Record<AramaDurumPayload['durum'], { variant: 'aktif' | 'beklemede' | 'donduruldu'; etiket: string }> = {
  bekliyor: { variant: 'beklemede', etiket: 'Bekliyor' },
  calisiyor: { variant: 'beklemede', etiket: 'Aranıyor…' },
  tamamlandi: { variant: 'aktif', etiket: 'Tamamlandı' },
  hata: { variant: 'donduruldu', etiket: 'Hata' },
};

// ─── Sayfa ────────────────────────────────────────────────────────────────────

export default function MusteriBulmaYeniAramaPage() {
  const ability = useAbility();
  const canOlustur = ability.can('musteri_bulma.arama.olustur');
  const queryClient = useQueryClient();

  const [takip, setTakip] = React.useState<AramaDurumPayload | null>(null);

  const form = useForm<AramaFormValues>({
    resolver: zodResolver(aramaSchema),
    defaultValues: { sektor: '', ilSlug: '', ilceSlug: '', yaricap: '10km' },
  });

  const seciliIl = form.watch('ilSlug');
  const ilceler = React.useMemo(() => ilceleriGetir(seciliIl), [seciliIl]);

  // İl değişince ilçe seçimini sıfırla
  React.useEffect(() => {
    form.setValue('ilceSlug', '');
  }, [seciliIl, form]);

  const olusturMutation = useMutation({
    mutationFn: (body: AramaFormValues) =>
      musteriBulmaApi.olustur(body) as Promise<AramaDto>,
    onSuccess: (arama) => {
      setTakip({ aramaId: arama.id, durum: arama.durum });
      toast.success('Arama kuyruğa alındı');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Arama başlatılamadı';
      toast.error(msg, { duration: Infinity });
    },
  });

  // ── Realtime ilerleme takibi ────────────────────────────────────────────────
  useRealtime('musteri_bulma.arama.durum', (...args: unknown[]) => {
    const payload = args[0] as AramaDurumPayload;
    setTakip((prev) => (prev && prev.aramaId === payload.aramaId ? payload : prev));
    // Kota her sayfa çağrısında tüketilir (arama devam ederken de) — canlı yansıt.
    void queryClient.invalidateQueries({ queryKey: queryKeys.musteriBulmaKota() });
  });

  function handleSubmit(values: AramaFormValues) {
    setTakip(null);
    olusturMutation.mutate(values);
  }

  function yeniAramaBaslat() {
    setTakip(null);
    form.reset();
  }

  const isPending = olusturMutation.isPending;
  const takipDevamEdiyor = takip && (takip.durum === 'bekliyor' || takip.durum === 'calisiyor');

  return (
    <div className="space-y-6">
      <PageHeader baslik="Yeni Arama" />

      {!canOlustur ? (
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface px-6 py-10 text-center">
          <p className="text-sm text-core-muted">Bu işlem için yetkiniz yok.</p>
        </div>
      ) : (
        <>
          <KotaGosterge />

          {/* Form kartı */}
          <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-5" noValidate>
                <FormField
                  control={form.control}
                  name="sektor"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Sektör / İşletme Tipi{' '}
                        <span className="text-core-danger" aria-hidden="true">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="restaurant, cafe, hotel, kuaför…"
                          disabled={isPending || !!takipDevamEdiyor}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="ilSlug"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          İl <span className="text-core-danger" aria-hidden="true">*</span>
                        </FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                          disabled={isPending || !!takipDevamEdiyor}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="İl seçin" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {trKonumlar.map((il) => (
                              <SelectItem key={il.slug} value={il.slug}>
                                {il.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="ilceSlug"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          İlçe <span className="text-core-danger" aria-hidden="true">*</span>
                        </FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                          disabled={isPending || !!takipDevamEdiyor || !seciliIl}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder={seciliIl ? 'İlçe seçin' : 'Önce il seçin'} />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {ilceler.map((ilce) => (
                              <SelectItem key={ilce.slug} value={ilce.slug}>
                                {ilce.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="yaricap"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Yarıçap</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                        disabled={isPending || !!takipDevamEdiyor}
                      >
                        <FormControl>
                          <SelectTrigger className="sm:w-64">
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {YARICAP_SECENEKLERI.map((y) => (
                            <SelectItem key={y.value} value={y.value}>
                              {y.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="flex items-center justify-end gap-3 border-t border-core-border pt-4">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={isPending || !!takipDevamEdiyor}
                  >
                    {isPending ? (
                      'Başlatılıyor…'
                    ) : (
                      <>
                        <Search className="mr-1.5 h-4 w-4" />
                        Ara
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </Form>
          </div>

          {/* Durum takip kartı */}
          {takip && (
            <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-6">
              <div className="flex items-center gap-3">
                {takipDevamEdiyor && (
                  <Loader2 className="h-5 w-5 animate-spin text-core-accent" aria-hidden />
                )}
                {takip.durum === 'tamamlandi' && (
                  <CheckCircle2 className="h-5 w-5 text-core-success" aria-hidden />
                )}
                {takip.durum === 'hata' && (
                  <XCircle className="h-5 w-5 text-core-danger" aria-hidden />
                )}
                <Badge variant={DURUM_BADGE[takip.durum].variant} dot>
                  {DURUM_BADGE[takip.durum].etiket}
                </Badge>
              </div>

              {takip.durum === 'tamamlandi' && (
                <div className="mt-4 flex items-center justify-between">
                  <p className="text-sm text-core-muted">
                    {takip.sonucSayisi ?? 0} sonuç bulundu.
                  </p>
                  <Button variant="secondary" size="sm" asChild>
                    <Link href={`/musteri-bulma/gecmis/${takip.aramaId}`}>
                      Sonuçları Görüntüle
                      <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              )}

              {takip.durum === 'hata' && (
                <p className="mt-3 text-sm text-core-danger">
                  {takip.hataMesaji ?? 'Arama sırasında bir hata oluştu.'}
                </p>
              )}

              {(takip.durum === 'tamamlandi' || takip.durum === 'hata') && (
                <Button variant="ghost" size="sm" className="mt-4" onClick={yeniAramaBaslat}>
                  Yeni arama başlat
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
