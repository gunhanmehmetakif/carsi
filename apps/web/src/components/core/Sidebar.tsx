'use client';

/**
 * Sidebar — dinamik panel menüsü (DESIGN.md §8.1, FRONTEND.md §5.2, §5.3).
 *
 * Platform varyantı: sabit menü (Genel Bakış/Firmalar/Modüller/Audit Log/Çöp Kutusu/Ayarlar).
 * Tenant varyantı: Genel Bakış + moduleManifests (entitlement∩grant filtrelenmiş) +
 *   tenant_admin ise Kullanıcılar/Ayarlar/Oturumlar.
 *   - 1 sayfa → düz link
 *   - >1 sayfa → açılır grup
 *   - Yetkisiz öğe DOM'A HİÇ BASILMAZ (display:none değil, render yok)
 *
 * Mobil: useUiStore.sidebarOpen drawer.
 */

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Building2,
  Boxes,
  ScrollText,
  Trash2,
  Settings,
  Users,
  QrCode,
  Megaphone,
  Box,
  ChevronDown,
  ChevronRight,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore, useUiStore } from '@/lib/store';
import { moduleManifests } from '@/lib/manifests';
import { visibleFor } from '@kodbox/capability';
import type { ModuleManifest, ModuleSidebarSayfa } from '@kodbox/module-contract';

// ── İkon Haritası ────────────────────────────────────────────────────────────

const ICON_MAP: Record<string, LucideIcon> = {
  'qr-code': QrCode,
  megaphone: Megaphone,
  'layout-dashboard': LayoutDashboard,
  building2: Building2,
  boxes: Boxes,
  'scroll-text': ScrollText,
  trash2: Trash2,
  settings: Settings,
  users: Users,
};

function ModuleIcon({
  name,
  size = 18,
  strokeWidth = 1.75,
  className,
}: {
  name: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const Icon = ICON_MAP[name] ?? Box;
  return <Icon size={size} strokeWidth={strokeWidth} className={className} />;
}

// ── Statik Menü Öğesi ────────────────────────────────────────────────────────

interface StatikOge {
  ad: string;
  yol: string;
  ikon: LucideIcon;
  ayrac?: boolean;
}

const PLATFORM_MENU: StatikOge[] = [
  { ad: 'Genel Bakış', yol: '/admin', ikon: LayoutDashboard },
  { ad: 'Firmalar', yol: '/admin/firmalar', ikon: Building2 },
  { ad: 'Modüller', yol: '/admin/moduller', ikon: Boxes },
  { ad: 'Audit Log', yol: '/admin/audit-log', ikon: ScrollText },
  { ad: 'Çöp Kutusu', yol: '/admin/cop-kutusu', ikon: Trash2 },
  { ad: 'Ayarlar', yol: '/admin/ayarlar/guvenlik', ikon: Settings, ayrac: true },
];

// ── Sidebar Link ─────────────────────────────────────────────────────────────

function SidebarLink({
  href,
  aktif,
  children,
  indent = false,
}: {
  href: string;
  aktif: boolean;
  children: React.ReactNode;
  indent?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'relative flex items-center gap-3 rounded-sm px-3 py-2 text-sm font-medium transition-colors',
        indent && 'pl-9',
        aktif
          ? 'bg-core-accent-soft text-core-accent'
          : 'text-core-muted hover:bg-core-surface-2 hover:text-core-fg',
      )}
    >
      {aktif && (
        <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-core-accent" />
      )}
      {children}
    </Link>
  );
}

// ── Statik Öğe ────────────────────────────────────────────────────────────────

function StatikSidebarOge({
  item,
  aktifYol,
}: {
  item: StatikOge;
  aktifYol: string;
}) {
  const Ikon = item.ikon;
  const aktif =
    item.yol === '/' || item.yol === '/admin'
      ? aktifYol === item.yol
      : aktifYol.startsWith(item.yol);

  return (
    <React.Fragment>
      {item.ayrac && <div className="my-1 border-t border-core-border" />}
      <SidebarLink href={item.yol} aktif={aktif}>
        <Ikon size={18} strokeWidth={1.75} />
        {item.ad}
      </SidebarLink>
    </React.Fragment>
  );
}

// ── Modül Grubu ───────────────────────────────────────────────────────────────

function ModulGrubu({
  manifest,
  aktifYol,
  abilities,
}: {
  manifest: ModuleManifest;
  aktifYol: string;
  abilities: string[];
}) {
  // manifest capability/icOzellik joker olabilir (örn. `qr.urun.*`); kullanıcının
  // somut ability'leri de tersten joker taşıyabilir (platform_admin => ['*']).
  // Bu yüzden simetrik `visibleFor` kullanılır (bkz. @kodbox/capability).
  const visiblePages = manifest.sidebar.sayfalar.filter((page) => {
    const cap = page.capability ?? page.icOzellik;
    return cap ? visibleFor(abilities, cap) : true;
  });

  if (visiblePages.length === 0) return null;

  // Bir sayfa → düz link
  if (manifest.sidebar.tip === 'link' || visiblePages.length === 1) {
    const page = visiblePages[0];
    const aktif = aktifYol.startsWith(page.yol);
    return (
      <SidebarLink href={page.yol} aktif={aktif}>
        <ModuleIcon name={manifest.ikon} />
        {manifest.ad}
      </SidebarLink>
    );
  }

  // Çok sayfa → açılır grup
  return (
    <ModulGrupAcilir
      manifest={manifest}
      visiblePages={visiblePages}
      aktifYol={aktifYol}
    />
  );
}

