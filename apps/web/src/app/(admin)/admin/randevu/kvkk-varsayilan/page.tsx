'use client';

/**
 * /admin/randevu/kvkk-varsayilan — Platform Varsayılan KVKK Metni (super_admin).
 * PRD §FRONTEND 6b: firmadan bağımsız, `tenant_id NULL` satırlar (`prisma.admin`,
 * audit'li). Firma kendi metnini yayınlayana kadar servis edilen köprü metin.
 * Erişim: middleware.ts `kb_role !== 'platform_admin'` kontrolü (ek guard gerekmez).
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { DESTEKLENEN_DILLER, type DesteklenenDilKodu } from '@/modules/randevu/lib/dil-sabitleri';
import type { RandevuKvkkVarsayilanDto, RandevuKvkkVarsayilanTurBilgisi } from '@/modules/randevu/types';

const TURLER: { key: 'aydinlatma' | 'acikRiza'; tur: 'aydinlatma' | 'acik_riza'; baslik: string; aciklama: string }[] = [
  { key: 'aydinlatma', tur: 'aydinlatma', baslik: 'Aydınlatma Metni', aciklama: 'Firma kendi metnini yayınlamadıysa servis edilir.' },
  { key: 'acikRiza', tur: 'acik_riza', baslik: 'Açık Rıza Metni', aciklama: 'Firma kendi metnini yayınlamadıysa servis edilir.' },
];

export default function KvkkVarsayilanPage() {
  const queryClient = useQueryClient();
  const [dilKodu, setDilKodu] = useState<DesteklenenDilKodu>('tr');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.randevu.kvkkVarsayilan(dilKodu),
    queryFn: () => randevuApi.kvkkVarsayilan.getir(dilKodu) as Promise<RandevuKvkkVarsayilanDto>,
  });

  const yayinlaMutation = useMutation({
    mutationFn: (body: { tur: 'aydinlatma' | 'acik_riza'; icerik: string; dilKodu: string }) =>
      randevuApi.kvkkVarsayilan.yayinla(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.kvkkVarsayilan(dilKodu) });
      toast.success('Yeni platform sürümü yayınlandı');
    },
    onError: () => toast.error('Metin yayınlanamadı'),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Platform Varsayılan KVKK Metni"
        aciklama="Randevu modülü — firma kendi metnini yayınlayana kadar servis edilen köprü metin."
        geri={{ yol: '/admin/moduller/randevu' }}
      />

      <div className="flex items-center gap-2">
        <span className="text-sm text-core-muted">Dil</span>
        <Select value={dilKodu} onValueChange={(v) => setDilKodu(v as DesteklenenDilKodu)}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DESTEKLENEN_DILLER.map((d) => (
              <SelectItem key={d.kod} value={d.kod}>
                {d.ad} ({d.kod.toUpperCase()})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 rounded-md" />
      ) : (
        <div className="max-w-2xl space-y-6">
          {TURLER.map(({ key, tur, baslik, aciklama }) => (
            <PlatformKvkkKarti
              key={key}
              baslik={baslik}
              aciklama={aciklama}
              bilgi={data?.[key]}
              gonderiliyor={yayinlaMutation.isPending}
              onYayinla={(icerik) => yayinlaMutation.mutate({ tur, icerik, dilKodu })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlatformKvkkKarti({
  baslik,
  aciklama,
  bilgi,
  gonderiliyor,
  onYayinla,
}: {
  baslik: string;
  aciklama: string;
  bilgi?: RandevuKvkkVarsayilanTurBilgisi;
  gonderiliyor: boolean;
  onYayinla: (icerik: string) => void;
}) {
  const [metin, setMetin] = useState(bilgi?.yayinda?.icerik ?? '');
  const [duzenleniyor, setDuzenleniyor] = useState(false);
  const aktifMetin = duzenleniyor ? metin : (bilgi?.yayinda?.icerik ?? '');

  return (
    <div className="space-y-3 rounded-md border border-core-border bg-core-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-medium text-core-fg">{baslik}</p>
          <p className="text-xs text-core-muted">{aciklama}</p>
        </div>
        {bilgi?.yayinda ? (
          <Badge variant="aktif">v{bilgi.yayinda.versiyonNo}</Badge>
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
        className="flex w-full resize-y rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm text-core-fg placeholder:text-core-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
      />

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
          Yeni Platform Sürümü Yayınla
        </Button>
      </div>

      {bilgi && bilgi.gecmis.length > 0 && (
        <details className="rounded-md border border-core-border bg-core-surface-2/50">
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-core-muted">
            Sürüm geçmişi ({bilgi.gecmis.length})
          </summary>
          <ul className="divide-y divide-core-border border-t border-core-border">
            {bilgi.gecmis.map((g) => (
              <li key={g.id} className="flex items-center justify-between px-3 py-2 text-xs text-core-muted">
                <span>v{g.versiyonNo}</span>
                <span className="font-mono">{g.hash.slice(0, 12)}…</span>
                <time dateTime={g.tarih}>{new Date(g.tarih).toLocaleDateString('tr-TR')}</time>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
