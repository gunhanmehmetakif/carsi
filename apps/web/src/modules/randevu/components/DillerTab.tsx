'use client';

/**
 * Randevu Ayarları — Diller (İçerik Yönetimi > Diller) · PRD §8 (v1.7 i18n).
 * En az 1 dil zorunlu (backend 422 döner); [Dil Ekle].
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2, Globe } from 'lucide-react';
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
import type { RandevuDil } from '../types';

const schema = z.object({
  dilKodu: z.string().min(2).max(10),
  ad: z.string().min(1, 'Ad zorunludur').max(100),
  aktif: z.boolean().default(true),
  varsayilan: z.boolean().default(false),
});
type FormValues = z.infer<typeof schema>;
const defaultValues: FormValues = { dilKodu: '', ad: '', aktif: true, varsayilan: false };

export function DillerTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [modalAcik, setModalAcik] = useState(false);
  const [silHedef, setSilHedef] = useState<RandevuDil | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as Resolver<FormValues>, defaultValues });

  const { data: diller, isLoading } = useQuery({
    queryKey: queryKeys.randevu.diller(),
    queryFn: () => randevuApi.diller.liste() as Promise<RandevuDil[]>,
    enabled: canYonet,
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.diller() });
  }

  const olusturMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.diller.olustur(body),
    onSuccess: () => {
      invalidate();
      toast.success('Dil kaydedildi');
      setModalAcik(false);
      form.reset(defaultValues);
    },
    onError: () => toast.error('Dil kaydedilemedi'),
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => randevuApi.diller.sil(id),
    onSuccess: () => { invalidate(); toast.success('Dil silindi'); setSilHedef(null); },
    onError: () => toast.error('Son dil silinemez — en az 1 dil tanımlı kalmalı'),
  });

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex justify-end">
        {canYonet && (
          <Button size="sm" onClick={() => { form.reset(defaultValues); setModalAcik(true); }}>
            <Plus className="h-4 w-4" />
            Dil Ekle
          </Button>
        )}
      </div>

      {(diller ?? []).length === 0 ? (
        <EmptyState ikon={Globe} baslik="Henüz dil tanımlı değil" aciklama="Public API'nin desteklediği dilleri buradan yönetin." />
      ) : (
        <div className="space-y-2">
          {(diller ?? []).map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface p-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm uppercase text-core-muted">{d.dilKodu}</span>
                <span className="font-medium text-core-fg">{d.ad}</span>
                <Badge variant={d.aktif ? 'aktif' : 'pasif'} dot>{d.aktif ? 'Aktif' : 'Pasif'}</Badge>
                {d.varsayilan && <Badge variant="beklemede">Varsayılan</Badge>}
              </div>
              {canYonet && (
                <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setSilHedef(d)} aria-label="Sil">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalAcik} onOpenChange={setModalAcik}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Dil Ekle</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => olusturMutation.mutate(v))} className="space-y-4">
              <FormField
                control={form.control}
                name="dilKodu"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Dil Kodu (ISO 639-1)</FormLabel>
                    <FormControl><Input placeholder="en" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Görünen Ad</FormLabel>
                    <FormControl><Input placeholder="English" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="varsayilan"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-3">
                    <FormLabel className="text-sm font-medium">Varsayılan dil yap</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setModalAcik(false)}>Vazgeç</Button>
                <Button type="submit" disabled={olusturMutation.isPending}>
                  {olusturMutation.isPending && <Spinner className="mr-1" />}
                  Kaydet
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!silHedef}
        onOpenChange={(o) => !o && setSilHedef(null)}
        baslik="Dili sil"
        aciklama={`"${silHedef?.ad ?? ''}" dilini silmek istediğinizden emin misiniz?`}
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
