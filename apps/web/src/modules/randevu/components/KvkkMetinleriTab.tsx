'use client';

/**
 * Randevu Ayarları — KVKK Metinleri (İçerik Yönetimi) · PRD §8.
 *
 * R2/R3 sıralama kararı: randevu oluşturma KVKK onayına bağımlı olduğundan temel
 * "yayında getir / yeni sürüm yayınla" mekaniği R2'de kuruldu (bkz. randevu.service.ts
 * dosya başı notu). R3: aktif dillere göre dil seçici — her dil bağımsız sürümlenir
 * (PRD Not #27); yayında metni olmayan aktif diller için eksik-çeviri uyarısı.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuDil, RandevuKvkkDto, RandevuKvkkTurBilgisi } from '../types';

const TURLER: { key: 'aydinlatma' | 'acikRiza'; tur: 'aydinlatma' | 'acik_riza'; baslik: string; aciklama: string }[] = [
  { key: 'aydinlatma', tur: 'aydinlatma', baslik: 'Aydınlatma Metni', aciklama: 'Her randevuda onaylanması zorunlu metin.' },
  { key: 'acikRiza', tur: 'acik_riza', baslik: 'Açık Rıza Metni', aciklama: 'Yalnız özel nitelikli (sağlık vb.) sebeplerde zorunlu.' },
];

export function KvkkMetinleriTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const { data: diller } = useQuery({
    queryKey: queryKeys.randevu.diller(),
    queryFn: () => randevuApi.diller.liste() as Promise<RandevuDil[]>,
    enabled: canYonet,
  });
  const aktifDiller = (diller ?? []).filter((d) => d.aktif);

  const [dil, setDil] = useState<string>('tr');
  const dilKodu = aktifDiller.some((d) => d.dilKodu === dil) ? dil : (aktifDiller[0]?.dilKodu ?? 'tr');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.randevu.kvkk(dilKodu),
    queryFn: () => randevuApi.kvkk.getir(dilKodu) as Promise<RandevuKvkkDto>,
    enabled: canYonet,
  });

  const yayinlaMutation = useMutation({
    mutationFn: (body: { tur: 'aydinlatma' | 'acik_riza'; icerik: string; dilKodu: string }) => randevuApi.kvkk.yayinla(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.kvkk(dilKodu) });
      toast.success('Yeni sürüm yayınlandı');
    },
    onError: () => toast.error('Metin yayınlanamadı'),
  });

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  const eksikBaslıklar = TURLER.filter((t) => data?.[t.key]?.yayinda?.kaynak !== 'firma').map((t) => t.baslik);

  return (
    <div className="max-w-2xl space-y-4">
      {aktifDiller.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-core-muted">Dil</span>
          <Select value={dilKodu} onValueChange={setDil}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {aktifDiller.map((d) => (
                <SelectItem key={d.dilKodu} value={d.dilKodu}>
                  {d.ad} ({d.dilKodu.toUpperCase()})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {eksikBaslıklar.length > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-core-warn-soft bg-core-warn-soft px-3 py-2 text-sm text-core-warn">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <span>Bu dilde firma metni eksik: {eksikBaslıklar.join(', ')} — platform varsayılanından (varsa) gösteriliyor.</span>
        </div>
      )}

      {TURLER.map(({ key, tur, baslik, aciklama }) => (
        <KvkkMetinKarti
          key={key}
          baslik={baslik}
          aciklama={aciklama}
          bilgi={data?.[key]}
          canYonet={canYonet}
          gonderiliyor={yayinlaMutation.isPending}
          onYayinla={(icerik) => yayinlaMutation.mutate({ tur, icerik, dilKodu })}
        />
      ))}
    </div>
  );
}

function KvkkMetinKarti({
  baslik,
  aciklama,
  bilgi,
  canYonet,
  gonderiliyor,
  onYayinla,
}: {
  baslik: string;
  aciklama: string;
  bilgi?: RandevuKvkkTurBilgisi;
  canYonet: boolean;
  gonderiliyor: boolean;
  onYayinla: (icerik: string) => void;
}) {
  const [metin, setMetin] = useState(bilgi?.yayinda?.icerik ?? '');
  const [duzenleniyor, setDuzenleniyor] = useState(false);
  const aktifMetin = duzenleniyor ? metin : (bilgi?.yayinda?.icerik ?? '');

  return (
    <div className="space-y-2 rounded-md border border-core-border bg-core-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-medium text-core-fg">{baslik}</p>
          <p className="text-xs text-core-muted">{aciklama}</p>
        </div>
        {bilgi?.yayinda ? (
          <Badge variant={bilgi.yayinda.kaynak === 'firma' ? 'aktif' : 'beklemede'}>
            {bilgi.yayinda.kaynak === 'firma' ? `v${bilgi.yayinda.versiyonNo} · Firma` : 'Platform varsayılanı'}
          </Badge>
        ) : (
          <Badge variant="pasif">Yayında metin yok</Badge>
        )}
      </div>

      <textarea
        value={aktifMetin}
        onChange={(e) => {
          setDuzenleniyor(true);
          setMetin(e.target.value);
        }}
        rows={5}
        placeholder="Metni buraya yazın…"
        disabled={!canYonet}
        className="flex w-full resize-y rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm text-core-fg placeholder:text-core-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 disabled:opacity-50"
      />

      {canYonet && (
        <div className="flex justify-end gap-2">
          {duzenleniyor && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDuzenleniyor(false);
                setMetin(bilgi?.yayinda?.icerik ?? '');
              }}
            >
              Vazgeç
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={gonderiliyor || !aktifMetin.trim() || aktifMetin === bilgi?.yayinda?.icerik}
            onClick={() => {
              onYayinla(aktifMetin.trim());
              setDuzenleniyor(false);
            }}
          >
            <FileText className="h-4 w-4" />
            Yeni Sürüm Yayınla
          </Button>
        </div>
      )}
    </div>
  );
}
