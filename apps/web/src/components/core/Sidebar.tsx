'use client';

/**
 * Sidebar — koyu "rail" navigasyon (tasarim-testleri/06-platform-tek-sidebar.html birebir).
 *
 * Yüzen, yuvarlatılmış, koyu (bg-rail-bg) masaüstü rail: 264px ↔ 80px daraltılabilir
 * (useUiStore.sidebarCollapsed, localStorage `kb_sidebar_collapsed` ile kalıcı),
 * akordeon alt menüler, daraltılmışken tooltip. Footer'da daralt/genişlet + çıkış.
 *
 * Mobilde bu bileşen render edilmez (`hidden lg:flex`) — mobil gezinme BottomNav'da
 * (altta yüzen hap nav). Eski mobil drawer (sidebarOpen) kaldırıldı.
 *
 * Üst-seviye öğe listesi + ability filtresi + aktif-yol hesaplama tek kaynaktan gelir:
 * bkz. @/lib/nav-groups (useNavGroups) — Sidebar ve BottomNav aynı listeyi tüketir.
 *
 * Otomatik daraltma (dar masaüstü): pencere `lg` (1024px) ile `xl` (1280px) arasındaysa
 * — yani hâlâ masaüstü ama rail'e 264px ayıracak yer yoksa — rail kendiliğinden ikon-only
 * moda geçer. Bu, kullanıcının `sidebarCollapsed` tercihini DEĞİŞTİRMEZ/kalıcılaştırmaz;
 * yalnız görüntüyü geçici olarak daraltır (`isNarrowDesktop`, salt render-zamanlı). Pencere
 * ≥1280px'e genişleyince kullanıcının asıl tercihine (manuel daralt/genişlet) geri döner.
 * Bu aralıkta manuel daralt/genişlet butonu gizlenir (etkisi görünmeyeceği için).
 *
 * Dışarı tıklayınca daralma: rail açıkken (`!effectiveCollapsed`), sidebar'ın DIŞINA
 * (topbar veya sayfa içeriği — herhangi bir yere) tıklanınca rail **istisnasız** daralır —
 * bu, kullanıcı az önce "Genişlet"e basmış olsa bile geçerlidir (bilinçli ürün kararı;
 * bkz. plan notu). Sidebar'ın İÇİNE tıklamak (nav linki, akordeon, footer butonu) hiç
 * tetiklemez — `useCollapseOnOutsideClick` bunu `ref.contains()` ile ayırt eder.
 *
 * Akordeon — yalnız biri açık: hangi grubun açık olduğu burada (Sidebar), tek bir
 * `openGroupId` state'inde tutulur — her `RailNavItem` kendi başına açık/kapalı tutmaz.
 * Böylece QR Menü açıkken Müşteri Bulma'ya tıklanınca QR Menü otomatik kapanır (tasarım
 * demosunun `closeAccordions()` davranışı — eski sürümde eksikti, bu kod onu geri getirir).
 */

import * as React from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronsLeft, ChevronsRight, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/lib/store';
import { logout } from '@/lib/auth/session';
import { useNavGroups, type NavGroup, type SidebarVaryant } from '@/lib/nav-groups';

export type { SidebarVaryant };

/** `lg` (1024px) ile `xl` (1280px) arası — rail hâlâ görünür ama 264px'e yer yok. */
const NARROW_DESKTOP_QUERY = '(max-width: 1279px)';

/** SSR-güvenli `matchMedia` aboneliği — başlangıç değeri her zaman `false`. */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = React.useState(false);

  React.useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/**
 * `ref` ile işaretli öğenin DIŞINA yapılan bir tıklamada `onOutside()` çağırır.
 * `enabled` false iken hiç dinleyici bağlamaz (örn. rail zaten kapalıyken gereksiz).
 * `mousedown` kullanılır (click yerine) — Link navigasyonuyla çakışmaz, en erken yakalar.
 */
