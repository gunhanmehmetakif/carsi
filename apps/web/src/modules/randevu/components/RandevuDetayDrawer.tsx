'use client';

/**
 * Randevu Detay Drawer'ı — PRD "Frontend Sayfaları §5" (sağ panel). Liste, takvim
 * slotu veya talep satırına tıklanınca açılır. Duruma göre footer aksiyonları
 * (§Footer butonları duruma göre) + CRM geçmişi + KVKK salt-okunur özet.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Phone, CheckCircle2, XCircle, CalendarPlus } from 'lucide-react';
import { toast } from 'sonner';

import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/core/ConfirmDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';

import { randevuApi } from '@/lib/api/endpoints';
import { ApiRequestError } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { kendiIsleminiIsaretle } from '../lib/realtime-randevu';
import type { RandevuDetayDto, RandevuSebep } from '../types';

const DURUM_BADGE: Record<string, { variant: 'aktif' | 'beklemede' | 'donduruldu' | 'pasif'; label: string }> = {
  beklemede: { variant: 'beklemede', label: 'Onay Bekliyor' },
  aktif: { variant: 'aktif', label: 'Aktif' },
  tamamlandi: { variant: 'aktif', label: 'Tamamlandı' },
  gelmedi: { variant: 'donduruldu', label: 'Gelmedi' },
  iptal: { variant: 'pasif', label: 'İptal' },
};

function bugunYMD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hataMesaji(e: unknown, varsayilan: string): string {
  return e instanceof ApiRequestError ? e.body.message || varsayilan : varsayilan;
}

export interface RandevuDetayDrawerProps {
  randevuId: string | null;
  onOpenChange(open: boolean): void;
  onDuzenle(detay: RandevuDetayDto): void;
}

export function RandevuDetayDrawer({ randevuId, onOpenChange, onDuzenle }: RandevuDetayDrawerProps) {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const [iptalOnayAcik, setIptalOnayAcik] = useState(false);
  const [reddetAcik, setReddetAcik] = useState(false);
  const [reddetSebep, setReddetSebep] = useState('');
  const [tamamlaAcik, setTamamlaAcik] = useState(false);
  const [gelmediAcik, setGelmediAcik] = useState(false);

  const canDuzenle = ability.can('randevu.randevu.duzenle');
  const canIptal = ability.can('randevu.randevu.iptal');

  const { data: detay, isLoading } = useQuery({
    queryKey: queryKeys.randevu.detay(randevuId ?? 'yok'),
    queryFn: () => randevuApi.detay(randevuId!) as Promise<RandevuDetayDto>,
    enabled: !!randevuId,
  });

  function invalidateVeKapat() {
    void queryClient.invalidateQueries({ queryKey: ['randevu'] });
    onOpenChange(false);
  }

  const onaylaMutation = useMutation({
    mutationFn: () => randevuApi.onayla(randevuId!),
    onSuccess: () => { if (randevuId) kendiIsleminiIsaretle(randevuId); toast.success('Randevu onaylandı'); invalidateVeKapat(); },
    onError: (e) => toast.error(hataMesaji(e, 'Onaylanamadı')),
  });

  const reddetMutation = useMutation({
    mutationFn: () => randevuApi.reddet(randevuId!, { sebep: reddetSebep || null }),
    onSuccess: () => { if (randevuId) kendiIsleminiIsaretle(randevuId); toast.success('Randevu reddedildi'); setReddetAcik(false); setReddetSebep(''); invalidateVeKapat(); },
    onError: (e) => toast.error(hataMesaji(e, 'Reddedilemedi')),
  });

  const iptalMutation = useMutation({
    mutationFn: () => randevuApi.iptal(randevuId!),
    onSuccess: () => { if (randevuId) kendiIsleminiIsaretle(randevuId); toast.success('Randevu iptal edildi'); invalidateVeKapat(); },
    onError: (e) => toast.error(hataMesaji(e, 'İptal edilemedi')),
  });

  if (!randevuId) return null;

  const bugunMu = detay ? detay.tarih <= bugunYMD() : false;
  const durum = detay?.durum;

  return (
    <>
      <Sheet open={!!randevuId} onOpenChange={onOpenChange}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Randevu Detayı</SheetTitle>
          </SheetHeader>

          {isLoading || !detay ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-6 rounded-sm" />)}
            </div>
          ) : (
            <div className="flex-1 space-y-5 overflow-y-auto">
              <div className="flex items-center justify-between rounded-md bg-core-surface-2/60 p-3">
                <Badge variant={DURUM_BADGE[detay.durum]?.variant ?? 'pasif'} dot>
                  {DURUM_BADGE[detay.durum]?.label ?? detay.durum}
                </Badge>
                <span className="text-xs text-core-muted">{detay.tarih} · {detay.saat}–{detay.bitisSaat}</span>
              </div>

              <section className="space-y-1">
                <p className="text-xs font-medium uppercase text-core-muted">Kişi Bilgisi</p>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-core-fg">{detay.kisiAd} {detay.kisiSoyad}</p>
                  <a
                    href={`tel:${detay.telefon}`}
                    className="inline-flex items-center gap-1 text-sm text-core-accent hover:underline"
                  >
                    <Phone className="h-3.5 w-3.5" /> {detay.telefon}
                  </a>
                </div>
              </section>

              <section className="space-y-1">
                <p className="text-xs font-medium uppercase text-core-muted">Randevu Bilgisi</p>
                <p className="text-sm text-core-fg">Sebep: {detay.sebep ?? detay.digerSebep ?? '—'}</p>
                {detay.calisan && <p className="text-sm text-core-fg">Çalışan: {detay.calisan}</p>}
                {!!detay.etiketler.length && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {detay.etiketler.map((e) => (
                      <Badge key={e.id} variant="beklemede">{e.ad}</Badge>
                    ))}
                  </div>
                )}
                {detay.not && <p className="pt-1 text-sm text-core-muted">Not: &ldquo;{detay.not}&rdquo;</p>}
              </section>

              <section className="space-y-1">
                <p className="text-xs font-medium uppercase text-core-muted">Kayıt</p>
                <p className="text-sm text-core-fg">
                  Kaynak: {detay.kaynak === 'panel' ? 'Panel' : 'Web sitesi'} · Oluşturan: {detay.olusturan}
                </p>
              </section>

              <section className="space-y-1">
                <p className="text-xs font-medium uppercase text-core-muted">KVKK</p>
                <p className="text-sm text-core-fg">
                  Aydınlatma {detay.kvkk.aydinlatma.onay ? '✓' : '—'} · Açık Rıza{' '}
                  {detay.kvkk.acikRiza.onay === null ? 'gerekmedi' : detay.kvkk.acikRiza.onay ? '✓' : '—'}
                </p>
              </section>

              {detay.tamamlama && (
                <section className="space-y-1 rounded-md border border-core-border bg-core-surface-2/40 p-3">
                  <p className="text-xs font-medium uppercase text-core-muted">
                    {detay.durum === 'tamamlandi' ? 'Tamamlama' : 'Gelmedi Kaydı'}
                  </p>
                  <p className="text-sm text-core-fg">
                    {detay.tamamlama.tamamlayan ?? '—'} · {detay.tamamlama.tarih ? new Date(detay.tamamlama.tarih).toLocaleString('tr-TR') : ''}
                  </p>
                  {detay.tamamlama.not && <p className="text-sm text-core-muted">Not: &ldquo;{detay.tamamlama.not}&rdquo;</p>}
                  {detay.tamamlama.takipRandevuId && (
                    <p className="flex items-center gap-1 text-sm text-core-accent">
                      <CalendarPlus className="h-3.5 w-3.5" /> Takip randevusu oluşturuldu
                    </p>
                  )}
                </section>
              )}

              {!!detay.gecmisRandevular.length && (
                <section className="space-y-1">
                  <p className="text-xs font-medium uppercase text-core-muted">Geçmiş Randevular (aynı kişi)</p>
                  <div className="space-y-1">
                    {detay.gecmisRandevular.map((g) => (
                      <p key={g.id} className="text-xs text-core-muted">
                        {g.tarih} {g.sebep ? `· ${g.sebep}` : ''} · {DURUM_BADGE[g.durum]?.label ?? g.durum}
                      </p>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {detay && (
            <SheetFooter>
              {durum === 'beklemede' && (
                <>
                  {canIptal && (
                    <Button variant="destructive" size="md" onClick={() => setReddetAcik(true)}>
                      <XCircle className="h-4 w-4" /> Reddet
                    </Button>
                  )}
                  {canDuzenle && (
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={onaylaMutation.isPending}
                      onClick={() => onaylaMutation.mutate()}
                    >
                      {onaylaMutation.isPending && <Spinner className="mr-1" />}
                      <CheckCircle2 className="h-4 w-4" /> Onayla
                    </Button>
                  )}
                </>
              )}
              {(durum === 'beklemede' || durum === 'aktif') && canDuzenle && (
                <Button variant="secondary" size="md" onClick={() => onDuzenle(detay)}>
                  Düzenle
                </Button>
              )}
              {durum === 'aktif' && bugunMu && canDuzenle && (
                <>
                  <Button variant="secondary" size="md" onClick={() => setGelmediAcik(true)}>
                    Gelmedi
                  </Button>
                  <Button variant="primary" size="md" onClick={() => setTamamlaAcik(true)}>
                    Tamamlandı
                  </Button>
                </>
              )}
              {durum === 'aktif' && canIptal && (
                <Button variant="destructive" size="md" onClick={() => setIptalOnayAcik(true)}>
                  İptal Et
                </Button>
              )}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={iptalOnayAcik}
        onOpenChange={setIptalOnayAcik}
        baslik="Randevuyu iptal et"
        aciklama="Bu randevuyu iptal etmek istediğinizden emin misiniz?"
        onayButonu="İptal Et"
        yikici
        islem={iptalMutation.isPending}
        onConfirm={() => iptalMutation.mutate()}
      />

      <Dialog open={reddetAcik} onOpenChange={(o) => { setReddetAcik(o); if (!o) setReddetSebep(''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Randevu talebini reddet</DialogTitle></DialogHeader>
          <Input
            placeholder="Reddetme sebebi (opsiyonel)"
            value={reddetSebep}
            onChange={(e) => setReddetSebep(e.target.value)}
          />
          <DialogFooter>
            <Button variant="secondary" onClick={() => setReddetAcik(false)}>Vazgeç</Button>
            <Button variant="destructive" disabled={reddetMutation.isPending} onClick={() => reddetMutation.mutate()}>
              {reddetMutation.isPending && <Spinner className="mr-1" />} Reddet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {detay && (
        <TamamlaDialog
          open={tamamlaAcik}
          onOpenChange={setTamamlaAcik}
          randevuId={detay.id}
          varsayilanSebepId={detay.sebepId}
          onBasarili={invalidateVeKapat}
        />
      )}
      {detay && (
        <GelmediDialog open={gelmediAcik} onOpenChange={setGelmediAcik} randevuId={detay.id} onBasarili={invalidateVeKapat} />
      )}
    </>
  );
}

// ── Tamamlandı dialog'u (+ opsiyonel takip randevusu) ───────────────────────

function TamamlaDialog({
  open,
  onOpenChange,
  randevuId,
  varsayilanSebepId,
  onBasarili,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  randevuId: string;
  varsayilanSebepId: string | null;
  onBasarili(): void;
}) {
  const [not, setNot] = useState('');
  const [takipAcik, setTakipAcik] = useState(false);
  const [takipTarih, setTakipTarih] = useState('');
  const [takipSaat, setTakipSaat] = useState('');
  const [takipSebepId, setTakipSebepId] = useState(varsayilanSebepId ?? '');

  const { data: sebepler } = useQuery({
    queryKey: queryKeys.randevu.sebepler(),
    queryFn: () => randevuApi.sebepler.liste() as Promise<RandevuSebep[]>,
    enabled: open,
  });

  const mutation = useMutation({
    mutationFn: () =>
      randevuApi.tamamla(randevuId, {
        tamamlamaNotu: not || null,
        takipRandevusu: takipAcik && takipTarih && takipSaat ? { tarih: takipTarih, saat: takipSaat, sebepId: takipSebepId || null } : null,
      }),
    onSuccess: () => { kendiIsleminiIsaretle(randevuId); toast.success('Randevu tamamlandı'); onBasarili(); },
    onError: (e) => toast.error(hataMesaji(e, 'Tamamlanamadı')),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !mutation.isPending && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Randevu Tamamlandı</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-core-fg">Tamamlama Notu</label>
            <textarea
              value={not}
              onChange={(e) => setNot(e.target.value)}
              rows={3}
              placeholder="Opsiyonel not"
              className="flex w-full resize-none rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm text-core-fg placeholder:text-core-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-core-fg">
            <Checkbox checked={takipAcik} onCheckedChange={(c) => setTakipAcik(!!c)} />
            Takip randevusu oluştur
          </label>
          {takipAcik && (
            <div className="space-y-2 rounded-md border border-core-border bg-core-surface-2/40 p-3">
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" value={takipTarih} onChange={(e) => setTakipTarih(e.target.value)} />
                <Input type="time" value={takipSaat} onChange={(e) => setTakipSaat(e.target.value)} />
              </div>
              <Select value={takipSebepId} onValueChange={setTakipSebepId}>
                <SelectTrigger><SelectValue placeholder="Sebep (ön-tanımlı)" /></SelectTrigger>
                <SelectContent>
                  {sebepler?.filter((s) => s.aktif).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.ad}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>İptal</Button>
          <Button
            variant="primary"
            disabled={mutation.isPending || (takipAcik && (!takipTarih || !takipSaat))}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending && <Spinner className="mr-1" />} Tamamlandı
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Gelmedi dialog'u ─────────────────────────────────────────────────────────

function GelmediDialog({
  open,
  onOpenChange,
  randevuId,
  onBasarili,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  randevuId: string;
  onBasarili(): void;
}) {
  const [not, setNot] = useState('');

  const mutation = useMutation({
    mutationFn: () => randevuApi.gelmedi(randevuId, { not: not || null }),
    onSuccess: () => { kendiIsleminiIsaretle(randevuId); toast.success('Randevu "gelmedi" olarak işaretlendi'); onBasarili(); },
    onError: (e) => toast.error(hataMesaji(e, 'İşaretlenemedi')),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !mutation.isPending && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Randevuya Gelmedi</DialogTitle></DialogHeader>
        <p className="text-sm text-core-muted">Bu randevu &ldquo;gelmedi&rdquo; olarak işaretlenecek.</p>
        <Input placeholder="Not (opsiyonel)" value={not} onChange={(e) => setNot(e.target.value)} />
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>İptal</Button>
          <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Spinner className="mr-1" />} Gelmedi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
