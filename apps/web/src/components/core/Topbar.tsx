'use client';

/**
 * Topbar — 56px sticky üst bar (DESIGN.md §8.2, FRONTEND.md §5.2).
 *
 * Sol: mobil hamburger + breadcrumb (pathname'den türetilir)
 * Sağ: tema toggle + bildirim zili + Avatar (kullanıcı + rol etiketi + DropdownMenu)
 *
 * Tema toggle → ThemeToggle bileşeni → useUiStore.toggleTheme()
 * Mobil hamburger → useUiStore.toggleSidebar()
 */

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Menu } from 'lucide-react';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ThemeToggle } from './ThemeToggle';
import { useAuthStore, useUiStore } from '@/lib/store';
import { logout } from '@/lib/auth/session';
import { cn } from '@/lib/utils';
import type { UserRol } from '@kodbox/shared-types';

// ── Breadcrumb ────────────────────────────────────────────────────────────────

const PATH_MAP: Record<string, string> = {
  admin: 'Platform',
  firmalar: 'Firmalar',
  yeni: 'Yeni',
  moduller: 'Modüller',
  'audit-log': 'Audit Log',
  'cop-kutusu': 'Çöp Kutusu',
  ayarlar: 'Ayarlar',
  guvenlik: 'Güvenlik',
  baglantilar: 'Bağlantılar',
  'e-posta-sablonlari': 'E-posta Şablonları',
  kullanicilar: 'Kullanıcılar',
  'qr-menu': 'QR Menü',
  kategoriler: 'Kategoriler',
  urunler: 'Ürünler',
  masalar: 'Masalar',
  'garson-cagri': 'Garson Çağrı',
  duyurular: 'Duyurular',
  hesap: 'Hesabım',
  profil: 'Profil',
  oturumlar: 'Oturumlar',
  giris: 'Giriş',
  'sifremi-unuttum': 'Şifremi Unuttum',
};

const UUID_PATTERN = /^[0-9a-f-]{32,36}$/i;

function deriveBreadcrumb(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return 'Genel Bakış';
  const labels = segments
    .filter((seg) => !UUID_PATTERN.test(seg)) // UUID'leri atla
    .map((seg) => PATH_MAP[seg] ?? seg.charAt(0).toUpperCase() + seg.slice(1));
  return labels.join(' › ');
}

// ── Rol Etiketi ───────────────────────────────────────────────────────────────

const ROL_ETIKET: Record<UserRol, string> = {
  platform_admin: 'Platform Admin',
  tenant_admin: 'Firma Admin',
  tenant_user: 'Çalışan',
};

function rolEtiketiAl(rol: UserRol | undefined): string {
  if (!rol) return '';
  return ROL_ETIKET[rol] ?? rol;
}

// ── Avatar Harfleri ────────────────────────────────────────────────────────────

function getInitials(ad: string): string {
  return ad
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

// ── Topbar ────────────────────────────────────────────────────────────────────

export interface TopbarProps {
  /** İstenirse dışarıdan özel breadcrumb. */
  breadcrumb?: string;
  /**
   * Eski API uyumluluğu — store'dan currentUser.role kullanılır;
   * bu prop kabul edilir ama store değeri önceliklidir.
   * @deprecated store üzerinden otomatik alınır
   */
  rolEtiketi?: string;
  /** Okunmamış bildirim var mı — verilmezse/false ise zil noktası render edilmez. */
  hasUnread?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Topbar({
  breadcrumb: breadcrumbProp,
  rolEtiketi: _rolEtiketi,
  hasUnread = false,
}: TopbarProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const currentUser = useAuthStore((s) => s.currentUser);

  const breadcrumb = breadcrumbProp ?? deriveBreadcrumb(pathname);

  async function handleLogout() {
    await logout();
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-core-border bg-core-surface px-4">
      {/* Sol: Hamburger (mobil) + Breadcrumb */}
      <div className="flex items-center gap-3">
        {/* Mobil hamburger — DESIGN §8.1 */}
        <button
          aria-label="Menüyü aç"
          onClick={toggleSidebar}
          className={cn(
            'rounded-sm p-1.5 text-core-muted transition-colors',
            'hover:bg-core-surface-2 hover:text-core-fg lg:hidden',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
          )}
        >
          <Menu size={18} strokeWidth={1.75} />
        </button>

        {/* Breadcrumb — DESIGN §8.2 */}
        <span className="text-sm text-core-muted">
          {breadcrumb
            .split(' › ')
            .map((segment, i, arr) => (
              <React.Fragment key={i}>
                <span className={cn(i === arr.length - 1 ? 'text-core-fg font-medium' : '')}>
                  {segment}
                </span>
                {i < arr.length - 1 && (
                  <span className="mx-1 opacity-40">›</span>
                )}
              </React.Fragment>
            ))}
        </span>
      </div>

      {/* Sağ: Tema / Bildirim / Avatar */}
      <div className="flex items-center gap-1">
        {/* Tema toggle */}
        <ThemeToggle />

        {/* Bildirim zili */}
        <button
          aria-label="Bildirimler"
          className={cn(
            'relative rounded-sm p-1.5 text-core-muted transition-colors',
            'hover:bg-core-surface-2 hover:text-core-fg',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
          )}
        >
          <Bell size={18} strokeWidth={1.75} />
          {/* Bildirim noktası — yalnız gerçek okunmamış veri varsa */}
          {hasUnread && (
            <span
              aria-hidden
              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-core-danger"
            />
          )}
        </button>

        {/* Kullanıcı avatar dropdown */}
        {currentUser && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className={cn(
                  'ml-1 flex items-center gap-2 rounded-sm p-1 transition-colors',
                  'hover:bg-core-surface-2',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
                )}
                aria-label="Kullanıcı menüsü"
              >
                <Avatar className="h-7 w-7">
                  <AvatarImage src={undefined} alt={currentUser.ad} />
                  <AvatarFallback className="text-[10px]">
                    {getInitials(currentUser.ad)}
                  </AvatarFallback>
                </Avatar>
                {/* Rol etiketi — masaüstünde göster */}
                <span
                  aria-hidden
                  className="hidden rounded-sm bg-core-surface-2 px-2 py-0.5 text-[12px] font-medium text-core-muted sm:block"
                >
                  {rolEtiketiAl(currentUser.role)}
                </span>
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-core-fg">
                    {currentUser.ad}
                  </span>
                  <span className="text-xs text-core-muted truncate">
                    {currentUser.eposta}
                  </span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => router.push('/hesap/profil')}
              >
                Hesabım
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                destructive
                onClick={handleLogout}
              >
                Çıkış yap
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
}
