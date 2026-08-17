'use client';

/**
 * Randevu Ayarları — Yetkili Numaralar (İçerik Yönetimi > Yetkili Numaralar).
 * n8n/WhatsApp otomasyonunda hassas uçlara erişebilecek personel numaraları
 * (prd-randevu-n8n.md §3/§4.3, K1 auth). Telefon şifreli saklanır; listede MASKELİ
 * görünür. Numara düzenlenemez (değiştirmek için sil + yeniden ekle) — yalnız
 * etiket (ad) ve aktif/pasif güncellenir. n8n API anahtarı süper admin'dedir; bu
 * yalnız yetkili numara listesidir (firma yönetir).
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Pencil, Trash2, ShieldCheck } from 'lucide-react';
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
import type { RandevuYetkiliTelefon } from '../types';

const schema = z.object({
  telefon: z.string().min(1, 'Telefon zorunludur').max(20),
  ad: z.string().max(200).optional(),
  aktif: z.boolean().default(true),
});
type FormValues = z.infer<typeof schema>;
const defaultValues: FormValues = { telefon: '', ad: '', aktif: true };

export function YetkiliTelefonlarTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [modalAcik, setModalAcik] = useState(false);
  const [duzenle, setDuzenle] = useState<RandevuYetkiliTelefon | null>(null);
  const [silHedef, setSilHedef] = useState<RandevuYetkiliTelefon | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as Resolver<FormValues>, defaultValues });

  const { data: kayitlar, isLoading } = useQuery({
    queryKey: queryKeys.randevu.yetkiliTelefonlar(),
    queryFn: () => randevuApi.yetkiliTelefonlar.liste() as Promise<RandevuYetkiliTelefon[]>,
    enabled: canYonet,
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.yetkiliTelefonlar() });
  }

  const olusturMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.yetkiliTelefonlar.olustur(body),
    onSuccess: () => { invalidate(); toast.success('Yetkili numara eklendi'); kapat(); },
    onError: (e: unknown) => toast.error(hataMesaji(e, 'Numara eklenemedi')),
  });

  const guncelleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { ad?: string; aktif?: boolean } }) =>
      randevuApi.yetkiliTelefonlar.guncelle(id, body),
    onSuccess: () => { invalidate(); toast.success('Yetkili numara güncellendi'); kapat(); },
    onError: () => toast.error('Numara güncellenemedi'),
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => randevuApi.yetkiliTelefonlar.sil(id),
    onSuccess: () => { invalidate(); toast.success('Yetkili numara silindi'); setSilHedef(null); },
    onError: () => toast.error('Numara silinemedi'),
  });

  function ac(k?: RandevuYetkiliTelefon) {
    if (k) {
      setDuzenle(k);
      form.reset({ telefon: k.telefonMaskeli, ad: k.ad ?? '', aktif: k.aktif });
    } else {
      setDuzenle(null);
      form.reset(defaultValues);
    }
    setModalAcik(true);
  }
  function kapat() {
    setModalAcik(false);
    setDuzenle(null);
    form.reset(defaultValues);
  }
  function onSubmit(values: FormValues) {
    if (duzenle) {
      // Numara düzenlenmez — yalnız ad/aktif gönderilir.
      guncelleMutation.mutate({ id: duzenle.id, body: { ad: values.ad, aktif: values.aktif } });
    } else {
      olusturMutation.mutate(values);
    }
  }

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-md border border-core-border bg-core-surface-2/50 p-3 text-sm text-core-muted">
        WhatsApp/n8n otomasyonunda randevu <strong>yönetebilecek</strong> (arama, iptal, gün bloklama)
        personel numaraları. Bu listede olmayan numaralar yalnız kendi adına randevu alabilir, hassas
        veriye erişemez. Numaralar şifreli saklanır; burada maskeli gösterilir.
      </div>

      <div className="flex justify-end">
        {canYonet && (
          <Button size="sm" onClick={() => ac()}>
            <Plus className="h-4 w-4" />
            Numara Ekle
          </Button>
        )}
      </div>

      {(kayitlar ?? []).length === 0 ? (
        <EmptyState
          ikon={ShieldCheck}
          baslik="Henüz yetkili numara yok"
          aciklama="n8n/WhatsApp botunun randevu yönetimi yapabilmesi için yetkili personel numaralarını ekleyin."
        />
      ) : (
        <div className="space-y-2">
          {(kayitlar ?? []).map((k) => (
            <div key={k.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface p-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm text-core-fg">{k.telefonMaskeli}</span>
                {k.ad && <span className="text-sm text-core-muted">· {k.ad}</span>}
                <Badge variant={k.aktif ? 'aktif' : 'pasif'} dot>{k.aktif ? 'Aktif' : 'Pasif'}</Badge>
              </div>
              {canYonet && (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => ac(k)} aria-label="Düzenle"><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setSilHedef(k)} aria-label="Sil"><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalAcik} onOpenChange={(o) => !o && kapat()}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{duzenle ? 'Yetkili Numarayı Düzenle' : 'Yeni Yetkili Numara'}</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="telefon"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefon</FormLabel>
                    <FormControl>
                      <Input placeholder="+90 5XX XXX XX XX" {...field} disabled={!!duzenle} />
                    </FormControl>
                    {duzenle && (
                      <p className="text-xs text-core-muted">
                        Numara değiştirilemez. Değiştirmek için silip yeniden ekleyin.
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Etiket (opsiyonel)</FormLabel>
                    <FormControl><Input placeholder="örn. Dr. Ayşe, Ön büro" {...field} /></FormControl>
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
        baslik="Yetkili numarayı sil"
        aciklama={`"${silHedef?.telefonMaskeli ?? ''}" numarasını yetkili listesinden çıkarmak istediğinizden emin misiniz? Bu numara artık otomasyonda randevu yönetemez.`}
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

/** API hata gövdesinden (`{ error: { message } }`) mesaj çıkarır; yoksa fallback. */
function hataMesaji(e: unknown, fallback: string): string {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    return (e as { message: string }).message;
  }
  return fallback;
}
