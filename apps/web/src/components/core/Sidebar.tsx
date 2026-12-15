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
 *
 * Daralt/genişlet animasyonu: etiketler/rozetler/chevron/akordeon `collapsed` iken DOM'dan
 * SÖKÜLMEZ — söküldüklerinde rail hâlâ daralırken 0. karede "pat" diye kaybolup animasyonu
 * ucuz gösteriyorlardı. Bunun yerine hepsi yerinde durur ve opaklık/genişlik ile sönümlenir;
 * zamanlama iki yönde asimetriktir (bkz. RAIL_* sabitleri).
 */

import * as React from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronsLeft, ChevronsRight, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/lib/store';
import { logout } from '@/lib/auth/session';
import { useNavGroups, type NavGroup, type SidebarVaryant } from '@/lib/nav-groups';

import { CarsiMark } from '@/components/core/CarsiMark';
export type { SidebarVaryant };

/** `lg` (1024px) ile `xl` (1280px) arası — rail hâlâ görünür ama 264px'e yer yok. */
const NARROW_DESKTOP_QUERY = '(max-width: 1279px)';

// ── Daralt/genişlet hareket sabitleri ───────────────────────────────────────────
// Rail'in genişliği hızlı başlayıp uzun kuyrukla yavaşlar (decelerate curve): hareket
// önce niyeti gösterir, sonra yumuşak oturur — 200ms "flaş"ın aksine.
// Eğri/süre tailwind.config.ts'te token olarak tanımlı (transitionTimingFunction.rail,
// transitionDuration.rail). Burada arbitrary değer (köşeli parantezli cubic-bezier)
// KULLANMA: Tailwind o adaya karşılık CSS kuralı üretmedi — sınıf DOM'a basılıyor ama
// sessizce varsayılana düşüyordu (eğri: 0.4,0,0.2,1 / süre: 150ms). Sessiz başarısızlık,
// yani gözle fark edilmiyor; token'da kal.
const RAIL_EASE = 'ease-rail';
/** 360ms — tailwind.config.ts `transitionDuration.rail`. İki yön de aynı süreyi kullanır. */
const RAIL_DUR = 'duration-rail';
/**
 * Rail genişliği + iç boşluklar. 200ms fazla sertti; 300ms hâlâ "hızlı" ama okunur.
 * Renk özellikleri de bu listede: ayrı bir `transition-colors` eklenirse tailwind-merge
 * ikisini çakışan `transition-property` sayıp birini düşürür (hover rengi ya da genişlik
 * animasyonu sessizce kaybolur) — tek liste tutuyoruz.
 */
const RAIL_SHELL = `transition-[width,padding,height,background-color,color] ${RAIL_DUR} ${RAIL_EASE} motion-reduce:transition-none`;
/**
 * Etiket/rozet gibi metin içeriği. Gecikmeler asimetrik ama TOPLAM ZARF iki yönde de
 * ~360ms — kapanma açılmadan hızlı hissetmesin diye kasıtlı olarak böyle:
 *   • GENİŞLERKEN: metin 150ms geciktirilir (rail yer açmadan yazı belirmesin), 200ms'de
 *     oturur → zarf 350ms. Genişlik zaten 360ms'de biter.
 *   • DARALIRKEN: metin beklemeden 200ms'de söner, ama genişlik 360ms boyunca kapanmaya
 *     devam eder → zarf 360ms.
 * Metin daralırken erken çekilir çünkü daralan kutuda kırpılmaya yakalanmamalı; buradaki
 * asimetri sürede değil yalnızca gecikmede — algılanan hız iki yönde eşit.
 */
