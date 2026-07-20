'use client';

/**
 * Randevu Ayarları — Etiketler (İçerik Yönetimi > Etiketler) · PRD §8 (v1.8).
 * Renk: preset palet veya hex input.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Pencil, Trash2, Tag } from 'lucide-react';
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
import { cn } from '@/lib/utils';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuEtiket } from '../types';

const PRESET_RENKLER = ['#532468', '#dc2626', '#16a34a', '#2563eb', '#d97706', '#0891b2'];

const schema = z.object({
  ad: z.string().min(1, 'Ad zorunludur').max(100),
  renk: z.string().regex(/^#[0-9a-fA-F]{6}$/, '#RRGGBB formatında olmalı').nullable().default(null),
  sira: z.coerce.number().int().min(0).default(0),
  aktif: z.boolean().default(true),
});
type FormValues = z.infer<typeof schema>;
const defaultValues: FormValues = { ad: '', renk: PRESET_RENKLER[0]!, sira: 0, aktif: true };

export function EtiketlerTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [modalAcik, setModalAcik] = useState(false);
  const [duzenle, setDuzenle] = useState<RandevuEtiket | null>(null);
  const [silHedef, setSilHedef] = useState<RandevuEtiket | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as Resolver<FormValues>, defaultValues });

  const { data: etiketler, isLoading } = useQuery({
    queryKey: queryKeys.randevu.etiketler(),
    queryFn: () => randevuApi.etiketler.liste() as Promise<RandevuEtiket[]>,
    enabled: canYonet,
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.etiketler() });
  }

  const olusturMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.etiketler.olustur(body),
    onSuccess: () => { invalidate(); toast.success('Etiket eklendi'); kapat(); },
    onError: () => toast.error('Etiket eklenemedi'),
  });

  const guncelleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<FormValues> }) => randevuApi.etiketler.guncelle(id, body),
    onSuccess: () => { invalidate(); toast.success('Etiket güncellendi'); kapat(); },
    onError: () => toast.error('Etiket güncellenemedi'),
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => randevuApi.etiketler.sil(id),
    onSuccess: () => { invalidate(); toast.success('Etiket silindi'); setSilHedef(null); },
    onError: () => toast.error('Etiket silinemedi'),
  });

  function ac(e?: RandevuEtiket) {
    if (e) { setDuzenle(e); form.reset({ ...e, renk: e.renk ?? PRESET_RENKLER[0]! }); }
    else { setDuzenle(null); form.reset(defaultValues); }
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
            Etiket Ekle
          </Button>
        )}
      </div>

      {(etiketler ?? []).length === 0 ? (
        <EmptyState ikon={Tag} baslik="Henüz etiket tanımlı değil" aciklama="VIP, Acil gibi etiketler oluşturup randevulara atayabilirsiniz." />
      ) : (
        <div className="space-y-2">
          {(etiketler ?? []).map((e) => (
            <div key={e.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface p-3">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: e.renk ?? '#94a3b8' }} aria-hidden />
                <span className="font-medium text-core-fg">{e.ad}</span>
                <Badge variant={e.aktif ? 'aktif' : 'pasif'} dot>{e.aktif ? 'Aktif' : 'Pasif'}</Badge>
              </div>
              {canYonet && (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => ac(e)} aria-label="Düzenle"><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setSilHedef(e)} aria-label="Sil"><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalAcik} onOpenChange={(o) => !o && kapat()}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{duzenle ? 'Etiketi Düzenle' : 'Yeni Etiket'}</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ad</FormLabel>
                    <FormControl><Input placeholder="örn. VIP" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="renk"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Renk</FormLabel>
                    <div className="flex items-center gap-2">
                      {PRESET_RENKLER.map((renk) => (
                        <button
                          key={renk}
                          type="button"
                          aria-label={renk}
                          onClick={() => field.onChange(renk)}
                          className={cn(
                            'h-7 w-7 rounded-full border-2 transition-transform',
                            field.value === renk ? 'scale-110 border-core-fg' : 'border-transparent',
                          )}
                          style={{ backgroundColor: renk }}
                        />
                      ))}
                      <Input
                        className="w-28 font-mono"
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(e.target.value)}
                        placeholder="#RRGGBB"
                      />
                    </div>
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
        baslik="Etiketi sil"
        aciklama={`"${silHedef?.ad ?? ''}" etiketini silmek istediğinizden emin misiniz? Geçmiş randevulardaki etiketler korunur.`}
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
