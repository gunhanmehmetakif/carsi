'use client';

/**
 * useEksikCeviriler — R3 eksik-çeviri uyarısı (PRD Not #19/§8): aktif dillerden
 * (varsayılan dil hariç) hangi sebeplerin çevirisi eksik. Sebepler ve Diller
 * sekmeleri aynı hesabı paylaşır.
 */
import { useQuery, useQueries } from '@tanstack/react-query';
import { randevuApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';
import type { RandevuAyar, RandevuDil, RandevuSebep, RandevuSebepCeviri } from '../types';

export function useEksikCeviriler() {
  const ability = useAbility();
  const canYonet = ability.can('randevu.ayarlar.yonet');

  const { data: sebepler } = useQuery({
    queryKey: queryKeys.randevu.sebepler(),
    queryFn: () => randevuApi.sebepler.liste() as Promise<RandevuSebep[]>,
    enabled: canYonet,
  });
  const { data: diller } = useQuery({
    queryKey: queryKeys.randevu.diller(),
    queryFn: () => randevuApi.diller.liste() as Promise<RandevuDil[]>,
    enabled: canYonet,
  });
  const { data: ayar } = useQuery({
    queryKey: queryKeys.randevu.ayar(),
    queryFn: () => randevuApi.ayarlar.getir() as Promise<RandevuAyar>,
    enabled: canYonet,
  });

  const cevrilmesiGerekenDiller = (diller ?? []).filter((d) => d.aktif && d.dilKodu !== ayar?.varsayilanDil);

  // `enabled` yalnız `sebepler` yüklendi mi'ye bakar — `cevrilmesiGerekenDiller`ın
  // henüz boş olması (ayar/diller geç gelirse) sorguların hiç tetiklenmemesine yol
  // açmasın diye burada aranmaz; boşsa aşağıdaki filtre zaten boş harita döner.
  const ceviriSorgulari = useQueries({
    queries: (sebepler ?? []).map((s) => ({
      queryKey: queryKeys.randevu.sebepCeviriler(s.id),
      queryFn: () => randevuApi.sebepCeviriler.liste(s.id) as Promise<RandevuSebepCeviri[]>,
      enabled: canYonet,
    })),
  });

  const eksikDillerBySebep = new Map<string, string[]>();
  (sebepler ?? []).forEach((s, i) => {
    const ceviriler = ceviriSorgulari[i]?.data ?? [];
    const eksik = cevrilmesiGerekenDiller.filter((d) => !ceviriler.some((c) => c.dilKodu === d.dilKodu));
    if (eksik.length > 0) eksikDillerBySebep.set(s.id, eksik.map((d) => d.dilKodu));
  });

  return {
    cevrilmesiGerekenDiller,
    eksikDillerBySebep,
    toplamEksikSebepSayisi: eksikDillerBySebep.size,
  };
}