const RAIL_LABEL = `transition-[opacity,transform] ${RAIL_EASE} motion-reduce:transition-none`;
const RAIL_LABEL_IN = 'opacity-100 translate-x-0 duration-200 delay-150';
const RAIL_LABEL_OUT = 'opacity-0 -translate-x-1 duration-200 delay-0';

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
  animasyonlu,
  acik,
  onOpen,
  onToggle,
}: {
  grup: NavGroup;
  collapsed: boolean;
  /** Geçiş sınıfları takılsın mı — ilk boyanmada false (bkz. Sidebar'daki `animasyonlu`). */
  animasyonlu: boolean;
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
  /** Alt menü yalnız rail açıkken VE grup seçiliyken görünür (daralınca kapanır). */
  const subAcik = acik && !collapsed;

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
            'flex flex-1 items-center gap-3.5 rounded-2xl text-sm font-semibold',
            animasyonlu && RAIL_SHELL,
            // `justify-center` geçişlenemez (ikon zıplardı); daraltılmışken ikonu
            // ortalayan sol boşluk (56px iç genişlik − 44px ikon) ⁄ 2 = 6px ile kurulur.
            collapsed ? 'h-[52px] px-1.5' : 'h-[50px] px-3',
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
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-left',
              animasyonlu && RAIL_LABEL,
              collapsed ? RAIL_LABEL_OUT : RAIL_LABEL_IN,
            )}
          >
            {grup.ad}
          </span>
          {grup.cnt != null && (
            <span
              className={cn(
                'flex-none rounded-full bg-core-accent-bright px-2 py-0.5 text-[11px] font-bold text-white',
                RAIL_LABEL,
                collapsed ? RAIL_LABEL_OUT : RAIL_LABEL_IN,
              )}
            >
              {grup.cnt}
            </span>
          )}
        </Link>

        {hasSub && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={acik}
            aria-controls={panelId}
            aria-label={`${grup.ad} alt menüsünü ${acik ? 'kapat' : 'aç'}`}
            tabIndex={collapsed ? -1 : undefined}
            aria-hidden={collapsed}
            className={cn(
              // Genişlik sabit değerler arasında geçişlenir (`w-auto` animasyonlanamaz):
              // px-3 ×2 + 18px ikon = 42px.
              'flex flex-none items-center overflow-hidden py-2 text-rail-sub hover:text-white',
              animasyonlu &&
                `transition-[width,padding,opacity,color] ${RAIL_DUR} ${RAIL_EASE} motion-reduce:transition-none`,
              collapsed ? 'pointer-events-none w-0 px-0 opacity-0' : 'w-[42px] px-3 opacity-100',
            )}
          >
            <ChevronDown
              size={18}
              strokeWidth={2.2}
              className={cn('flex-none transition-transform duration-200', acik && 'rotate-180')}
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

      {/* Akordeon alt sayfalar — daraltılmışken sökülmez, akordeon gibi yumuşakça kapanır. */}
      {hasSub && (
        <div
          id={panelId}
          className={cn(
            'ml-[34px] grid border-l-[1.5px] border-white/10 pl-3',
            animasyonlu &&
              `transition-[grid-template-rows,opacity] ${RAIL_DUR} ${RAIL_EASE} motion-reduce:transition-none`,
            subAcik ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          )}
        >
          <div className="flex flex-col gap-0.5 overflow-hidden">
            {grup.sub!.map((s) => (
              <Link
                key={s.yol}
                href={s.yol}
                aria-current={s.aktif ? 'page' : undefined}
                tabIndex={subAcik ? undefined : -1}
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
  animasyonlu,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  collapsed: boolean;
  /** Geçiş sınıfları takılsın mı — ilk boyanmada false (bkz. Sidebar'daki `animasyonlu`). */
  animasyonlu: boolean;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative flex items-center gap-3.5 rounded-2xl text-sm font-medium',
        animasyonlu && RAIL_SHELL,
        danger
          ? 'text-rail-sub hover:bg-core-danger/15 hover:text-core-danger'
          : 'text-rail-sub hover:bg-white/[.06] hover:text-white',
        collapsed ? 'h-[52px] px-1.5' : 'h-[50px] px-3',
      )}
    >
      <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl">
        {icon}
      </span>
      <span
        className={cn(
          'min-w-0 flex-1 truncate text-left',
          RAIL_LABEL,
          collapsed ? RAIL_LABEL_OUT : RAIL_LABEL_IN,
        )}
      >
        {label}
      </span>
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
  //
  // `animasyonlu`: ilk boyanma bittikten SONRA true olur ve geçiş sınıfları ancak o zaman
  // takılır. Sebep: store `sidebarCollapsed: false` ile başlar, `hydrateSidebar()` mount'ta
  // localStorage'daki gerçek tercihi yazar — rail'i tercihi "daraltılmış" olan kullanıcıda
  // 264px→80px ANİMASYONLA kapatırdı, yani her sayfa açılışında rail gözünüzün önünde
  // çarpardı. Aynısı `isNarrowDesktop` için de geçerli (o da false'tan başlar). Geçiş
  // yalnız kullanıcının kendi eylemine cevap vermeli, hydration'a değil.
  const [animasyonlu, setAnimasyonlu] = React.useState(false);
  React.useEffect(() => {
    hydrateSidebar();
    // İki rAF: ilki hydration'ın yazdığı genişliğin boyandığı kareyi bekler, ikincisi o
    // kareden SONRA geçişi açar. Tek rAF yetmez — sınıf, genişlik değişimiyle aynı stil
    // hesabına düşerse tarayıcı geçişi yine başlatır.
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setAnimasyonlu(true)));
    return () => cancelAnimationFrame(id);
  }, [hydrateSidebar]);

  async function handleLogout() {
    await logout();
  }

  return (
    <aside
      ref={asideRef}
      className={cn(
        'hidden h-full flex-none flex-col overflow-hidden rounded-rail bg-rail-bg py-[22px] shadow-rail lg:flex',
        animasyonlu && RAIL_SHELL,
        effectiveCollapsed ? 'w-20 px-3' : 'w-[264px] px-3.5',
      )}
    >
      {/* Logo */}
      <div
        className={cn(
          'mb-[26px] flex h-11 items-center gap-3.5',
          animasyonlu && RAIL_SHELL,
          effectiveCollapsed ? 'px-1.5' : 'px-2',
        )}
      >
        <div className="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-core-accent-bright font-display text-[17px] font-bold text-white">
          <CarsiMark size={28} />
        </div>
        <div
          className={cn(
            'flex min-w-0 flex-1 flex-col overflow-hidden',
            animasyonlu && RAIL_LABEL,
            effectiveCollapsed ? RAIL_LABEL_OUT : RAIL_LABEL_IN,
          )}
        >
          <span className="truncate font-display text-lg font-bold leading-tight text-white">
            Çarşı
          </span>
          <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-rail-sub">
            {varyant === 'platform' ? 'Platform' : 'Firma'}
          </span>
        </div>
      </div>

      {/* Nav */}
      {/*
        `-mr-1.5`: nav'ı 6px sağa taşırır ki `.rail-scroll`ün sabit oluğu rail'in sağ iç
        boşluğuna otursun — oluk içerik kutusundan yer çalmaz, ikon ortalaması korunur.
        İkisi birlikte çalışır; birini değiştirirken diğerine bak (globals.css .rail-scroll).
      */}
      <nav className="rail-scroll -mr-1.5 flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden">
        {groups.map((grup) => (
          <RailNavItem
            key={grup.id}
            grup={grup}
            collapsed={effectiveCollapsed}
            animasyonlu={animasyonlu}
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
            animasyonlu={animasyonlu}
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
          animasyonlu={animasyonlu}
          onClick={handleLogout}
          label="Çıkış"
          danger
          icon={<LogOut size={22} strokeWidth={1.9} />}
        />
      </div>
    </aside>
  );
}