function useCollapseOnOutsideClick(
  ref: React.RefObject<HTMLElement | null>,
  enabled: boolean,
  onOutside: () => void,
): void {
  React.useEffect(() => {
    if (!enabled) return;

    function handlePointerDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onOutside();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [ref, enabled, onOutside]);
}

// ── Tek nav öğesi (leaf ya da akordeon grup) ────────────────────────────────────

function RailNavItem({
  grup,
  collapsed,
  acik,
  onOpen,
  onToggle,
}: {
  grup: NavGroup;
  collapsed: boolean;
  /** Bu grubun akordeonu açık mı — tek doğruluk kaynağı Sidebar'daki `openGroupId`. */
  acik: boolean;
  /** Bu grubu açık grup yap (diğerleri kapanır). Header'a tıklayınca çağrılır. */
  onOpen: () => void;
  /** Bu grubu aç/kapa — zaten açıksa kapatır, değilse açar (diğerleri kapanır). Chevron'da. */
  onToggle: () => void;
}) {
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const hasSub = !!grup.sub && grup.sub.length > 0;
  const panelId = `nav-grup-${grup.id}`;
  const Ikon = grup.ikon;

  function handleHeaderClick() {
    if (!hasSub) return;
    // Header'a (ikon+etiket) tıklamak akordeonlu bir grupta HER ZAMAN bu grubu açar
    // (diğer açık grup varsa kapanır) — tasarım demosu clickParent davranışı. Daraltılmışken
    // önce rail'i genişletir.
    if (collapsed) setSidebarCollapsed(false);
    onOpen();
  }

  return (
    <div>
      {grup.ayrac && <div className="mx-2 my-2 border-t border-white/10" />}

      <div
        className={cn(
          'group relative flex items-center rounded-2xl transition-colors',
          grup.aktif ? 'text-white' : 'text-rail-muted hover:bg-white/[.06] hover:text-white',
        )}
      >
        <Link
          href={grup.href}
          onClick={handleHeaderClick}
          aria-current={grup.aktif ? 'page' : undefined}
          className={cn(
            'flex h-[50px] flex-1 items-center gap-3.5 rounded-2xl px-3 text-sm font-semibold',
            collapsed && 'h-[52px] justify-center px-0',
          )}
        >
          <span
            className={cn(
              'flex h-11 w-11 flex-none items-center justify-center rounded-xl transition-colors',
              grup.aktif && 'bg-rail-active text-rail-ico',
            )}
          >
            <Ikon size={22} strokeWidth={1.9} />
          </span>
          {!collapsed && <span className="flex-1 truncate text-left">{grup.ad}</span>}
          {!collapsed && grup.cnt != null && (
            <span className="flex-none rounded-full bg-core-accent-bright px-2 py-0.5 text-[11px] font-bold text-white">
              {grup.cnt}
            </span>
          )}
        </Link>

        {hasSub && !collapsed && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={acik}
            aria-controls={panelId}
            aria-label={`${grup.ad} alt menüsünü ${acik ? 'kapat' : 'aç'}`}
            className="flex flex-none items-center px-3 py-2 text-rail-sub transition-colors hover:text-white"
          >
            <ChevronDown
              size={18}
              strokeWidth={2.2}
              className={cn('transition-transform duration-200', acik && 'rotate-180')}
            />
          </button>
        )}

        {/* Tooltip — yalnız daraltılmışken, hover'da */}
        {collapsed && (
          <span className="pointer-events-none absolute left-[62px] top-1/2 z-[80] -translate-y-1/2 scale-90 whitespace-nowrap rounded-lg bg-black px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-pop transition-all duration-150 origin-left group-hover:scale-100 group-hover:opacity-100 group-focus-within:scale-100 group-focus-within:opacity-100">
            {grup.ad}
          </span>
        )}
      </div>

      {/* Akordeon alt sayfalar */}
      {hasSub && !collapsed && (
        <div
          id={panelId}
          className={cn(
            'ml-[34px] grid border-l-[1.5px] border-white/10 pl-3 transition-[grid-template-rows] duration-300',
            acik ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
          )}
        >
          <div className="flex flex-col gap-0.5 overflow-hidden">
            {grup.sub!.map((s) => (
              <Link
                key={s.yol}
                href={s.yol}
                aria-current={s.aktif ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap rounded-[11px] px-3.5 py-2.5 text-[13.5px] font-medium text-rail-sub transition-colors hover:bg-white/[.06] hover:text-white',
                  s.aktif && 'bg-rail-active font-semibold text-rail-ico',
                )}
              >
                {s.ad}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Footer butonu (daralt/genişlet, çıkış) ──────────────────────────────────────

function RailFootButton({
  icon,
  label,
  collapsed,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  collapsed: boolean;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative flex h-[50px] items-center gap-3.5 rounded-2xl px-3 text-sm font-medium transition-colors',
        danger
          ? 'text-rail-sub hover:bg-core-danger/15 hover:text-core-danger'
          : 'text-rail-sub hover:bg-white/[.06] hover:text-white',
        collapsed && 'h-[52px] justify-center px-0',
      )}
    >
      <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl">
        {icon}
      </span>
      {!collapsed && <span className="flex-1 text-left">{label}</span>}
      {collapsed && (
        <span className="pointer-events-none absolute left-[62px] top-1/2 z-[80] -translate-y-1/2 scale-90 whitespace-nowrap rounded-lg bg-black px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-pop transition-all duration-150 origin-left group-hover:scale-100 group-hover:opacity-100 group-focus-within:scale-100 group-focus-within:opacity-100">
          {label}
        </span>
      )}
    </button>
  );
}

// ── Ana Export ────────────────────────────────────────────────────────────────

export interface SidebarProps {
  varyant?: SidebarVaryant;
}

export function Sidebar({ varyant = 'platform' }: SidebarProps) {
  const groups = useNavGroups(varyant);
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const hydrateSidebar = useUiStore((s) => s.hydrateSidebar);
  const isNarrowDesktop = useMediaQuery(NARROW_DESKTOP_QUERY);
  const asideRef = React.useRef<HTMLElement>(null);

  // Aynı anda yalnız bir akordeon açık — tek doğruluk kaynağı burada (bkz. dosya başı not).
  const [openGroupId, setOpenGroupId] = React.useState<string | null>(null);

  // Route (ya da yetki) değişince: aktif sayfayı içeren akordeonlu grup varsa onu açık
  // yap (öncekini kapatır); yoksa (aktif sayfa akordeonsuz bir öğeyse) hepsini kapat.
  React.useEffect(() => {
    const aktifGrup = groups.find((g) => g.aktif && g.sub && g.sub.length > 0);
    setOpenGroupId(aktifGrup ? aktifGrup.id : null);
  }, [groups]);

  // Kullanıcının kalıcı tercihi (manuel daralt/genişlet) + dar masaüstünde otomatik
  // daraltma — ikisi ayrı: otomatik daraltma `sidebarCollapsed`'ı hiç değiştirmez,
  // yalnız bu render için görünümü daraltır (pencere genişleyince tercih geri döner).
  const effectiveCollapsed = collapsed || isNarrowDesktop;

  // Dışarı tıklayınca daralt — yalnız gerçekten açıkken dinler (zaten kapalıyken
  // gereksiz global listener bağlanmaz). İstisnasız: manuel "Genişlet" sonrası da geçerli.
  const collapseOnOutside = React.useCallback(() => {
    setSidebarCollapsed(true);
  }, [setSidebarCollapsed]);
  useCollapseOnOutsideClick(asideRef, !effectiveCollapsed, collapseOnOutside);

  // Kalıcı tercihi mount'ta uygula. Okuma/yazma mantığı store'da durur (store.ts);
  // burada yalnız tetiklenir — SSR ile hydration uyumsuzluğu olmasın diye başlangıç
  // değeri her zaman false'tur.
  React.useEffect(() => {
    hydrateSidebar();
  }, [hydrateSidebar]);

  async function handleLogout() {
    await logout();
  }

  return (
    <aside
      ref={asideRef}
      className={cn(
        'hidden h-full flex-none flex-col overflow-hidden rounded-rail bg-rail-bg py-[22px] shadow-rail transition-[width] duration-200 lg:flex',
        effectiveCollapsed ? 'w-20 px-3' : 'w-[264px] px-3.5',
      )}
    >
      {/* Logo */}
      <div className={cn('mb-[26px] flex h-11 items-center gap-3.5 px-2', effectiveCollapsed && 'justify-center px-0')}>
        <div className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-core-accent-bright font-display text-[17px] font-bold text-white">
          K
        </div>
        {!effectiveCollapsed && (
          <div className="flex flex-col overflow-hidden">
            <span className="truncate font-display text-lg font-bold leading-tight text-white">
              KodBox
            </span>
            <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-rail-sub">
              {varyant === 'platform' ? 'Platform' : 'Firma'}
            </span>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden">
        {groups.map((grup) => (
          <RailNavItem
            key={grup.id}
            grup={grup}
            collapsed={effectiveCollapsed}
            acik={openGroupId === grup.id}
            onOpen={() => setOpenGroupId(grup.id)}
            onToggle={() =>
              setOpenGroupId((cur) => (cur === grup.id ? null : grup.id))
            }
          />
        ))}
      </nav>

      {/* Footer: (dar masaüstünde gizli) daralt/genişlet + çıkış */}
      <div className="mt-auto flex flex-col gap-1 pt-3.5">
        {!isNarrowDesktop && (
          <RailFootButton
            collapsed={effectiveCollapsed}
            onClick={toggleSidebarCollapsed}
            label={effectiveCollapsed ? 'Genişlet' : 'Daralt'}
            icon={
              effectiveCollapsed ? (
                <ChevronsRight size={22} strokeWidth={1.9} />
              ) : (
                <ChevronsLeft size={22} strokeWidth={1.9} />
              )
            }
          />
        )}
        <RailFootButton
          collapsed={effectiveCollapsed}
          onClick={handleLogout}
          label="Çıkış"
          danger
          icon={<LogOut size={22} strokeWidth={1.9} />}
        />
      </div>
    </aside>
  );
}
