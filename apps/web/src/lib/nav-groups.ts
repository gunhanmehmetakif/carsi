'use client';

/**
 * Paylaşılan navigasyon türetimi — koyu rail (Sidebar) ve mobil bottom-nav (BottomNav)
 * AYNI üst-seviye öğe listesini tüketir; iş mantığı (ability filtresi, aktif-yol
 * hesaplama) burada TEK yerde durur, iki bileşende kopyalanmaz.
 *
 * Taşınan mantık (birebir korunur):
 *   - Eski Sidebar.tsx `PLATFORM_MENU` → platformGroups()
 *   - Eski Sidebar.tsx `ModulGrubu`/`ModulGrupAcilir` ability filtresi + hub/sub kuralı → moduleNavGroup()
 *   - Eski Sidebar.tsx `yolAktif` → aynen burada
 *
 * Not (kaynak doğruluk — CLAUDE.md §0): Platform "Ayarlar" eskiden tek düz linkti
 * (`/admin/ayarlar/guvenlik`). Yeni tasarım (tasarim-testleri/06-platform-tek-sidebar.html)
 * bunu akordeona çeviriyor; 3 alt sayfa (`guvenlik`, `baglantilar`, `e-posta-sablonlari`)
 * zaten FRONTEND.md §6.B.11-13'te tanımlı ve route'ları mevcut — yeni sayfa İCAT EDİLMEDİ,
 * sadece var olan 3 route'a sidebar'dan da erişim açıldı.
 */

import * as React from 'react';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Building2,
  Boxes,
  ScrollText,
  Trash2,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '@/lib/store';
import { moduleManifests } from '@/lib/manifests';
import { ikonuCoz } from '@/lib/icon-map';
import { gorunurMu } from '@/lib/ability';
import { useNavBadges } from '@/lib/nav-badges';
import type { ModuleManifest } from '@kodbox/module-contract';

export type SidebarVaryant = 'platform' | 'tenant';

export interface NavSubItem {
  ad: string;
  yol: string;
  aktif: boolean;
}

export interface NavGroup {
  id: string;
  ad: string;
  ikon: LucideIcon;
  /** Tıklanınca gidilecek yol — grup ise hub (anaSayfa), tek sayfaysa o sayfa. */
  href: string;
  cnt?: number;
  /** Bu öğeden önce görsel ayraç (rail'de ince çizgi). */
  ayrac?: boolean;
  /** >1 alt sayfa varsa akordeon; yoksa düz link. */
  sub?: NavSubItem[];
  /** Rail ikon-tile / bottom-nav vurgusu — hub ya da herhangi bir alt sayfa aktifse true. */
  aktif: boolean;
}

/**
 * Bir route aktif mi? Tam eşleşme VEYA gerçek alt-yol.
 * Çıplak `startsWith` yanlıştır: `/musteri-bulma`.startsWith kontrolü
 * `/musteri-bulma/gecmis`'i de yakalar. Ayraç kontrolü bunu keser.
 */
function yolAktif(aktifYol: string, yol: string): boolean {
  return aktifYol === yol || aktifYol.startsWith(`${yol}/`);
}

// ── Platform menüsü (sabit) ────────────────────────────────────────────────────

const AYARLAR_SAYFALARI: Array<{ ad: string; yol: string }> = [
  { ad: 'Güvenlik (2FA)', yol: '/admin/ayarlar/guvenlik' },
  { ad: 'Bağlantılar', yol: '/admin/ayarlar/baglantilar' },
  { ad: 'E-posta şablonları', yol: '/admin/ayarlar/e-posta-sablonlari' },
];

function platformGroups(aktifYol: string): NavGroup[] {
  // Ev/ana rotalar için TAM eşleşme, diğerleri için startsWith (eski StatikSidebarOge mantığı).
  const staticAktif = (yol: string) =>
    yol === '/admin' ? aktifYol === yol : aktifYol.startsWith(yol);

  const ayarlarSub: NavSubItem[] = AYARLAR_SAYFALARI.map((s) => ({
    ad: s.ad,
    yol: s.yol,
    aktif: yolAktif(aktifYol, s.yol),
  }));

  return [
    {
      id: 'genel-bakis',
      ad: 'Genel Bakış',
      ikon: LayoutDashboard,
      href: '/admin',
      aktif: staticAktif('/admin'),
    },
    {
      id: 'firmalar',
      ad: 'Firmalar',
      ikon: Building2,
      href: '/admin/firmalar',
      aktif: staticAktif('/admin/firmalar'),
    },
    {
      id: 'moduller',
      ad: 'Modüller',
      ikon: Boxes,
      href: '/admin/moduller',
      aktif: staticAktif('/admin/moduller'),
    },
    {
      id: 'audit-log',
      ad: 'Audit Log',
      ikon: ScrollText,
      href: '/admin/audit-log',
      aktif: staticAktif('/admin/audit-log'),
    },
    {
      id: 'cop-kutusu',
      ad: 'Çöp Kutusu',
      ikon: Trash2,
      href: '/admin/cop-kutusu',
      aktif: staticAktif('/admin/cop-kutusu'),
    },
    {
      id: 'ayarlar',
      ad: 'Ayarlar',
      ikon: Settings,
      href: ayarlarSub[0].yol,
      ayrac: true,
      sub: ayarlarSub,
      aktif: ayarlarSub.some((s) => s.aktif),
    },
  ];
}

