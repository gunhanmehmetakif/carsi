'use client';

/**
 * Randevu Ayarları — Çalışanlar (İçerik Yönetimi > Çalışanlar) · PRD §8 (v1.7).
 * `cokluCalisanAcik`'ten bağımsız her zaman yönetilebilir.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Pencil, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuCalisan } from '../types';

const schema = z.object({
  ad: z.string().min(1, 'Ad zorunludur').max(200),
  sira: z.coerce.number().int().min(0).default(0),
  aktif: z.boolean().default(true),
});
type FormValues = z.infer<typeof schema>;
const defaultValues: FormValues = { ad: '', sira: 0, aktif: true };

export function CalisanlarTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [modalAcik, setModalAcik] = useState(false);
  const [duzenle, setDuzenle] = useState<RandevuCalisan | null>(null);
  const [silHedef, setSilHedef] = useState<RandevuCalisan | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as Resolver<FormValues>, defaultValues });

  const { data: calisanlar, isLoading } = useQuery({
    queryKey: queryKeys.randevu.calisanlar(),
    queryFn: () => randevuApi.calisanlar.liste() as Promise<RandevuCalisan[]>,
    enabled: canYonet,
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.calisanlar() });
  }

  const olusturMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.calisanlar.olustur(body),
    onSuccess: () => { invalidate(); toast.success('Çalışan eklendi'); kapat(); },
    onError: () => toast.error('Çalışan eklenemedi'),
  });

  const guncelleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<FormValues> }) => randevuApi.calisanlar.guncelle(id, body),
    onSuccess: () => { invalidate(); toast.success('Çalışan güncellendi'); kapat(); },
    onError: () => toast.error('Çalışan güncellenemedi'),
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => randevuApi.calisanlar.sil(id),
    onSuccess: () => { invalidate(); toast.success('Çalışan silindi'); setSilHedef(null); },
    onError: () => toast.error('Çalışan silinemedi'),
  });

  function ac(c?: RandevuCalisan) {
    if (c) { setDuzenle(c); form.reset(c); } else { setDuzenle(null); form.reset(defaultValues); }
    setModalAcik(true);
  }
  function kapat() {
    setModalAcik(false);
    setDuzenle(null);
    form.reset(defaultValues);
  }
  function onSubmit(values: FormValues) {
    if (duzenle) guncelleMutation.mutate({ id: duzenle.id, body: values });
    else olusturMutation.mutate(values);
  }

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex justify-end">
        {canYonet && (
          <Button size="sm" onClick={() => ac()}>
            <Plus className="h-4 w-4" />
            Çalışan Ekle
          </Button>
        )}
      </div>

      {(calisanlar ?? []).length === 0 ? (
        <EmptyState ikon={Users} baslik="Henüz çalışan tanımlı değil" aciklama="Çoklu çalışan açıldığında randevu formunda burada tanımlı çalışanlar seçilebilir." />
      ) : (
        <div className="space-y-2">
          {(calisanlar ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface p-3">
              <div className="flex items-center gap-2">
                <span className="font-medium text-core-fg">{c.ad}</span>
                <Badge variant={c.aktif ? 'aktif' : 'pasif'} dot>{c.aktif ? 'Aktif' : 'Pasif'}</Badge>
              </div>
              {canYonet && (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => ac(c)} aria-label="Düzenle"><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setSilHedef(c)} aria-label="Sil"><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalAcik} onOpenChange={(o) => !o && kapat()}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{duzenle ? 'Çalışanı Düzenle' : 'Yeni Çalışan'}</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ad</FormLabel>
                    <FormControl><Input placeholder="örn. Ahmet Bey" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sira"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sıra</FormLabel>
                    <FormControl><Input type="number" min={0} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="aktif"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-3">
                    <FormLabel className="text-sm font-medium">Aktif</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={kapat}>Vazgeç</Button>
                <Button type="submit" disabled={olusturMutation.isPending || guncelleMutation.isPending}>
                  {(olusturMutation.isPending || guncelleMutation.isPending) && <Spinner className="mr-1" />}
                  {duzenle ? 'Kaydet' : 'Ekle'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!silHedef}
        onOpenChange={(o) => !o && setSilHedef(null)}
        baslik="Çalışanı sil"
        aciklama={`"${silHedef?.ad ?? ''}" çalışanını silmek istediğinizden emin misiniz? Geçmiş randevularda ad korunur.`}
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
