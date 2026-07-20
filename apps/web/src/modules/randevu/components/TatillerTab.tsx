'use client';

/**
 * Randevu Ayarları — Tatiller (Temel Ayarlar > Tatiller) · PRD §8.
 * Liste + [Tatil Ekle] (DatePicker + açıklama) + sil.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2, CalendarOff } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/empty-state';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuTatil } from '../types';

const schema = z.object({
  tarih: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih seçin'),
  aciklama: z.string().max(500).optional(),
});
type FormValues = z.infer<typeof schema>;

export function TatillerTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [modalAcik, setModalAcik] = useState(false);
  const [silHedef, setSilHedef] = useState<RandevuTatil | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: { tarih: '', aciklama: '' },
  });

  const { data: tatiller, isLoading } = useQuery({
    queryKey: queryKeys.randevu.tatiller(),
    queryFn: () => randevuApi.tatiller.liste() as Promise<RandevuTatil[]>,
    enabled: canYonet,
  });

  const olusturMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.tatiller.olustur(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.tatiller() });
      toast.success('Tatil eklendi');
      setModalAcik(false);
      form.reset({ tarih: '', aciklama: '' });
    },
    onError: () => toast.error('Bu tarih için zaten bir tatil kaydı var'),
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => randevuApi.tatiller.sil(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.tatiller() });
      toast.success('Tatil silindi');
      setSilHedef(null);
    },
    onError: () => toast.error('Tatil silinemedi'),
  });

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex justify-end">
        {canYonet && (
          <Button size="sm" onClick={() => setModalAcik(true)}>
            <Plus className="h-4 w-4" />
            Tatil Ekle
          </Button>
        )}
      </div>

      {(tatiller ?? []).length === 0 ? (
        <EmptyState ikon={CalendarOff} baslik="Tatil günü tanımlı değil" aciklama="Özel tatil/izin günleri ekleyerek o günlere randevu alınmasını engelleyin." />
      ) : (
        <div className="space-y-2">
          {(tatiller ?? []).map((t) => (
            <div key={t.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface p-3">
              <div>
                <p className="font-mono text-sm font-medium text-core-fg">{t.tarih}</p>
                {t.aciklama && <p className="text-xs text-core-muted">{t.aciklama}</p>}
              </div>
              {canYonet && (
                <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setSilHedef(t)} aria-label="Tatili sil">
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalAcik} onOpenChange={setModalAcik}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Tatil Ekle</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => olusturMutation.mutate(v))} className="space-y-4">
              <FormField
                control={form.control}
                name="tarih"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tarih</FormLabel>
                    <FormControl><Input type="date" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="aciklama"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Açıklama (ops.)</FormLabel>
                    <FormControl><Input placeholder="örn. 29 Ekim Cumhuriyet Bayramı" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setModalAcik(false)}>Vazgeç</Button>
                <Button type="submit" disabled={olusturMutation.isPending}>
                  {olusturMutation.isPending && <Spinner className="mr-1" />}
                  Ekle
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!silHedef}
        onOpenChange={(o) => !o && setSilHedef(null)}
        baslik="Tatili sil"
        aciklama={`${silHedef?.tarih ?? ''} tarihli tatil kaydını silmek istediğinizden emin misiniz?`}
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
