'use client';

/**
 * BottomNav — mobil altta yüzen koyu hap navigasyon (tasarim-testleri/06-platform-tek-sidebar.html
 * `.bottom-nav-wrap`/`.bottom-nav`/`.bn-item`/`.bn-indicator`, satır 271-289 + 607-676).
 *
 * Masaüstü Sidebar (rail) mobilde gizlenir (`hidden lg:flex`); bu bileşen onun yerini alır
 * (`lg:hidden`). Kayan beyaz aktif gösterge dairesi aktif ikonun `offsetLeft`'ine göre kayar;
 * öğeler taşarsa bar yatay kayar (`overflow-x-auto`) ve aktif öğe ortaya kaydırılır.
 *
 * Üst-seviye öğe listesi Sidebar ile AYNI kaynaktan gelir (bkz. @/lib/nav-groups) — ability
 * filtresi ve aktif-yol mantığı burada tekrar edilmez.
 *
 * Tasarım notu: demo dosyasında bar genişliği sabit 514px'ti (o dosyadaki 10 test ikonu için
 * ayarlanmış bir formül). Gerçek uygulamada öğe sayısı role/modüle göre değiştiğinden genişlik
 * içeriğe göre (`w-fit`) hesaplanır; sığmadığında `max-w-full` + `overflow-x-auto` aynı taşma
 * davranışını (yatay kaydırma) verir.
 */

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useNavGroups, type SidebarVaryant } from '@/lib/nav-groups';

export interface BottomNavProps {
  varyant?: SidebarVaryant;
}

export function BottomNav({ varyant = 'platform' }: BottomNavProps) {
  const groups = useNavGroups(varyant);
  const itemRefs = React.useRef<Map<string, HTMLAnchorElement>>(new Map());
  const [indicatorLeft, setIndicatorLeft] = React.useState<number | null>(null);

  const aktifGrup = groups.find((g) => g.aktif) ?? groups[0];
  const aktifId = aktifGrup?.id;

  const recalc = React.useCallback(() => {
    if (!aktifId) return;
    const el = itemRefs.current.get(aktifId);
    if (!el) return;
    setIndicatorLeft(el.offsetLeft);
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [aktifId]);

  React.useEffect(() => {
    recalc();
  }, [recalc]);

  React.useEffect(() => {
    window.addEventListener('resize', recalc);
    return () => window.removeEventListener('resize', recalc);
  }, [recalc]);

  if (groups.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[75] flex justify-center px-4 pb-[18px] lg:hidden">
      <nav
        aria-label="Mobil gezinme"
        className="pointer-events-auto relative flex h-16 w-fit max-w-full items-center gap-0.5 overflow-x-auto overflow-y-hidden rounded-full bg-rail-bg px-2 shadow-rail [scroll-behavior:smooth] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {indicatorLeft != null && (
          <div
            aria-hidden
            className="absolute top-2 h-12 w-12 rounded-full bg-white shadow-[0_6px_16px_rgba(0,0,0,.28)] transition-[left] duration-300 ease-out"
            style={{ left: indicatorLeft }}
          />
        )}
        {groups.map((grup) => {
          const Ikon = grup.ikon;
          return (
            <Link
              key={grup.id}
              href={grup.href}
              ref={(el) => {
                if (el) itemRefs.current.set(grup.id, el);
                else itemRefs.current.delete(grup.id);
              }}
              aria-label={grup.ad}
              aria-current={grup.aktif ? 'page' : undefined}
              title={grup.ad}
              className={cn(
                'relative z-[1] flex h-12 w-12 flex-none items-center justify-center rounded-full transition-colors duration-200',
                grup.aktif ? 'text-core-accent-bright' : 'text-rail-muted',
              )}
            >
              <Ikon size={20} strokeWidth={1.9} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
