'use client';

/**
 * Randevu Ayarları — Çalışma Saatleri (Temel Ayarlar > Çalışma Saatleri) · PRD §8.
 * Gün × çoklu aralık grid'i. Bütün liste tek PUT ile gönderilir (backend haftanın
 * tamamını değiştirir). Daraltma uyarısı: yanıttaki `etkilenenRandevular`.
 */
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuCalismaSaatiAralik, RandevuCalismaSaatiSonuc } from '../types';
import { HAFTA_GUNLERI } from '../types';

let siraNo = 0;
function yeniAnahtar() {
  siraNo += 1;
  return `yeni-${siraNo}`;
}

export function CalismaSaatleriTab() {
  const ability = useAbility();
  const queryClient = useQueryClient();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const [aralikar, setAralikar] = useState<(RandevuCalismaSaatiAralik & { anahtar: string })[]>([]);
  const [etkilenen, setEtkilenen] = useState<RandevuCalismaSaatiSonuc['etkilenenRandevular']>([]);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.randevu.calismaSaatleri(),
    queryFn: () => randevuApi.calismaSaatleri.getir() as Promise<RandevuCalismaSaatiAralik[]>,
    enabled: canYonet,
  });

  useEffect(() => {
    if (data) setAralikar(data.map((a) => ({ ...a, anahtar: a.id ?? yeniAnahtar() })));
  }, [data]);

  const guncelleMutation = useMutation({
    mutationFn: () =>
      randevuApi.calismaSaatleri.guncelle({
        aralikar: aralikar.map(({ gun, baslangic, bitis }) => ({ gun, baslangic, bitis })),
      }) as Promise<RandevuCalismaSaatiSonuc>,
    onSuccess: (sonuc) => {
      setEtkilenen(sonuc.etkilenenRandevular);
      void queryClient.invalidateQueries({ queryKey: queryKeys.randevu.calismaSaatleri() });
      toast.success('Çalışma saatleri kaydedildi');
    },
    onError: (err: unknown) => {
      const msg =
        err && typeof err === 'object' && 'body' in err
          ? ((err as { body?: { message?: string } }).body?.message ?? 'Kaydedilemedi')
          : 'Kaydedilemedi';
      toast.error(msg);
    },
  });

  function satirEkle() {
    setAralikar((prev) => [...prev, { anahtar: yeniAnahtar(), gun: 1, baslangic: '09:00', bitis: '18:00' }]);
  }

  function satirSil(anahtar: string) {
    setAralikar((prev) => prev.filter((a) => a.anahtar !== anahtar));
  }

  function satirGuncelle(anahtar: string, patch: Partial<RandevuCalismaSaatiAralik>) {
    setAralikar((prev) => prev.map((a) => (a.anahtar === anahtar ? { ...a, ...patch } : a)));
  }

  if (isLoading) return <Skeleton className="h-64 rounded-md" />;

  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-core-muted">
        Bir güne birden fazla aralık ekleyerek öğle arası tanımlayabilirsiniz. Hiç aralığı olmayan gün kapalı sayılır.
      </p>

      <div className="space-y-2">
        {aralikar.map((a) => (
          <div
            key={a.anahtar}
            className="flex flex-wrap items-center gap-2 rounded-md border border-core-border bg-core-surface p-3"
          >
            <Select
              value={String(a.gun)}
              onValueChange={(v) => satirGuncelle(a.anahtar, { gun: Number(v) })}
              disabled={!canYonet}
            >
              <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {HAFTA_GUNLERI.map((g, i) => (
                  <SelectItem key={i} value={String(i)}>{g}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="time"
              className="w-[120px]"
              value={a.baslangic}
              onChange={(e) => satirGuncelle(a.anahtar, { baslangic: e.target.value })}
              disabled={!canYonet}
            />
            <span className="text-core-muted">–</span>
            <Input
              type="time"
              className="w-[120px]"
              value={a.bitis}
              onChange={(e) => satirGuncelle(a.anahtar, { bitis: e.target.value })}
              disabled={!canYonet}
            />
            {canYonet && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto text-core-danger"
                onClick={() => satirSil(a.anahtar)}
                aria-label="Aralığı sil"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        ))}

        {aralikar.length === 0 && (
          <p className="rounded-md border border-dashed border-core-border p-4 text-center text-sm text-core-muted">
            Hiç çalışma aralığı tanımlı değil.
          </p>
        )}
      </div>

      {canYonet && (
        <Button type="button" variant="secondary" size="sm" onClick={satirEkle}>
          <Plus className="h-4 w-4" />
          Aralık Ekle
        </Button>
      )}

      {etkilenen.length > 0 && (
        <div className="flex gap-2 rounded-md border border-core-warn-soft bg-core-warn-soft p-3 text-sm text-core-warn">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Bu değişiklik {etkilenen.length} mevcut randevuyu yeni çalışma saatleri dışında bırakacak.</p>
            <p className="mt-1 text-xs">Randevular korunur, iptal edilmez — yalnız bilgilendirme.</p>
          </div>
        </div>
      )}

      {canYonet && (
        <div className="flex justify-end">
          <Button type="button" size="md" disabled={guncelleMutation.isPending} onClick={() => guncelleMutation.mutate()}>
            {guncelleMutation.isPending && <Spinner className="mr-1" />}
            Kaydet
          </Button>
        </div>
      )}
    </div>
  );
}
