'use client';

/**
 * RandevuAltNav — yalnız Hub'da (/randevu), ajanda sütununun üstünde tam genişlikte
 * bir sekme çubuğu. Ana Sidebar/BottomNav'dan AYRI ikincil navigasyon; masaüstünde
 * ajanda sütununun (sağ, col-span-2) boş duran genişliğini kullanır. Köşeli (DESIGN
 * `rounded-sm` — TabsList/TabsTrigger ile aynı dil), pill/yuvarlak DEĞİL.
 *
 * Sayfa listesi `manifest.ts`ten türetilir (tek kaynak — sidebar akordeonuyla drift
 * olmaz); görünürlük `ability.gorunur()` ile sidebar'la BİREBİR aynı kuralı kullanır.
 * Yetkili sayfa 1 veya az ise (gezinecek bir şey yoksa) render edilmez.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useAbility } from '@/lib/ability';
import { randevuManifest } from '../manifest';

const SAYFALAR: { ad: string; yol: string; cap: string }[] = [
  { ad: 'Randevu', yol: randevuManifest.sidebar.anaSayfa ?? '/randevu', cap: 'randevu.takvim.goruntule' },
  ...randevuManifest.sidebar.sayfalar.map((s) => ({
    ad: s.ad,
    yol: s.yol,
    cap: s.capability ?? s.icOzellik ?? '',
  })),
];

export function RandevuAltNav() {
  const pathname = usePathname();
  const ability = useAbility();

  const gorunur = SAYFALAR.filter((s) => !s.cap || ability.gorunur(s.cap));
  if (gorunur.length <= 1) return null;

  return (
    <nav
      aria-label="Randevu sayfaları"
      className="flex w-full items-center gap-1 rounded-sm border border-core-border bg-core-surface-2 p-1"
    >
      {gorunur.map((s) => {
        const aktif = pathname === s.yol;
        return (
          <Link
            key={s.yol}
            href={s.yol}
            aria-current={aktif ? 'page' : undefined}
            className={cn(
              'flex-1 rounded-sm px-3 py-1.5 text-center text-sm font-medium transition-colors',
              aktif ? 'bg-core-surface text-core-fg shadow-sm' : 'text-core-muted hover:text-core-fg',
            )}
          >
            {s.ad}
          </Link>
        );
      })}
    </nav>
  );
}