function ModulGrupAcilir({
  manifest,
  visiblePages,
  aktifYol,
}: {
  manifest: ModuleManifest;
  visiblePages: ModuleSidebarSayfa[];
  aktifYol: string;
}) {
  const herhangiAktif = visiblePages.some((p) => aktifYol.startsWith(p.yol));
  const [acik, setAcik] = React.useState(herhangiAktif);

  return (
    <div>
      {/* Grup başlığı */}
      <button
        onClick={() => setAcik((v) => !v)}
        className={cn(
          'flex w-full items-center gap-3 rounded-sm px-3 py-2 text-sm font-medium transition-colors',
          herhangiAktif
            ? 'text-core-accent'
            : 'text-core-muted hover:bg-core-surface-2 hover:text-core-fg',
        )}
      >
        <ModuleIcon name={manifest.ikon} />
        <span className="flex-1 text-left">{manifest.ad}</span>
        {acik ? (
          <ChevronDown size={14} className="shrink-0 opacity-60" />
        ) : (
          <ChevronRight size={14} className="shrink-0 opacity-60" />
        )}
      </button>

      {/* Alt sayfalar */}
      {acik && (
        <div className="mt-0.5 flex flex-col gap-0.5">
          {visiblePages.map((page) => {
            const aktif = aktifYol.startsWith(page.yol);
            return (
              <SidebarLink key={page.yol} href={page.yol} aktif={aktif} indent>
                {page.ad}
              </SidebarLink>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Sidebar İçeriği ───────────────────────────────────────────────────────────

export type SidebarVaryant = 'platform' | 'tenant';

function SidebarContent({
  varyant,
  aktifYol,
  onKapat,
}: {
  varyant: SidebarVaryant;
  aktifYol: string;
  onKapat?: () => void;
}) {
  const abilities = useAuthStore((s) => s.abilities);
  const currentUser = useAuthStore((s) => s.currentUser);
  const isTenantAdmin = currentUser?.role === 'tenant_admin';

  return (
    <div className="flex h-full flex-col border-r border-core-border bg-core-surface">
      {/* Logo + Etiket */}
      <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <span className="font-display text-base font-semibold text-core-fg">
            Kodbox
          </span>
          <span className="rounded-sm bg-core-accent-soft px-2 py-0.5 text-[12px] font-medium text-core-accent">
            {varyant === 'platform' ? 'Platform' : 'Firma'}
          </span>
        </div>
        {onKapat && (
          <button
            onClick={onKapat}
            aria-label="Menüyü kapat"
            className="rounded-sm p-1.5 text-core-muted hover:bg-core-surface-2 hover:text-core-fg lg:hidden"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Menü */}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2">
        {varyant === 'platform' ? (
          // Platform: sabit menü
          PLATFORM_MENU.map((item) => (
            <StatikSidebarOge key={item.yol} item={item} aktifYol={aktifYol} />
          ))
        ) : (
          // Tenant: Genel Bakış + dinamik modüller + admin extras
          <>
            <StatikSidebarOge
              item={{ ad: 'Genel Bakış', yol: '/', ikon: LayoutDashboard }}
              aktifYol={aktifYol}
            />

            {/* Manifest modülleri (entitlement∩grant filtreli) */}
            {moduleManifests.map((m) => (
              <ModulGrubu
                key={m.id}
                manifest={m}
                aktifYol={aktifYol}
                abilities={abilities}
              />
            ))}

            {/* tenant_admin ek: Kullanıcılar / Ayarlar / Oturumlar */}
            {isTenantAdmin && (
              <>
                <div className="my-1 border-t border-core-border" />
                <SidebarLink
                  href="/kullanicilar"
                  aktif={aktifYol.startsWith('/kullanicilar')}
                >
                  <Users size={18} strokeWidth={1.75} />
                  Kullanıcılar
                </SidebarLink>
                <SidebarLink
                  href="/ayarlar/profil"
                  aktif={aktifYol.startsWith('/ayarlar')}
                >
                  <Settings size={18} strokeWidth={1.75} />
                  Ayarlar
                </SidebarLink>
                <SidebarLink
                  href="/oturumlar"
                  aktif={aktifYol.startsWith('/oturumlar')}
                >
                  <ScrollText size={18} strokeWidth={1.75} />
                  Oturumlar
                </SidebarLink>
              </>
            )}
          </>
        )}
      </nav>
    </div>
  );
}

// ── Ana Export ────────────────────────────────────────────────────────────────

export interface SidebarProps {
  varyant?: SidebarVaryant;
}

export function Sidebar({ varyant = 'platform' }: SidebarProps) {
  const aktifYol = usePathname() ?? '';
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);

  const kapat = () => setSidebarOpen(false);

  return (
    <>
      {/* Masaüstü: sabit sol kenar */}
      <aside className="hidden h-full w-[264px] shrink-0 lg:block">
        <SidebarContent varyant={varyant} aktifYol={aktifYol} />
      </aside>

      {/* Mobil: drawer overlay (useUiStore.sidebarOpen) */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          {/* Overlay — tıklamayla kapat */}
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={kapat}
            aria-hidden
          />
          {/* Drawer */}
          <aside className="absolute left-0 top-0 h-full w-[264px] shadow-xl">
            <SidebarContent
              varyant={varyant}
              aktifYol={aktifYol}
              onKapat={kapat}
            />
          </aside>
        </div>
      )}
    </>
  );
}