// ── Tenant menüsü (dinamik — moduleManifests) ───────────────────────────────────

/**
 * Tek modül manifestini NavGroup'a çevirir (eski ModulGrubu/ModulGrupAcilir mantığı).
 * Yetkisiz sayfa filtrelenir; hiç görünür sayfa kalmazsa modül tamamen gizlenir
 * (DOM'a hiç basılmaz — MODULE-STANDARD kuralı).
 *
 * Dondurulmuş modülde yazma-cap'li sayfalar (örn. "Yeni Arama" →
 * `musteri_bulma.arama.olustur`) `gorunurMu` tarafından süzülür → sidebar sunucunun
 * 403'üyle tutarlı kalır.
 */
function moduleNavGroup(
  manifest: ModuleManifest,
  aktifYol: string,
  abilities: string[],
  dondurulmusModuller: string[],
  cnt?: number,
): NavGroup | null {
  const visiblePages = manifest.sidebar.sayfalar.filter((page) => {
    const cap = page.capability ?? page.icOzellik;
    return cap ? gorunurMu(abilities, dondurulmusModuller, cap) : true;
  });
  if (visiblePages.length === 0) return null;

  const ikon = ikonuCoz(manifest.ikon);

  // Tek görünür sayfa → düz link (yetki daraldığında bile hub'a değil sayfaya gider;
  // grup+anaSayfa tanımlıysa hub'a — MODULE-STANDARD §1.18).
  if (manifest.sidebar.tip === 'link' || visiblePages.length === 1) {
    const hedef =
      manifest.sidebar.tip === 'grup' && manifest.sidebar.anaSayfa
        ? manifest.sidebar.anaSayfa
        : visiblePages[0].yol;
    return {
      id: manifest.id,
      ad: manifest.ad,
      ikon,
      href: hedef,
      cnt,
      aktif: yolAktif(aktifYol, hedef),
    };
  }

  // Çok sayfa → akordeon
  const hubYolu = manifest.sidebar.anaSayfa;
  const sub: NavSubItem[] = visiblePages.map((p) => ({
    ad: p.ad,
    yol: p.yol,
    aktif: yolAktif(aktifYol, p.yol),
  }));
  const hubAktif = hubYolu != null && aktifYol === hubYolu;
  const herhangiAktif = hubAktif || sub.some((s) => s.aktif);

  return {
    id: manifest.id,
    ad: manifest.ad,
    ikon,
    href: hubYolu ?? visiblePages[0].yol,
    cnt,
    sub,
    aktif: herhangiAktif,
  };
}

function tenantGroups(
  aktifYol: string,
  abilities: string[],
  dondurulmusModuller: string[],
  isTenantAdmin: boolean,
  badges: Record<string, number>,
): NavGroup[] {
  const groups: NavGroup[] = [
    {
      id: 'genel-bakis',
      ad: 'Genel Bakış',
      ikon: LayoutDashboard,
      href: '/',
      aktif: aktifYol === '/',
    },
  ];

  for (const manifest of moduleManifests) {
    const grup = moduleNavGroup(
      manifest,
      aktifYol,
      abilities,
      dondurulmusModuller,
      badges[manifest.id],
    );
    if (grup) groups.push(grup);
  }

  if (isTenantAdmin) {
    groups.push(
      {
        id: 'kullanicilar',
        ad: 'Kullanıcılar',
        ikon: Users,
        href: '/kullanicilar',
        ayrac: true,
        aktif: aktifYol.startsWith('/kullanicilar'),
      },
      {
        id: 'ayarlar',
        ad: 'Ayarlar',
        ikon: Settings,
        href: '/ayarlar/profil',
        aktif: aktifYol.startsWith('/ayarlar'),
      },
      {
        id: 'oturumlar',
        ad: 'Oturumlar',
        ikon: ScrollText,
        href: '/oturumlar',
        aktif: aktifYol.startsWith('/oturumlar'),
      },
    );
  }

  return groups;
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useNavGroups(varyant: SidebarVaryant): NavGroup[] {
  const aktifYol = usePathname() ?? '';
  const abilities = useAuthStore((s) => s.abilities);
  const dondurulmusModuller = useAuthStore((s) => s.dondurulmusModuller);
  const currentUser = useAuthStore((s) => s.currentUser);
  const isTenantAdmin = currentUser?.role === 'tenant_admin';
  // Canlı sidebar sayaç rozetleri (yalnız tenant varyantında anlamlı; platform boş harita).
  const badges = useNavBadges();

  return React.useMemo(() => {
    if (varyant === 'platform') return platformGroups(aktifYol);
    return tenantGroups(aktifYol, abilities, dondurulmusModuller, isTenantAdmin, badges);
  }, [varyant, aktifYol, abilities, dondurulmusModuller, isTenantAdmin, badges]);
}
