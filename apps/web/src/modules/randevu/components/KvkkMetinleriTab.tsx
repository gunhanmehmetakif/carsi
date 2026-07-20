'use client';

/**
 * Randevu Ayarları — KVKK Metinleri (İçerik Yönetimi) · PRD §8.
 *
 * R2/R3 sıralama kararı: randevu oluşturma KVKK onayına bağımlı olduğundan temel
 * "yayında getir / yeni sürüm yayınla" mekaniği R2'de kuruldu (bkz. randevu.service.ts
 * dosya başı notu). Bu sekme o mekaniğin MİNİMAL panel yüzüdür — yalnız tek dil (tr),
 * yayınla + mevcut yayında metni gösterir. R3 kapsamında kalanlar: sürüm geçmişi
 * listesi/karşılaştırma, çoklu dil sekmesi, platform varsayılan süper-admin ekranı,
 * eksik çeviri uyarısı.
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuKvkkDto, RandevuKvkkTurBilgisi } from '../types';

const TURLER: { key: 'aydinlatma' | 'acikRiza'; tur: 'aydinlatma' | 'acik_riza'; baslik: string; aciklama: string }[] = [
  { key: 'aydinlatma', tur: 'aydinlatma', baslik: 'Aydınlatma Metni', aciklama: 'Her randevuda onaylanması zorunlu metin.' },
  { key: 'acikRiza', tur: 'acik_riza', baslik: 'Açık Rıza Metni', aciklama: 'Yalnız özel nitelikli (sağlık vb.) sebeplerde zorunlu.' },
];

export function KvkkMetinleriTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.randevu.kvkk('tr'),
    queryFn: () => randevuApi.kvkk.getir('tr') as Promise<RandevuKvkkDto>,
    enabled: canYonet,
  });

  const yayinlaMutation = useMutation({
    mutationFn: (body: { tur: 'aydinlatma' | 'acik_riza'; icerik: string; dilKodu: string }) => randevuApi.kvkk.yayinla(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.kvkk('tr') });
      toast.success('Yeni sürüm yayınlandı');
    },
    onError: () => toast.error('Metin yayınlanamadı'),
  });

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  return (
    <div className="max-w-2xl space-y-6">
      {TURLER.map(({ key, tur, baslik, aciklama }) => (
        <KvkkMetinKarti
          key={key}
          baslik={baslik}
          aciklama={aciklama}
          bilgi={data?.[key]}
          canYonet={canYonet}
          gonderiliyor={yayinlaMutation.isPending}
          onYayinla={(icerik) => yayinlaMutation.mutate({ tur, icerik, dilKodu: 'tr' })}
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
