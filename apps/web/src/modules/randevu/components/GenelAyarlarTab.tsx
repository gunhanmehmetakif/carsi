'use client';

/**
 * Randevu Ayarları — Genel (Temel Ayarlar > Genel) · PRD "Ayarlar §8".
 * randevuSuresiDk · onayModu · cokluCalisanAcik · varsayilanDil ·
 * spamPenceresiGun · randevuOncedenAlmaDk — GET/PATCH /randevu/ayarlar (tek satır).
 */
import { useEffect } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuAyar } from '../types';

const schema = z.object({
  randevuSuresiDk: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]),
  onayModu: z.enum(['otomatik', 'manuel']),
  cokluCalisanAcik: z.boolean(),
  varsayilanDil: z.string().min(2).max(10),
  spamPenceresiGun: z.coerce.number().int().min(0).max(365),
  randevuOncedenAlmaDk: z.coerce.number().int().min(0).max(10080),
});

type FormValues = z.infer<typeof schema>;

const defaultValues: FormValues = {
  randevuSuresiDk: 30,
  onayModu: 'otomatik',
  cokluCalisanAcik: false,
  varsayilanDil: 'tr',
  spamPenceresiGun: 7,
  randevuOncedenAlmaDk: 0,
};

export function GenelAyarlarTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as Resolver<FormValues>, defaultValues });

  const { data: ayar, isLoading } = useQuery({
    queryKey: queryKeys.randevu.ayar(),
    queryFn: () => randevuApi.ayarlar.getir() as Promise<RandevuAyar>,
    enabled: canYonet,
  });

  useEffect(() => {
    if (ayar) form.reset(ayar);
  }, [ayar, form]);

  const guncelleMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.ayarlar.guncelle(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.ayar() });
      toast.success('Ayarlar kaydedildi');
    },
    onError: () => toast.error('Ayarlar kaydedilemedi', { description: 'Lütfen tekrar deneyin.' }),
  });

  if (isLoading) return <Skeleton className="h-96 rounded-md" />;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => guncelleMutation.mutate(v))} className="max-w-2xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Randevu Süresi &amp; Onay</CardTitle>
            <CardDescription>Slot uzunluğu ve gelen taleplerin nasıl onaylanacağı.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <FormField
              control={form.control}
              name="randevuSuresiDk"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Randevu Süresi</FormLabel>
                  <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                    <FormControl>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="15">15 dakika</SelectItem>
                      <SelectItem value="30">30 dakika</SelectItem>
                      <SelectItem value="45">45 dakika</SelectItem>
                      <SelectItem value="60">60 dakika</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="onayModu"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-4">
                  <div>
                    <FormLabel className="text-sm font-medium text-core-fg">Manuel onay</FormLabel>
                    <p className="mt-0.5 text-xs text-core-muted">
                      Açıksa yeni randevular &quot;beklemede&quot; kaydedilir, personel onaylamadan kesinleşmez.
                    </p>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value === 'manuel'}
                      onCheckedChange={(c) => field.onChange(c ? 'manuel' : 'otomatik')}
                      aria-label="Manuel onay"
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="cokluCalisanAcik"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-4">
                  <div>
                    <FormLabel className="text-sm font-medium text-core-fg">Çoklu çalışan</FormLabel>
                    <p className="mt-0.5 text-xs text-core-muted">
                      Açıksa randevu formunda çalışan seçimi görünür (opsiyonel atama).
                    </p>
                  </div>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Çoklu çalışan" />
                  </FormControl>
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Spam &amp; Zamanlama</CardTitle>
            <CardDescription>Public API üzerinden gelen taleplere uygulanan sınırlar.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <FormField
              control={form.control}
              name="varsayilanDil"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Varsayılan Dil</FormLabel>
                  <FormControl><Input placeholder="tr" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="spamPenceresiGun"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Spam Penceresi (gün)</FormLabel>
                  <p className="mb-1 text-xs text-core-muted">
                    Aynı telefon bu kadar gün içinde en fazla 1 aktif/beklemede randevu alabilir. 0 = kapalı.
                  </p>
                  <FormControl>
                    <Input type="number" min={0} max={365} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="randevuOncedenAlmaDk"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Minimum Önceden Alma (dk)</FormLabel>
                  <p className="mb-1 text-xs text-core-muted">
                    Randevu, şu andan itibaren en az bu kadar dakika sonrasına alınabilir. 0 = kısıt yok.
                  </p>
                  <FormControl>
                    <Input type="number" min={0} max={10080} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="md" disabled={guncelleMutation.isPending || !canYonet}>
            {guncelleMutation.isPending && <Spinner className="mr-1" />}
            Kaydet
          </Button>
        </div>
      </form>
    </Form>
  );
}
