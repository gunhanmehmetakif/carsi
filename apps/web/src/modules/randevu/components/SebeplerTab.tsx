'use client';

/**
 * Randevu Ayarları — Sebepler (İçerik Yönetimi > Sebepler) · PRD §8.
 * Liste (sıra · ad · aktif · özel nitelikli · çeviri durumu) + CRUD + "Çeviriler" dialog'u.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Pencil, Trash2, Languages, ClipboardList, AlertTriangle } from 'lucide-react';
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
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useEksikCeviriler } from '../hooks/useEksikCeviriler';
import { dilAdi, type DesteklenenDilKodu } from '../lib/dil-sabitleri';
import type { RandevuSebep, RandevuSebepCeviri } from '../types';

const schema = z.object({
  ad: z.string().min(1, 'Ad zorunludur').max(200),
  sira: z.coerce.number().int().min(0).default(0),
  aktif: z.boolean().default(true),
  ozelNitelikli: z.boolean().default(false),
});
type FormValues = z.infer<typeof schema>;
const defaultValues: FormValues = { ad: '', sira: 0, aktif: true, ozelNitelikli: false };

export function SebeplerTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [modalAcik, setModalAcik] = useState(false);
  const [duzenle, setDuzenle] = useState<RandevuSebep | null>(null);
  const [silHedef, setSilHedef] = useState<RandevuSebep | null>(null);
  const [ceviriHedef, setCeviriHedef] = useState<RandevuSebep | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema) as Resolver<FormValues>, defaultValues });

  const { data: sebepler, isLoading } = useQuery({
    queryKey: queryKeys.randevu.sebepler(),
    queryFn: () => randevuApi.sebepler.liste() as Promise<RandevuSebep[]>,
    enabled: canYonet,
  });

  // Eksik çeviri uyarısı (PRD Not #19/§8): her sebep için, çeviri girilmemiş aktif dil var mı.
  const { eksikDillerBySebep } = useEksikCeviriler();

  const olusturMutation = useMutation({
    mutationFn: (body: FormValues) => randevuApi.sebepler.olustur(body),
    onSuccess: () => { invalidate(); toast.success('Sebep eklendi'); kapat(); },
    onError: () => toast.error('Sebep eklenemedi'),
  });

  const guncelleMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<FormValues> }) => randevuApi.sebepler.guncelle(id, body),
    onSuccess: () => { invalidate(); toast.success('Sebep güncellendi'); kapat(); },
    onError: () => toast.error('Sebep güncellenemedi'),
  });

  const silMutation = useMutation({
    mutationFn: (id: string) => randevuApi.sebepler.sil(id),
    onSuccess: () => { invalidate(); toast.success('Sebep silindi'); setSilHedef(null); },
    onError: () => toast.error('Sebep silinemedi'),
  });

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.sebepler() });
  }

  function ac(sebep?: RandevuSebep) {
    if (sebep) { setDuzenle(sebep); form.reset(sebep); } else { setDuzenle(null); form.reset(defaultValues); }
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
            Sebep Ekle
          </Button>
        )}
      </div>

      {(sebepler ?? []).length === 0 ? (
        <EmptyState ikon={ClipboardList} baslik="Henüz sebep tanımlı değil" aciklama="Randevu formunda seçilecek sebepleri buradan ekleyin." />
      ) : (
        <div className="space-y-2">
          {(sebepler ?? []).map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface p-3">
              <div className="flex items-center gap-2">
                <span className="font-medium text-core-fg">{s.ad}</span>
                <Badge variant={s.aktif ? 'aktif' : 'pasif'} dot>{s.aktif ? 'Aktif' : 'Pasif'}</Badge>
                {s.ozelNitelikli && <Badge variant="beklemede">Özel Nitelikli</Badge>}
                {eksikDillerBySebep.has(s.id) && (
                  <Badge
                    variant="beklemede"
                    title={`Eksik çeviri: ${eksikDillerBySebep.get(s.id)!.map(dilAdi).join(', ')}`}
                  >
                    <AlertTriangle className="mr-1 h-3 w-3" />
                    Eksik Çeviri
                  </Badge>
                )}
              </div>
              {canYonet && (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setCeviriHedef(s)} aria-label="Çeviriler">
                    <Languages className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => ac(s)} aria-label="Düzenle">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm" className="text-core-danger" onClick={() => setSilHedef(s)} aria-label="Sil">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={modalAcik} onOpenChange={(o) => !o && kapat()}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{duzenle ? 'Sebebi Düzenle' : 'Yeni Sebep'}</DialogTitle></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ad</FormLabel>
                    <FormControl><Input placeholder="örn. Muayene" {...field} /></FormControl>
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
              <FormField
                control={form.control}
                name="ozelNitelikli"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-4 rounded-md border border-core-border bg-core-surface-2/50 p-3">
                    <div>
                      <FormLabel className="text-sm font-medium">Özel nitelikli (KVKK)</FormLabel>
                      <p className="mt-0.5 text-xs text-core-muted">Sağlık verisi vb. — bu sebep seçilirse açık rıza zorunlu olur.</p>
                    </div>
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

      {ceviriHedef && <SebepCeviriDialog sebep={ceviriHedef} onClose={() => setCeviriHedef(null)} />}

      <ConfirmDialog
        open={!!silHedef}
        onOpenChange={(o) => !o && setSilHedef(null)}
        baslik="Sebebi sil"
        aciklama={`"${silHedef?.ad ?? ''}" sebebini silmek istediğinizden emin misiniz? Geçmiş randevularda ad korunur.`}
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

// ── Çeviriler dialog'u ───────────────────────────────────────────────────────

const ceviriSchema = z.object({
  dilKodu: z.enum(['tr', 'en', 'ar'], { message: 'Dil seçmelisiniz' }),
  ad: z.string().min(1, 'Ad zorunludur').max(200),
});
type CeviriForm = z.infer<typeof ceviriSchema>;

function SebepCeviriDialog({ sebep, onClose }: { sebep: RandevuSebep; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { cevrilmesiGerekenDiller } = useEksikCeviriler();
  const form = useForm<CeviriForm>({
    resolver: zodResolver(ceviriSchema) as Resolver<CeviriForm>,
    defaultValues: { ad: '' },
  });

  const { data: ceviriler } = useQuery({
    queryKey: queryKeys.randevu.sebepCeviriler(sebep.id),
    queryFn: () => randevuApi.sebepCeviriler.liste(sebep.id) as Promise<RandevuSebepCeviri[]>,
  });

  const upsertMutation = useMutation({
    mutationFn: (body: CeviriForm) => randevuApi.sebepCeviriler.upsert({ sebepId: sebep.id, ...body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.sebepCeviriler(sebep.id) });
      toast.success('Çeviri kaydedildi');
      form.reset({ ad: '' });
    },
    onError: () => toast.error('Çeviri kaydedilemedi'),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Çeviriler — {sebep.ad}</DialogTitle></DialogHeader>

        <div className="space-y-2">
          {(ceviriler ?? []).length === 0 && (
            <p className="text-sm text-core-muted">Henüz çeviri eklenmedi.</p>
          )}
          {(ceviriler ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-md border border-core-border bg-core-surface-2/50 p-2 text-sm">
              <span className="text-core-muted">{dilAdi(c.dilKodu)}</span>
              <span className="text-core-fg">{c.ad}</span>
            </div>
          ))}
        </div>

        {cevrilmesiGerekenDiller.length === 0 ? (
          <p className="text-sm text-core-muted">
            Çeviri eklemek için önce Diller sekmesinden ikinci bir dil aktif edin.
          </p>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => upsertMutation.mutate(v))} className="flex items-end gap-2">
              <FormField
                control={form.control}
                name="dilKodu"
                render={({ field }) => (
                  <FormItem className="w-32">
                    <FormLabel>Dil</FormLabel>
                    <Select value={field.value} onValueChange={(v) => field.onChange(v as DesteklenenDilKodu)}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Dil seçin" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {cevrilmesiGerekenDiller.map((d) => (
                          <SelectItem key={d.dilKodu} value={d.dilKodu}>
                            {dilAdi(d.dilKodu)}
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
                name="ad"
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel>Ad</FormLabel>
                    <FormControl><Input placeholder="Examination" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" size="md" disabled={upsertMutation.isPending}>
                {upsertMutation.isPending ? <Spinner /> : 'Kaydet'}
              </Button>
            </form>
          </Form>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Kapat</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
