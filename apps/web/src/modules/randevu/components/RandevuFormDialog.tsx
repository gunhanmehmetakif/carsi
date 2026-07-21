'use client';

/**
 * Randevu Oluşturma / Düzenleme — PRD "Frontend Sayfaları §7". Tek form (sihirbaz
 * değil): kişi + randevu bilgisi + (yalnız gerektiğinde) KVKK onay bölümü. Dolu
 * slota kaydetme 409 SLOT_DOLU döner → onay dialog'u → cakismayaIzin:true ile
 * tekrar gönderim (mevcut randevu SİLİNMEZ, PRD KK#3).
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Spinner } from '@/components/ui/spinner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';

import { randevuApi } from '@/lib/api/endpoints';
import { ApiRequestError } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { kendiIsleminiIsaretle } from '../lib/realtime-randevu';
import type {
  RandevuAyar,
  RandevuSebep,
  RandevuCalisan,
  RandevuEtiket,
  RandevuGun,
  RandevuKvkkDto,
  RandevuDetayDto,
  RandevuOlusturSonuc,
} from '../types';

const DIGER_SEBEP_DEGERI = '__diger__';

const schema = z
  .object({
    ad: z.string().trim().min(1, 'Ad zorunludur').max(100),
    soyad: z.string().trim().min(1, 'Soyad zorunludur').max(100),
    telefon: z.string().trim().min(1, 'Telefon zorunludur'),
    sebepSecim: z.string().min(1, 'Sebep seçiniz'),
    digerSebep: z.string().trim().max(500).optional(),
    tarih: z.string().min(1, 'Tarih seçiniz'),
    saat: z.string().min(1, 'Saat seçiniz'),
    calisanId: z.string().optional(),
    not: z.string().trim().max(500).optional(),
    etiketIdler: z.array(z.string()).optional(),
    aydinlatmaOnay: z.boolean(),
    acikRizaOnay: z.boolean().optional(),
  })
  .refine((d) => d.sebepSecim !== DIGER_SEBEP_DEGERI || !!d.digerSebep?.trim(), {
    message: "'Diğer' seçildiyse açıklama girilmeli",
    path: ['digerSebep'],
  });

type FormValues = z.infer<typeof schema>;

const bosDegerler: FormValues = {
  ad: '',
  soyad: '',
  telefon: '',
  sebepSecim: '',
  digerSebep: '',
  tarih: '',
  saat: '',
  calisanId: '',
  not: '',
  etiketIdler: [],
  aydinlatmaOnay: false,
  acikRizaOnay: false,
};

export interface RandevuFormDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Düzenlenecek randevu — verilmezse "oluştur" modu. */
  duzenlenecek?: RandevuDetayDto | null;
  /** Hub'daki slota tıklanınca ön-doldurma. */
  baslangicTarih?: string;
  baslangicSaat?: string;
  onBasarili?: (sonuc: RandevuOlusturSonuc) => void;
}

