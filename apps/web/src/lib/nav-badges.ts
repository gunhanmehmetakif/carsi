'use client';

/**
 * Sidebar dinamik sayaç rozetleri (MODULE-STANDARD §1.2 · PRD randevu KK#12
 * "talep görünürlüğü 3 nokta": KPI + slot badge + **sidebar badge**).
 *
 * Manifest `sidebar.rozet` yalnız BİLDİRİMdir (isomorphic; `queryFn` taşıyamaz);
 * `kaynak` anahtarı burada bir fetcher'a çözülür. `useNavBadges()` global çalışır
 * (Sidebar her sayfada mount), böylece rozet kullanıcı başka sayfadayken de canlıdır.
 * Sorgu yalnız modül grubu görünürken (capability) koşar — 401 gürültüsü olmaz.
 */
import { useQueries } from '@tanstack/react-query';
import { moduleManifests } from '@/lib/manifests';
import { gorunurMu } from '@/lib/ability';
import { useAuthStore } from '@/lib/store';
import { randevuApi } from '@/lib/api/endpoints';

/** kaynak → sayı çeken fetcher. Yeni rozetli modül eklerken buraya bir satır. */
const NAV_BADGE_FETCHERS: Record<string, () => Promise<number>> = {
  'randevu.bekleyen': async () => {
    const ozet = (await randevuApi.ozet()) as { kpi?: { bekleyen?: number } };
    return ozet.kpi?.bekleyen ?? 0;
  },
};

/** Rozet ilan eden + fetcher'ı kayıtlı modüller — sabit (modül listesi derleme-zamanı sabit). */
const ROZETLI_MODULLER = moduleManifests
  .filter((m) => m.sidebar.rozet && NAV_BADGE_FETCHERS[m.sidebar.rozet.kaynak])
  .map((m) => ({
    moduleId: m.id,
    kaynak: m.sidebar.rozet!.kaynak,
    capability: m.sidebar.rozet!.capability,
  }));

/**
 * moduleId → canlı sayaç değeri. Yalnız capability'si olan (görünür) modüller
 * için sorgu koşar; 0 veya tanımsız değerler haritada yer almaz (rozet gizli kalır).
 */
export function useNavBadges(): Record<string, number> {
  const abilities = useAuthStore((s) => s.abilities);
  const dondurulmusModuller = useAuthStore((s) => s.dondurulmusModuller);

  const sonuclar = useQueries({
    queries: ROZETLI_MODULLER.map((m) => {
      const gorunur = m.capability ? gorunurMu(abilities, dondurulmusModuller, m.capability) : true;
      return {
        queryKey: ['nav-badge', m.kaynak] as const,
        queryFn: () => NAV_BADGE_FETCHERS[m.kaynak]!(),
        enabled: gorunur,
        staleTime: 30_000,
        refetchInterval: 60_000,
      };
    }),
  });

  const rozetler: Record<string, number> = {};
  ROZETLI_MODULLER.forEach((m, i) => {
    const deger = sonuclar[i]?.data;
    if (typeof deger === 'number' && deger > 0) rozetler[m.moduleId] = deger;
  });
  return rozetler;
}
