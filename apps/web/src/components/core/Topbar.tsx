'use client';

/**
 * Topbar — 56px sticky üst bar (DESIGN.md §8.2, FRONTEND.md §5.2).
 *
 * Sol: breadcrumb (pathname'den türetilir)
 * Sağ: tema toggle + bildirim zili + Avatar (kullanıcı + rol etiketi + DropdownMenu)
 *
 * Tema toggle → ThemeToggle bileşeni → useUiStore.toggleTheme()
 *
 * Not: mobil hamburger kaldırıldı — mobil gezinme artık BottomNav (altta yüzen hap nav,
 * bkz. @/components/core/BottomNav) ile yapılıyor, açılacak bir drawer kalmadı.
 */

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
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
import { BookText } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { NotificationBell } from './NotificationBell';
import { useAuthStore } from '@/lib/store';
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
  'api-dokumanlari': 'API Dokümanları',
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
}

export function Topbar({
  breadcrumb: breadcrumbProp,
  rolEtiketi: _rolEtiketi,
}: TopbarProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const currentUser = useAuthStore((s) => s.currentUser);

  const breadcrumb = breadcrumbProp ?? deriveBreadcrumb(pathname);

  async function handleLogout() {
    await logout();
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-core-border bg-core-surface px-4">
      {/* Sol: Breadcrumb */}
      <div className="flex items-center gap-3">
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

      {/* Sağ: (API Dokümanları — yalnız süper admin) / Tema / Bildirim / Avatar */}
      <div className="flex items-center gap-1">
        {/* API Dokümanları — yalnız platform_admin; Topbar panel+admin ortak olduğu için rol koşullu.
            Doküman /admin altında yaşar (middleware rol soft-redirect). Tema toggle'ının solunda. */}
        {currentUser?.role === 'platform_admin' && (
          <button
            type="button"
            onClick={() => router.push('/admin/api-dokumanlari')}
            aria-label="API Dokümanları"
            title="API Dokümanları"
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-sm text-core-muted transition-colors',
              'hover:bg-core-surface-2 hover:text-core-fg',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
            )}
          >
            <BookText className="h-[18px] w-[18px]" />
          </button>
        )}

        {/* Tema toggle */}
        <ThemeToggle />

        {/* Bildirim zili — okunmamış sayaç + dropdown liste (FRONTEND.md §4.11) */}
        <NotificationBell />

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