export function RandevuFormDialog({
  open,
  onOpenChange,
  duzenlenecek,
  baslangicTarih,
  baslangicSaat,
  onBasarili,
}: RandevuFormDialogProps) {
  const queryClient = useQueryClient();
  const duzenleModu = !!duzenlenecek;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as Resolver<FormValues>,
    defaultValues: bosDegerler,
  });

  const [cakismaOnayAcik, setCakismaOnayAcik] = useState(false);
  const [bekleyenGonderim, setBekleyenGonderim] = useState<FormValues | null>(null);

  const { data: ayar } = useQuery({
    queryKey: queryKeys.randevu.ayar(),
    queryFn: () => randevuApi.ayarlar.getir() as Promise<RandevuAyar>,
    enabled: open,
  });
  const { data: sebepler } = useQuery({
    queryKey: queryKeys.randevu.sebepler(),
    queryFn: () => randevuApi.sebepler.liste() as Promise<RandevuSebep[]>,
    enabled: open,
  });
  const { data: calisanlar } = useQuery({
    queryKey: queryKeys.randevu.calisanlar(),
    queryFn: () => randevuApi.calisanlar.liste() as Promise<RandevuCalisan[]>,
    enabled: open && !!ayar?.cokluCalisanAcik,
  });
  const { data: etiketler } = useQuery({
    queryKey: queryKeys.randevu.etiketler(),
    queryFn: () => randevuApi.etiketler.liste() as Promise<RandevuEtiket[]>,
    enabled: open,
  });
  const { data: kvkk } = useQuery({
    queryKey: queryKeys.randevu.kvkk('tr'),
    queryFn: () => randevuApi.kvkk.getir('tr') as Promise<RandevuKvkkDto>,
    enabled: open,
  });

  const tarih = form.watch('tarih');
  const { data: gun } = useQuery({
    queryKey: queryKeys.randevu.gun(tarih || 'bos'),
    queryFn: () => randevuApi.gun(tarih) as Promise<RandevuGun>,
    enabled: open && !!tarih,
  });

  useEffect(() => {
    if (!open) return;
    if (duzenlenecek) {
      form.reset({
        ad: duzenlenecek.kisiAd,
        soyad: duzenlenecek.kisiSoyad,
        telefon: duzenlenecek.telefon,
        sebepSecim: duzenlenecek.sebepId ?? DIGER_SEBEP_DEGERI,
        digerSebep: duzenlenecek.digerSebep ?? '',
        tarih: duzenlenecek.tarih,
        saat: duzenlenecek.saat,
        calisanId: duzenlenecek.calisanId ?? '',
        not: duzenlenecek.not ?? '',
        etiketIdler: duzenlenecek.etiketler.map((e) => e.id),
        aydinlatmaOnay: true,
        acikRizaOnay: duzenlenecek.kvkk.acikRiza.onay === true,
      });
    } else {
      form.reset({ ...bosDegerler, tarih: baslangicTarih ?? '', saat: baslangicSaat ?? '' });
    }
  }, [open, duzenlenecek, baslangicTarih, baslangicSaat]); // eslint-disable-line react-hooks/exhaustive-deps

  const sebepSecim = form.watch('sebepSecim');
  const seciliSebep = useMemo(() => sebepler?.find((s) => s.id === sebepSecim) ?? null, [sebepler, sebepSecim]);
  const ozelNitelikliMi = seciliSebep?.ozelNitelikli ?? false;
  // Düzenlemede zaten açık rıza alınmışsa (aynı kişi/kayıt) yeniden sormaya gerek yok.
  const acikRizaGerekli = ozelNitelikliMi && !(duzenleModu && duzenlenecek?.kvkk.acikRiza.onay === true);

  function slotEtiket(saat: string): string {
    const slot = gun?.slotlar.find((s) => s.saat === saat);
    if (!slot) return saat;
    return `${saat} — ${slot.dolu ? 'Dolu (yine de seçilebilir)' : 'Müsait'}`;
  }

  const olusturMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => randevuApi.olustur(body) as Promise<RandevuOlusturSonuc>,
    onSuccess: (sonuc) => {
      kendiIsleminiIsaretle(sonuc.id); // socket'ten gelecek "yeni/beklemede" toast'ını bastır
      invalidateAll();
      toast.success(sonuc.durum === 'beklemede' ? 'Randevu talebi kaydedildi' : 'Randevu oluşturuldu');
      onBasarili?.(sonuc);
      kapat();
    },
    onError: (e) => hataGoster(e, 'Randevu oluşturulamadı'),
  });

  const guncelleMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      randevuApi.guncelle(duzenlenecek!.id, body) as Promise<RandevuOlusturSonuc>,
    onSuccess: (sonuc) => {
      invalidateAll();
      toast.success('Randevu güncellendi');
      onBasarili?.(sonuc);
      kapat();
    },
    onError: (e) => hataGoster(e, 'Randevu güncellenemedi'),
  });

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['randevu'] });
  }

  function hataGoster(e: unknown, varsayilan: string) {
    // "SLOT_DOLU" randevu modülüne özel kod uzantısıdır (BACKEND.md §5.2) — ApiErrorCode
    // yalnız jenerik kodları tipler, bu yüzden karşılaştırma öncesi string'e genişletilir.
    if (e instanceof ApiRequestError && (e.body.code as string) === 'SLOT_DOLU' && bekleyenGonderim) {
      setCakismaOnayAcik(true);
      return;
    }
    const mesaj = e instanceof ApiRequestError ? e.body.message : varsayilan;
    toast.error(mesaj || varsayilan);
  }

  function kapat() {
    onOpenChange(false);
    setBekleyenGonderim(null);
    setCakismaOnayAcik(false);
  }

  function govdeOlustur(v: FormValues, cakismayaIzin: boolean): Record<string, unknown> {
    const digerSebepMi = v.sebepSecim === DIGER_SEBEP_DEGERI;
    return {
      ad: v.ad,
      soyad: v.soyad,
      telefon: v.telefon,
      sebepId: digerSebepMi ? null : v.sebepSecim,
      digerSebep: digerSebepMi ? (v.digerSebep ?? null) : null,
      tarih: v.tarih,
      saat: v.saat,
      calisanId: v.calisanId || null,
      not: v.not || null,
      etiketIdler: v.etiketIdler ?? [],
      cakismayaIzin,
      ...(duzenleModu
        ? {
            acikRizaOnay: acikRizaGerekli ? v.acikRizaOnay === true : undefined,
            acikRizaMetinId: acikRizaGerekli ? (kvkk?.acikRiza.yayinda?.id ?? null) : undefined,
          }
        : {
            aydinlatmaOnay: v.aydinlatmaOnay === true,
            aydinlatmaMetinId: kvkk?.aydinlatma.yayinda?.id,
            acikRizaOnay: ozelNitelikliMi ? v.acikRizaOnay === true : undefined,
            acikRizaMetinId: ozelNitelikliMi ? (kvkk?.acikRiza.yayinda?.id ?? null) : undefined,
          }),
    };
  }

  function gonder(v: FormValues, cakismayaIzin: boolean) {
    const govde = govdeOlustur(v, cakismayaIzin);
    if (duzenleModu) guncelleMutation.mutate(govde);
    else olusturMutation.mutate(govde);
  }

  function onSubmit(v: FormValues) {
    if (!duzenleModu && !kvkk?.aydinlatma.yayinda) {
      toast.error('Önce Ayarlar → KVKK Metinleri altından aydınlatma metnini yayınlayın.');
      return;
    }
    if (!duzenleModu && v.aydinlatmaOnay !== true) {
      form.setError('aydinlatmaOnay', { message: 'Aydınlatma metnini onaylamalısınız' });
      return;
    }
    if (acikRizaGerekli && (v.acikRizaOnay !== true || !kvkk?.acikRiza.yayinda)) {
      form.setError('acikRizaOnay', { message: 'Özel nitelikli sebep için açık rıza onayı gereklidir' });
      return;
    }
    setBekleyenGonderim(v);
    gonder(v, false);
  }

  const gonderiliyor = olusturMutation.isPending || guncelleMutation.isPending;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && kapat()}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{duzenleModu ? 'Randevuyu Düzenle' : 'Yeni Randevu'}</DialogTitle>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="ad"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ad *</FormLabel>
                      <FormControl><Input placeholder="Ayşe" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="soyad"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Soyad *</FormLabel>
                      <FormControl><Input placeholder="Demir" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="telefon"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefon *</FormLabel>
                    <FormControl><Input placeholder="0532 123 45 67" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="sebepSecim"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sebep *</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Seçin" /></SelectTrigger></FormControl>
                      <SelectContent>
                        {sebepler?.filter((s) => s.aktif).map((s) => (
                          <SelectItem key={s.id} value={s.id}>{s.ad}{s.ozelNitelikli ? ' (özel nitelikli)' : ''}</SelectItem>
                        ))}
                        <SelectItem value={DIGER_SEBEP_DEGERI}>Diğer</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {sebepSecim === DIGER_SEBEP_DEGERI && (
                <FormField
                  control={form.control}
                  name="digerSebep"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Diğer — açıklama *</FormLabel>
                      <FormControl><Input placeholder="Randevu sebebini yazın" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="tarih"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tarih *</FormLabel>
                      <FormControl><Input type="date" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="saat"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Saat *</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange} disabled={!tarih}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Seçin" /></SelectTrigger></FormControl>
                        <SelectContent>
                          {(gun?.slotlar ?? []).map((s) => (
                            <SelectItem key={s.saat} value={s.saat}>{slotEtiket(s.saat)}</SelectItem>
                          ))}
                          {field.value && !(gun?.slotlar ?? []).some((s) => s.saat === field.value) && (
                            <SelectItem value={field.value}>{field.value}</SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {ayar?.cokluCalisanAcik && (
                <FormField
                  control={form.control}
                  name="calisanId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Çalışan</FormLabel>
                      <Select value={field.value || '__genel__'} onValueChange={(v) => field.onChange(v === '__genel__' ? '' : v)}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Genel" /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="__genel__">Genel (atanmamış)</SelectItem>
                          {calisanlar?.filter((c) => c.aktif).map((c) => (
                            <SelectItem key={c.id} value={c.id}>{c.ad}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              )}

              {!!etiketler?.length && (
                <div className="space-y-1.5">
                  <FormLabel>Etiketler</FormLabel>
                  <div className="flex flex-wrap gap-2">
                    {etiketler.filter((e) => e.aktif).map((e) => {
                      const secili = (form.watch('etiketIdler') ?? []).includes(e.id);
                      return (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => {
                            const mevcut = form.getValues('etiketIdler') ?? [];
                            form.setValue('etiketIdler', secili ? mevcut.filter((id) => id !== e.id) : [...mevcut, e.id]);
                          }}
                          className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                            secili
                              ? 'border-core-accent bg-core-accent-soft text-core-fg'
                              : 'border-core-border bg-core-surface text-core-muted hover:bg-core-surface-2'
                          }`}
                        >
                          {e.ad}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <FormField
                control={form.control}
                name="not"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Not</FormLabel>
                    <FormControl>
                      <textarea
                        {...field}
                        rows={2}
                        placeholder="Opsiyonel not"
                        className="flex w-full resize-none rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm text-core-fg placeholder:text-core-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {ayar?.onayModu === 'manuel' && !duzenleModu && (
                <p className="rounded-md bg-core-surface-2/60 p-2 text-xs text-core-muted">
                  Bu randevu onaylandıktan sonra kesinleşecektir (Randevu Talepleri sayfasından onaylayın).
                </p>
              )}

              {/* KVKK — yalnız oluşturmada (aydınlatma) veya açık rıza gerektiğinde gösterilir */}
              {!duzenleModu && (
                <div className="space-y-2 rounded-md border border-core-border bg-core-surface-2/40 p-3">
                  <p className="text-xs font-medium text-core-fg">Aydınlatma Metni</p>
                  <div className="max-h-28 overflow-y-auto rounded-sm border border-core-border bg-core-surface p-2 text-xs text-core-muted whitespace-pre-wrap">
                    {kvkk?.aydinlatma.yayinda?.icerik ?? 'Yayında aydınlatma metni bulunamadı.'}
                  </div>
                  <FormField
                    control={form.control}
                    name="aydinlatmaOnay"
                    render={({ field }) => (
                      <label className="flex items-center gap-2 text-xs text-core-fg">
                        <Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(!!c)} />
                        Okudum, onaylıyorum.
                      </label>
                    )}
                  />
                  {form.formState.errors.aydinlatmaOnay && (
                    <p className="text-xs text-core-danger">{form.formState.errors.aydinlatmaOnay.message}</p>
                  )}
                </div>
              )}

              {acikRizaGerekli && (
                <div className="space-y-2 rounded-md border border-core-border bg-core-surface-2/40 p-3">
                  <p className="text-xs font-medium text-core-fg">Açık Rıza Metni (özel nitelikli sebep)</p>
                  <div className="max-h-28 overflow-y-auto rounded-sm border border-core-border bg-core-surface p-2 text-xs text-core-muted whitespace-pre-wrap">
                    {kvkk?.acikRiza.yayinda?.icerik ?? 'Yayında açık rıza metni bulunamadı.'}
                  </div>
                  <FormField
                    control={form.control}
                    name="acikRizaOnay"
                    render={({ field }) => (
                      <label className="flex items-center gap-2 text-xs text-core-fg">
                        <Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(!!c)} />
                        Okudum, açık rıza veriyorum.
                      </label>
                    )}
                  />
                  {form.formState.errors.acikRizaOnay && (
                    <p className="text-xs text-core-danger">{form.formState.errors.acikRizaOnay.message}</p>
                  )}
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="secondary" size="md" onClick={kapat} disabled={gonderiliyor}>
                  Vazgeç
                </Button>
                <Button type="submit" variant="primary" size="md" disabled={gonderiliyor}>
                  {gonderiliyor && <Spinner className="mr-1" />}
                  {duzenleModu ? 'Değişiklikleri Kaydet' : 'Randevu Oluştur'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cakismaOnayAcik}
        onOpenChange={(o) => {
          setCakismaOnayAcik(o);
          if (!o) setBekleyenGonderim(null);
        }}
        baslik="Bu saatte zaten bir randevu var"
        aciklama="Seçilen saat dolu. Yine de eklemek istiyor musunuz? Mevcut randevu silinmeyecek, ikisi de kayıtlı kalacak."
        onayButonu="Yine de ekle"
        islem={gonderiliyor}
        onConfirm={() => {
          if (bekleyenGonderim) gonder(bekleyenGonderim, true);
        }}
      />
    </>
  );
}
