'use client';

/**
 * Yeni Arama — /musteri-bulma/yeni-arama (FRONTEND.md §6.E.1 iskelet deseni).
 * Kök route (/musteri-bulma) modülün ana sayfası (hub) olduğundan (MODULE-STANDARD
 * §1.18) bu form alt route'a taşındı.
 * Form: sektör + il (+ opsiyonel ilçe). Submit → arama kuyruğa alınır (202); canlı
 * ilerleme `musteri-bulma.arama.durum` realtime event'i ile izlenir (mount'ta abone,
 * unmount'ta temizlik — MODULE-STANDARD §1.5).
 * Cap: musteri-bulma.arama.olustur.
 *
 * Yarıçap seçimi KALDIRILDI: SerpAPI'de yarıçap diye bir kısıt yoktu — seçilen değer
 * Google'a yalnız bir odak ipucu veriyordu, sonuç yine başka ilden gelebiliyordu.
 * Bölge kısıtı artık sunucuda dönen adres üzerinden uygulanıyor, o yüzden kullanıcıya
 * karşılığı olmayan bir seçim sorulmuyor.
 */

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Search, Loader2, CheckCircle2, XCircle, ExternalLink, Info, ScrollText } from 'lucide-react';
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
import { cn } from '@/lib/utils';
import { trKonumlar, ilceleriGetir } from '@/modules/musteri-bulma/data/tr-konumlar';
import { KotaGosterge } from '@/modules/musteri-bulma/components/KotaGosterge';

// ─── Şema ─────────────────────────────────────────────────────────────────────

/** Radix Select boş string değeri kabul etmez → "il geneli" için nöbetçi değer. */
const TUM_ILCELER = '__tum__';

/**
 * İl geneli aramada ilçe başına beklenen sayfa (= SerpAPI isteği) sayısı.
 * Tahmin: gerçek bir Bandırma araması hedef bölge tükenene dek ~6 sayfa sürmüştü;
 * küçük ilçeler daha erken biter. Yalnız kullanıcıyı maliyet konusunda uyarmak için
 * kullanılır, aramayı kısıtlamaz — asıl durdurucu bölge filtresi ve kotadır.
 */
const TAHMINI_SAYFA_ILCE_BASI = 5;

const aramaSchema = z.object({
  sektor: z
    .string()
    .min(2, 'Sektör en az 2 karakter olmalıdır')
    .max(100, 'Sektör en fazla 100 karakter olabilir'),
  ilSlug: z.string().min(1, 'İl seçin'),
  ilceSlug: z.string().min(1, 'İlçe seçin'),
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
  elenenSayisi?: number;
  /** Bu aramanın harcadığı ücretli SerpAPI isteği (kota birimi). */
  istekSayisi?: number;
  hataMesaji?: string;
}

interface KotaDurumDto {
  limit: number | null;
  kullanim: number;
  kalan: number | null;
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
    defaultValues: { sektor: '', ilSlug: '', ilceSlug: TUM_ILCELER },
  });

  const seciliIl = form.watch('ilSlug');
  const seciliIlce = form.watch('ilceSlug');
  const ilceler = React.useMemo(() => ilceleriGetir(seciliIl), [seciliIl]);

  // İl değişince ilçe seçimi "tüm ilçeler"e döner (il geneli varsayılan).
  React.useEffect(() => {
    form.setValue('ilceSlug', TUM_ILCELER);
  }, [seciliIl, form]);

  // KotaGosterge ile aynı sorgu — react-query tekilleştirir, ikinci istek gitmez.
  const { data: kota } = useQuery({
    queryKey: queryKeys.musteriBulmaKota(),
    queryFn: async () => (await musteriBulmaApi.kota()) as KotaDurumDto,
  });

  const ilGeneli = seciliIlce === TUM_ILCELER && !!seciliIl;
  const tahminiIstek = ilGeneli ? ilceler.length * TAHMINI_SAYFA_ILCE_BASI : null;
  const kotaYetersiz =
    tahminiIstek != null && kota?.kalan != null && kota.kalan < tahminiIstek;

  const olusturMutation = useMutation({
    mutationFn: (values: AramaFormValues) =>
      musteriBulmaApi.olustur({
        sektor: values.sektor,
        ilSlug: values.ilSlug,
        // "Tüm ilçeler" → alan hiç gönderilmez; sunucu bunu il geneli arama sayar.
        ...(values.ilceSlug === TUM_ILCELER ? {} : { ilceSlug: values.ilceSlug }),
      }) as Promise<AramaDto>,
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
      <PageHeader
        baslik="Yeni Arama"
        geri={{ yol: '/musteri-bulma' }}
        aksiyon={
          ability.can('musteri_bulma.arama.goruntule') ? (
            <Button variant="secondary" size="md" asChild>
              <Link href="/musteri-bulma/gecmis">
                <ScrollText className="mr-1.5 h-4 w-4" />
                Geçmiş
              </Link>
            </Button>
          ) : undefined
        }
      />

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
                        <FormLabel>İlçe</FormLabel>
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
                            <SelectItem value={TUM_ILCELER}>Tüm ilçeler (il geneli)</SelectItem>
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

                {/* İl geneli arama maliyetli — kullanıcı başlatmadan önce görsün. */}
                {ilGeneli && (
                  <div
                    className={cn(
                      'flex items-start gap-2.5 rounded-[var(--radius-md)] border px-4 py-3',
                      kotaYetersiz
                        ? 'border-core-warn/40 bg-core-warn/10'
                        : 'border-core-border bg-core-surface-2',
                    )}
                  >
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-core-muted" aria-hidden />
                    <div className="min-w-0 text-sm">
                      <p className="text-core-fg">
                        İl geneli arama {ilceler.length} ilçeyi ayrı ayrı tarar — tahmini{' '}
                        <span className="font-mono tabular-nums">~{tahminiIstek}</span> SerpAPI isteği.
                      </p>
                      {kotaYetersiz && (
                        <p className="mt-1 text-core-warn">
                          Kalan kotanız (<span className="font-mono tabular-nums">{kota?.kalan}</span>){' '}
                          bunun altında. Arama başlar ama kota bitince yarıda durur ve sonuçlar kısmi olur.
                        </p>
                      )}
                    </div>
                  </div>
                )}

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
                <div className="mt-4 flex items-center justify-between gap-4">
                  <p className="text-sm text-core-muted">
                    {takip.sonucSayisi ?? 0} sonuç bulundu.
                    {!!takip.elenenSayisi && (
                      <> {takip.elenenSayisi} kayıt bölge dışı olduğu için elendi.</>
                    )}
                    {!!takip.istekSayisi && (
                      <>
                        {' '}
                        Bu arama{' '}
                        <span className="font-mono tabular-nums text-core-fg">
                          {takip.istekSayisi}
                        </span>{' '}
                        SerpAPI isteği harcadı.
                      </>
                    )}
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
