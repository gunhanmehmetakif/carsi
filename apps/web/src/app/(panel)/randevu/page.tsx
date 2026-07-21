'use client';

/**
 * Randevu — Hub (/randevu) · PRD "Frontend Sayfaları §1" + Not #29.
 *
 * BESPOKE — jenerik `ModulNabizSayfasi` KULLANILMAZ (MODULE-STANDARD §1.18
 * muafiyeti, PRD Not #29).
 *
 * 2026-07-21 yeniden tasarım (kullanıcı kararı): iki-sütunlu düzen — solda
 * mini takvim + (yalnız onayModu=manuel iken) bekleyen Talepler kartı, sağda
 * seçili günden itibaren çoklu-gün randevu ajandası. Görsel dil tümüyle
 * Core token'lar (DESIGN.md) — 5'li KPI şeridi ve eski boş-slot paneli
 * kaldırıldı. Ajanda için yeni backend YOK: mevcut `GET /randevu/liste`
 * (`baslangic`+`siralama=tarih_asc`) tarihe göre gruplanarak kullanılıyor.
 * Talepler kartındaki satıra tıklamak `RandevuDetayDrawer`'ı açar — Onayla/
 * Reddet zaten o drawer'ın footer'ında (beklemede durumu), bu yüzden kartta
 * ayrı aksiyon butonu yok.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Hourglass, CalendarDays } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import { useRandevuRealtime } from '@/modules/randevu/lib/realtime-randevu';
import { RandevuFormDialog } from '@/modules/randevu/components/RandevuFormDialog';
import { RandevuDetayDrawer } from '@/modules/randevu/components/RandevuDetayDrawer';
import { RandevuAltNav } from '@/modules/randevu/components/RandevuAltNav';
import type { RandevuTakvim, RandevuAyar, RandevuListeSatiri, RandevuListeMeta, RandevuDetayDto } from '@/modules/randevu/types';

function bugunYMD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ayEkle(ay: string, delta: number): string {
  const [y, m] = ay.split('-').map(Number);
  const d = new Date(Date.UTC(y!, (m ?? 1) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const AY_ADLARI = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

const HAFTA_KISA = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function gunAdiKisa(tarih: string): string {
  const [y, m, d] = tarih.split('-').map(Number);
  const gun = new Date(Date.UTC(y!, (m ?? 1) - 1, d)).getUTCDay();
  return HAFTA_KISA[gun]!;
}

function gunGrupla(satirlar: RandevuListeSatiri[]): { tarih: string; satirlar: RandevuListeSatiri[] }[] {
  const map = new Map<string, RandevuListeSatiri[]>();
  for (const s of satirlar) {
    const grup = map.get(s.tarih);
    if (grup) grup.push(s);
    else map.set(s.tarih, [s]);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tarih, gunSatirlari]) => ({ tarih, satirlar: gunSatirlari }));
}

export default function RandevuHubSayfasi() {
  const ability = useAbility();
  const canGoruntule = ability.can('randevu.takvim.goruntule');
  const canOlustur = ability.can('randevu.randevu.olustur');

  const bugun = bugunYMD();
  const [ay, setAy] = useState(bugun.slice(0, 7));
  const [seciliGun, setSeciliGun] = useState(bugun);

  const [formAcik, setFormAcik] = useState(false);
  const [formPrefill, setFormPrefill] = useState<{ tarih: string; saat: string }>({ tarih: bugun, saat: '' });
  const [duzenlenecek, setDuzenlenecek] = useState<RandevuDetayDto | null>(null);
  const [detayId, setDetayId] = useState<string | null>(null);
  // Mobil: takvim sayfa içinde değil, sağ-alt yuvarlak butonla açılan sheet'te (aşağıda).
  const [takvimAcikMobil, setTakvimAcikMobil] = useState(false);

  useRandevuRealtime('hub');

  const { data: takvim, isLoading: takvimYukleniyor } = useQuery({
    queryKey: queryKeys.randevu.takvim(ay),
    queryFn: () => randevuApi.takvim(ay) as Promise<RandevuTakvim>,
    enabled: canGoruntule,
  });

  const { data: ayar } = useQuery({
    queryKey: queryKeys.randevu.ayar(),
    queryFn: () => randevuApi.ayarlar.getir() as Promise<RandevuAyar>,
    enabled: canGoruntule,
  });

  const talepGoster = canGoruntule && ayar?.onayModu === 'manuel';
  const talepParams = { sayfa: 1, adet: 50 };
  const { data: talepler, isLoading: taleplerYukleniyor } = useQuery({
    queryKey: queryKeys.randevu.talepler(talepParams),
    queryFn: async () => {
      const res = await randevuApi.talepler(talepParams);
      return res as { data: RandevuListeSatiri[]; meta?: RandevuListeMeta };
    },
    enabled: talepGoster,
  });

  const ajandaParams = { baslangic: seciliGun, durum: 'aktif', siralama: 'tarih_asc', adet: 100 };
  const { data: ajanda, isLoading: ajandaYukleniyor } = useQuery({
    queryKey: queryKeys.randevu.liste(ajandaParams),
    queryFn: async () => {
      const res = await randevuApi.liste(ajandaParams);
      return res as { data: RandevuListeSatiri[] };
    },
    enabled: canGoruntule,
  });

  const gunHucreleri = useMemo(() => {
    const [yStr, mStr] = ay.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const ilkGun = new Date(Date.UTC(y, m - 1, 1));
    const ayGunSayisi = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const bosBaslangic = ilkGun.getUTCDay(); // 0=Pazar
    const hucreler: { tarih: string | null }[] = [];
    for (let i = 0; i < bosBaslangic; i++) hucreler.push({ tarih: null });
    for (let g = 1; g <= ayGunSayisi; g++) {
      hucreler.push({ tarih: `${yStr}-${mStr}-${String(g).padStart(2, '0')}` });
    }
    return hucreler;
  }, [ay]);

  const gunGruplari = useMemo(() => gunGrupla(ajanda?.data ?? []), [ajanda]);

  const bekleyenSayisi = talepler?.meta?.toplam ?? talepler?.data.length ?? 0;
  const dikkatSeviyesi: 'notr' | 'uyari' | 'kritik' = bekleyenSayisi === 0 ? 'notr' : bekleyenSayisi > 5 ? 'kritik' : 'uyari';

  // Takvim içeriği masaüstünde sol sütunda satır-içi, mobilde sağ-alt yuvarlak
  // butonla açılan Sheet içinde — aynı JSX iki yerde de kullanılır (bkz. render).
  const takvimIcerik = (
    <>
      <div className="mb-3 flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={() => setAy((a) => ayEkle(a, -1))} aria-label="Önceki ay">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="font-display text-sm font-semibold text-core-fg">
          {AY_ADLARI[Number(ay.split('-')[1]) - 1]} {ay.split('-')[0]}
        </p>
        <Button variant="ghost" size="sm" onClick={() => setAy((a) => ayEkle(a, 1))} aria-label="Sonraki ay">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {takvimYukleniyor ? (
        <Skeleton className="h-64 rounded-md" />
      ) : (
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'].map((g) => (
            <div key={g} className="py-1 font-medium text-core-muted">{g}</div>
          ))}
          {gunHucreleri.map((h, i) => {
            if (!h.tarih) return <div key={`bos-${i}`} />;
            const gunBilgisi = takvim?.gunler[h.tarih];
            const bugunMu = h.tarih === bugun;
            const seciliMi = h.tarih === seciliGun;
            return (
              <button
                key={h.tarih}
                type="button"
                onClick={() => {
                  setSeciliGun(h.tarih!);
                  setTakvimAcikMobil(false);
                }}
                className={cn(
                  'flex aspect-square flex-col items-center justify-center gap-0.5 rounded-sm border text-sm transition-colors',
                  seciliMi
                    ? 'border-core-accent bg-core-accent-soft font-semibold text-core-fg'
                    : 'border-transparent hover:bg-core-surface-2',
                  bugunMu && !seciliMi && 'ring-1 ring-core-accent/50',
                )}
              >
                <span>{Number(h.tarih.slice(-2))}</span>
                {gunBilgisi && gunBilgisi.randevuSayisi > 0 && (
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      gunBilgisi.dolu ? 'bg-core-danger' : 'bg-core-accent',
                    )}
                    aria-hidden
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {canOlustur && (
        <Button
          variant="primary"
          size="sm"
          className="mt-3 w-full"
          onClick={() => {
            setFormPrefill({ tarih: seciliGun, saat: '' });
            setDuzenlenecek(null);
            setFormAcik(true);
            setTakvimAcikMobil(false);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Randevu Ekle
        </Button>
      )}
    </>
  );

  if (!canGoruntule) {
    return (
      <div className="space-y-6">
        <div className="rounded-md border border-core-border bg-core-surface p-6">
          <p className="text-sm text-core-muted">Bu sayfaya erişim yetkiniz yok.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {canOlustur && (
        <Button
          variant="primary"
          size="md"
          className="w-full lg:hidden"
          onClick={() => {
            setFormPrefill({ tarih: seciliGun, saat: '' });
            setDuzenlenecek(null);
            setFormAcik(true);
          }}
        >
          <Plus className="h-4 w-4" /> Randevu Ekle
        </Button>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Sol sütun: mini takvim (yalnız masaüstü) + (koşullu) talepler */}
        <div className="order-2 space-y-4 lg:order-1 lg:col-span-1">
          <div className="hidden rounded-md border border-core-border bg-core-surface p-4 lg:block">
            {takvimIcerik}
          </div>

          {talepGoster && (
            <div
              className={cn(
                'rounded-md border p-4',
                dikkatSeviyesi === 'notr' && 'border-core-border bg-core-surface',
                dikkatSeviyesi === 'uyari' && 'border-core-warn motion-reduce:bg-core-warn-soft motion-safe:animate-talep-blink-warn',
                dikkatSeviyesi === 'kritik' && 'border-core-danger motion-reduce:bg-core-danger-soft motion-safe:animate-talep-blink-danger',
              )}
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Hourglass
                    className={cn(
                      'h-4 w-4',
                      dikkatSeviyesi === 'notr' && 'text-core-muted',
                      dikkatSeviyesi === 'uyari' && 'text-core-warn',
                      dikkatSeviyesi === 'kritik' && 'text-core-danger',
                    )}
                    aria-hidden
                  />
                  <p className="font-display text-sm font-semibold text-core-fg">Talepler</p>
                </div>
                {bekleyenSayisi > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-semibold',
                      dikkatSeviyesi === 'uyari' && 'bg-core-warn-soft text-core-warn',
                      dikkatSeviyesi === 'kritik' && 'bg-core-danger-soft text-core-danger',
                    )}
                  >
                    {bekleyenSayisi}
                  </span>
                )}
              </div>

              {taleplerYukleniyor ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-12 rounded-sm" />)}
                </div>
              ) : bekleyenSayisi === 0 ? (
                <EmptyState ikon={Hourglass} baslik="Bekleyen talep yok" className="py-6" />
              ) : (
                <>
                  <div className="max-h-[280px] space-y-1.5 overflow-y-auto">
                    {talepler?.data.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setDetayId(r.id)}
                        className="flex w-full flex-col gap-0.5 rounded-sm border border-core-border p-1.5 text-left transition-colors hover:bg-core-surface-2"
                      >
                        <span className="font-mono text-xs text-core-muted">{r.tarih} · {r.saat}</span>
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-base text-core-fg">{r.kisiAd} {r.kisiSoyad}</span>
                          <Badge variant="beklemede">{r.sebep ?? '—'}</Badge>
                        </span>
                      </button>
                    ))}
                  </div>
                  <Link href="/randevu/talepler" className="mt-2 inline-block text-xs text-core-accent hover:underline">
                    Tümünü gör →
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        {/* Sağ sütun: seçili günden itibaren çoklu-gün ajanda (mobilde en üstte) */}
        <div className="order-1 space-y-6 lg:order-2 lg:col-span-2">
          <RandevuAltNav />

          {ajandaYukleniyor ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20 rounded-md" />)}
            </div>
          ) : gunGruplari.length === 0 ? (
            <div className="rounded-md border border-core-border bg-core-surface p-4">
              <EmptyState
                ikon={CalendarDays}
                baslik="Randevu kaydı yok"
                aciklama={`${seciliGun} tarihinden itibaren planlanmış randevu bulunmuyor.`}
              />
            </div>
          ) : (
            gunGruplari.map((grup, i) => (
              <div key={grup.tarih} className={cn(i > 0 && 'border-t border-core-border pt-6')}>
                <div className="mb-3 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-core-fg">{Number(grup.tarih.slice(-2))}</span>
                  <span className="font-display text-sm font-medium text-core-accent">{gunAdiKisa(grup.tarih)}</span>
                </div>
                <div className="space-y-2">
                  {grup.satirlar.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDetayId(r.id)}
                      className="flex w-full items-center gap-3 rounded-md border border-core-border bg-core-surface p-3 text-left transition-colors hover:border-core-accent/30"
                    >
                      <div className="flex w-20 flex-none flex-col">
                        <span className="font-mono text-base font-semibold text-core-fg">{r.saat}</span>
                        <span className="font-mono text-xs text-core-muted">– {r.bitisSaat}</span>
                      </div>
                      <div className="min-w-0 flex-1 border-l border-core-border pl-3">
                        <p className="text-base font-medium text-core-accent">{r.sebep ?? '—'}</p>
                        <p className="truncate font-display text-lg font-semibold text-core-fg">{r.kisiAd} {r.kisiSoyad}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-core-muted">{r.kaynak === 'panel' ? 'Panel' : 'Web sitesi'}</span>
                          {r.etiketler.map((e) => (
                            <Badge key={e.id} variant="pasif">{e.ad}</Badge>
                          ))}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Mobil: takvim sayfa içinde değil — sağ-alt yuvarlak buton açar (Sheet). */}
      {!takvimAcikMobil && (
        <button
          type="button"
          onClick={() => setTakvimAcikMobil(true)}
          aria-label="Takvimi aç"
          className="fixed bottom-24 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-core-accent text-white shadow-[0_8px_24px_rgba(16,24,40,.25)] transition-transform active:scale-95 lg:hidden"
        >
          <CalendarDays className="h-6 w-6" aria-hidden />
        </button>
      )}

      <Sheet open={takvimAcikMobil} onOpenChange={setTakvimAcikMobil}>
        <SheetContent className="max-w-full sm:max-w-[420px]">
          <SheetHeader>
            <SheetTitle>Takvim</SheetTitle>
          </SheetHeader>
          {takvimIcerik}
        </SheetContent>
      </Sheet>

      <RandevuFormDialog
        open={formAcik}
        onOpenChange={setFormAcik}
        duzenlenecek={duzenlenecek}
        baslangicTarih={formPrefill.tarih}
        baslangicSaat={formPrefill.saat}
      />
      <RandevuDetayDrawer
        randevuId={detayId}
        onOpenChange={(o) => !o && setDetayId(null)}
        onDuzenle={(detay) => {
          setDetayId(null);
          setDuzenlenecek(detay);
          setFormAcik(true);
        }}
      />
    </div>
  );
}
