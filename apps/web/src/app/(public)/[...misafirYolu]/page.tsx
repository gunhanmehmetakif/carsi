'use client';

/**
 * Misafir QR Dijital Menü — qr.kodbox.com.tr/{firmaSlug}/menu/[masaKodu]
 * (FRONTEND.md §6.G, §5.5; DESIGN.md §9-10; prd.md "Anonim/public erişim").
 *
 * Katman 2 — Tenant-Branded Surface:
 *   firma --brand-* token'larını override eder; yapı ve erişilebilirlik sabittir.
 *
 * Yol şeması: misafirYolu[0] = firmaSlug, [1] = 'menu', [2] = masaKodu.
 * Diğer yollar → nazik 404.
 *
 * Auth yok; publicApi kullanılır; garson çağır = cooldown + localStorage.
 * Cross-module: menü yanıtındaki aktifDuyurular → duyuru şeridi.
 */

import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  Bell,
  Megaphone,
  UtensilsCrossed,
  LayoutGrid,
  List,
  Search,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandThemeProvider } from '@/components/core/BrandThemeProvider';
import { publicApi } from '@/lib/api/endpoints';
import { ApiRequestError } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import { cn } from '@/lib/utils';
import { AcilisAnimasyonuOverlay } from '@/components/qr/AcilisAnimasyonuOverlay';

// ── Core misafir sabit palet (DESIGN.md §3.3) ─────────────────────────────────
// Tenant katmanında DEĞİŞMEZ; dark mode'dan bağımsız (misafir yüzeyi her zaman
// light). globals.css/tailwind.config.ts'e dokunmadan tek kaynak olsun diye
// yerel CSS custom property'ler olarak tanımlanır (kök elemente uygulanır).
const GUEST_PALETTE_VARS = {
  '--guest-fg': '#16191D',
  '--guest-muted': '#5B6470',
  '--guest-border': '#E4E7EC',
  '--guest-surface-2': '#F5F6F8',
  '--guest-icon-muted': '#9AA3AE',
  // Sticky yığın yüksekliği — kategori sekmeleri (nav) bu kadar aşağıdan
  // yapışır. Header içeriği (logo h-10=40px) + py-3 (24px) + border (1px) = 65px.
  // Tek kaynak: nav'ın `top`'u ve scroll offset fallback'i buradan okur.
  '--guest-header-h': '65px',
} as React.CSSProperties;

// ─── Tipler ───────────────────────────────────────────────────────────────────

interface UrunDto {
  id: string;
  ad: string;
  aciklama?: string | null;
  fiyat: number;
  gorselUrl?: string | null;
  durum: 'gorunur' | 'tukendi' | 'gizli';
  kategoriId: string;
  sira?: number;
}

interface KategoriDto {
  id: string;
  ad: string;
  sira?: number;
  urunler: UrunDto[];
}

interface AktifDuyuruDto {
  id?: string;
  baslik: string;
  icerik?: string;
}

interface PublicMenuDto {
  firmaAd: string;
  firmaLogoUrl?: string | null;
  brandPrimary?: string | null;
  brandSecondary?: string | null;
  masaAd: string;
  masaKodu: string;
  kategoriler: KategoriDto[];
  /** Cross-module kapı: Duyuru modülünden aktif duyurular (FRONTEND.md §6.E.2). */
  aktifDuyurular?: AktifDuyuruDto[] | null;
  /** Firma bu entitlement'ı açtıysa garson butonu gösterilir. */
  garsonCagriEntitlement: boolean;
  /** Ayarlar sayfasından açılıp kapatılan misafir karşılama animasyonu. */
  acilisAnimasyonuAktif: boolean;
  acilisAnimasyonuTuru?: string;
}

// ─── Sabitler ─────────────────────────────────────────────────────────────────

const GARSON_COOLDOWN_MS = 60_000; // 60 saniye
const GORUNUM_STORAGE_KEY = 'kodbox-menu-gorunum';

function garsonCooldownKey(masaKodu: string): string {
  return `kodbox-garson-cooldown-${masaKodu}`;
}

function getGarsonCooldownRemainingMs(masaKodu: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const stored = localStorage.getItem(garsonCooldownKey(masaKodu));
    if (!stored) return 0;
    const elapsed = Date.now() - parseInt(stored, 10);
    return Math.max(0, GARSON_COOLDOWN_MS - elapsed);
  } catch {
    return 0;
  }
}

function setGarsonCooldown(masaKodu: string): void {
  try {
    localStorage.setItem(garsonCooldownKey(masaKodu), String(Date.now()));
  } catch {
    /* localStorage erişilemez — sessizce devam */
  }
}

// ─── Bileşenler ───────────────────────────────────────────────────────────────

/**
 * Yükleme sırasında gösterilen nötr beyaz splash (marka rengi olmadan).
 *
 * Bilinçli olarak iskelet DEĞİL: `acilisAnimasyonuAktif` bilgisi ancak menü
 * verisi geldikten sonra bilinebildiğinden, yükleme anında animasyonun açık
 * olup olmadığını bilemeyiz. Gri iskelet placeholder'ları göstermek, animasyon
 * açık firmalarda "gri iskelet → beyaz animasyon → menü" gibi rahatsız edici
 * bir çift geçişe yol açıyordu. Açılış animasyonu overlay'i de beyaz zeminli
 * olduğundan, yüklemede düz beyaz + ince bir yükleniyor göstergesi kullanmak
 * her iki duruma da dikişsiz geçiş sağlar.
 */
function MenuYuklemeSplash() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-white"
      style={GUEST_PALETTE_VARS}
      role="status"
      aria-label="Menü yükleniyor"
    >
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-[color:var(--guest-border)] border-t-[color:var(--guest-icon-muted)]"
        aria-hidden="true"
      />
    </div>
  );
}

/**
 * Geçici hata (ağ / 5xx) — gerçek 404'ten ayrıdır: burada menü büyük olasılıkla
 * mevcut ama an itibarıyla erişilemiyor, bu yüzden kullanıcıya tekrar deneme
 * verilir (sayfayı yenilemeye zorlamak yerine).
 */
function MenuHataDurumu({
  onRetry,
  deneniyor,
}: {
  onRetry: () => void;
  deneniyor: boolean;
}) {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center bg-white px-6 text-center"
      style={GUEST_PALETTE_VARS}
      role="alert"
    >
      <WifiOff
        className="mb-4 h-12 w-12 text-[color:var(--guest-icon-muted)]"
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <h1 className="font-display text-2xl font-semibold text-[color:var(--guest-fg)]">
        Menü şu an yüklenemedi
      </h1>
      <p className="mt-2 max-w-sm text-sm text-[color:var(--guest-muted)]">
        Bağlantıda geçici bir sorun olabilir. Lütfen tekrar deneyin.
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={deneniyor}
        className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[color:var(--guest-border)] bg-white px-6 py-2.5 text-sm font-medium text-[color:var(--guest-fg)] transition-colors hover:bg-[color:var(--guest-surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[color:var(--guest-icon-muted)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <RefreshCw
          className={cn('h-4 w-4', deneniyor && 'animate-spin')}
          aria-hidden="true"
        />
        {deneniyor ? 'Deneniyor…' : 'Tekrar dene'}
      </button>
    </div>
  );
}

/** Hatalı masa/firma için marka rengi olmayan nötr 404. */
function NazikNotFound() {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center bg-white px-6 text-center"
      style={GUEST_PALETTE_VARS}
    >
      <UtensilsCrossed
        className="mb-4 h-12 w-12 text-[color:var(--guest-icon-muted)]"
        strokeWidth={1.5}
        aria-hidden="true"
      />
      <h1 className="font-display text-2xl font-semibold text-[color:var(--guest-fg)]">
        Menü bulunamadı
      </h1>
      <p className="mt-2 max-w-sm text-sm text-[color:var(--guest-muted)]">
        Bu QR kod artık geçerli değil ya da menü mevcut değil. Lütfen
        kafenin personeliyle iletişime geçin.
      </p>
    </div>
  );
}

// ─── Sayfa ────────────────────────────────────────────────────────────────────

export default function MisafirMenuPage() {
  const params = useParams<{ misafirYolu: string[] }>();
  const misafirYolu = Array.isArray(params?.misafirYolu)
    ? params.misafirYolu
    : [];

  // Yol ayrıştırma: yalnız '{slug}/menu/{masaKodu}' desteklenir
  const isMenuRoute =
    misafirYolu.length === 3 && misafirYolu[1] === 'menu';
  const masaKodu: string | null = isMenuRoute ? (misafirYolu[2] ?? null) : null;

  // Tenant slug — path'in ilk segmentinden gelir (qr.kodbox.com.tr/{slug}/menu/..).
  // Web sabit bir API domain'ine fetch yaptığından Host backend'de gerçek tenant'ı
  // yansıtmaz; bu yüzden slug açık `x-kodbox-tenant-slug` header'ı ile gönderilir
  // (bkz. lib/api/endpoints.ts publicApi).
  const tenantSlug: string | undefined = isMenuRoute
    ? (misafirYolu[0] ?? undefined)
    : undefined;

  // ── Aktif kategori + garson çağır durumu ──────────────────────────────────────
  const [aktifKategoriId, setAktifKategoriId] = React.useState<string | null>(null);
  const [garsonGonderildi, setGarsonGonderildi] = React.useState(false);
  const [cooldownSaniye, setCooldownSaniye] = React.useState(0);

  // Açılış animasyonu — her mount'ta `false` başlar → "her ziyarette oynar".
  const [acilisKapandi, setAcilisKapandi] = React.useState(false);

  // Cooldown başlangıç değeri (localStorage'dan)
  React.useEffect(() => {
    if (!masaKodu) return;
    const remaining = getGarsonCooldownRemainingMs(masaKodu);
    if (remaining > 0) {
      setCooldownSaniye(Math.ceil(remaining / 1000));
    }
  }, [masaKodu]);

  // Cooldown geri sayım zamanlayıcısı
  React.useEffect(() => {
    if (cooldownSaniye <= 0) return;
    const id = setInterval(() => {
      setCooldownSaniye((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownSaniye]);

  // ── Menü verisi ───────────────────────────────────────────────────────────────
  const {
    data: menu,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: queryKeys.publicMenu(masaKodu ?? ''),
    queryFn: async () => {
      const result = await publicApi.menu(masaKodu!, tenantSlug);
      return result as PublicMenuDto;
    },
    enabled: !!masaKodu,
    retry: 1,
    staleTime: 60_000, // 60s ISR benzeri client-side cache
  });

  // ── Garson çağır mutasyonu ────────────────────────────────────────────────────
  const garsonMutation = useMutation({
    mutationFn: () => publicApi.garsonCagri(masaKodu!, tenantSlug),
    onSuccess: () => {
      setGarsonGonderildi(true);
      setGarsonCooldown(masaKodu!);
      setCooldownSaniye(Math.ceil(GARSON_COOLDOWN_MS / 1000));
      // 3 saniye sonra "çağrıldı" göstergesini gizle (cooldown devam eder)
      setTimeout(() => setGarsonGonderildi(false), 3000);
    },
    onError: () => {
      toast.error('Garson çağrılamadı. Lütfen tekrar deneyin.');
    },
  });

  // İlk kategoriyi varsayılan olarak seç
  React.useEffect(() => {
    if (menu?.kategoriler?.length && aktifKategoriId === null) {
      const ilk = menu.kategoriler.find((k) =>
        k.urunler.some((u) => u.durum !== 'gizli'),
      );
      if (ilk) setAktifKategoriId(ilk.id);
    }
  }, [menu, aktifKategoriId]);

  // ── Görünüm (grid/liste) + arama ───────────────────────────────────────────────
  const [gorunum, setGorunum] = React.useState<'grid' | 'liste'>('grid');
  const [arama, setArama] = React.useState('');

  // Sticky header ve kategori çubuğu — scroll offset'i sihirli sayı yerine
  // bunların gerçek yüksekliğinden ölçülür (ileride header değişse de doğru kalır).
  const headerRef = React.useRef<HTMLElement>(null);
  const navRef = React.useRef<HTMLElement>(null);

  // Kayıtlı görünüm tercihini yükle (SSR güvenli, localStorage erişilemezse sessizce geç)
  React.useEffect(() => {
    try {
      const kayitli = localStorage.getItem(GORUNUM_STORAGE_KEY);
      if (kayitli === 'liste' || kayitli === 'grid') setGorunum(kayitli);
    } catch {
      /* localStorage erişilemez — varsayılan grid ile devam */
    }
  }, []);

  function gorunumDegistir(yeni: 'grid' | 'liste') {
    setGorunum(yeni);
    try {
      localStorage.setItem(GORUNUM_STORAGE_KEY, yeni);
    } catch {
      /* localStorage erişilemez — sessizce geç */
    }
  }

  // ── Erken dönüşler (hooks tamamlandıktan sonra) ───────────────────────────────

  // Geçersiz yol
  if (!isMenuRoute) return <NazikNotFound />;

  // Yükleniyor — nötr beyaz splash (iskelet değil; animasyona dikişsiz geçiş)
  if (isLoading) return <MenuYuklemeSplash />;

  // Hata ayrımı: 404 = gerçekten geçersiz QR/masa → nazik "bulunamadı".
  // Diğer her şey (5xx, ağ hatası, zaman aşımı) = geçici → tekrar dene.
  if (isError) {
    const status = error instanceof ApiRequestError ? error.status : 0;
    if (status === 404) return <NazikNotFound />;
    return (
      <MenuHataDurumu onRetry={() => void refetch()} deneniyor={isFetching} />
    );
  }

  // Başarılı ama veri yok — beklenmedik; nazik bulunamadı.
  if (!menu) return <NazikNotFound />;

  // ── Yardımcılar ───────────────────────────────────────────────────────────────

  const brandPrimary = menu.brandPrimary ?? '#532468';

  /** Gizli olmayan ürünleri olan kategoriler. */
  const gorunurKategoriler = menu.kategoriler.filter((k) =>
    k.urunler.some((u) => u.durum !== 'gizli'),
  );

  const menuBos = gorunurKategoriler.length === 0;

  /** Arama sorgusuyla eşleşiyor mu (ad veya açıklama, case-insensitive). */
  function eslesiyorMu(urun: UrunDto): boolean {
    if (!arama.trim()) return true;
    const q = arama.trim().toLowerCase();
    return (
      urun.ad.toLowerCase().includes(q) ||
      (urun.aciklama ?? '').toLowerCase().includes(q)
    );
  }

  const aramaAktif = arama.trim().length > 0;
  const aramaSonucuBos =
    aramaAktif &&
    !menuBos &&
    gorunurKategoriler.every(
      (kat) =>
        !kat.urunler.some((u) => u.durum !== 'gizli' && eslesiyorMu(u)),
    );

  /** Bir kategoriye kaydır ve sekmeyi etkinleştir. */
  function scrollToKategori(katId: string) {
    setAktifKategoriId(katId);
    const el = document.getElementById(`kat-${katId}`);
    if (el) {
      // Sticky yığının gerçek yüksekliği (header + kategori çubuğu) ölçülür;
      // sabit tahmin yerine gerçek değer → başlık çubuğun altında saklanmaz.
      const headerH = headerRef.current?.offsetHeight ?? 65;
      const navH = navRef.current?.offsetHeight ?? 49;
      const offset = headerH + navH + 8; // 8px nefes payı
      const top = el.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }

  const isGarsonDisabled =
    cooldownSaniye > 0 || garsonMutation.isPending;

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <BrandThemeProvider
      brandPrimary={brandPrimary}
      brandSecondary={menu.brandSecondary ?? undefined}
      brandLogo={menu.firmaLogoUrl ?? undefined}
    >
      <div
        className="flex min-h-screen flex-col bg-white"
        style={{ fontFamily: 'Inter, system-ui, sans-serif', ...GUEST_PALETTE_VARS }}
      >
        {/* ── Açılış animasyonu — her ziyarette, veri geldikten hemen sonra ── */}
        {menu.acilisAnimasyonuAktif && !acilisKapandi && (
          <AcilisAnimasyonuOverlay
            tur={menu.acilisAnimasyonuTuru ?? 'coffee-love'}
            onBitti={() => setAcilisKapandi(true)}
          />
        )}

        {/* ── Sticky Firma Başlığı (FRONTEND.md §5.5 ASCII wireframe) ── */}
        <header
          ref={headerRef}
          className="sticky top-0 z-30 border-b bg-white px-4 py-3 shadow-sm"
          style={{ borderBottomColor: 'var(--brand-primary-soft, #F3EBF8)' }}
        >
          <div className="mx-auto flex max-w-lg items-center justify-between gap-4">
            {/* Logo + firma adı */}
            <div className="flex items-center gap-3 min-w-0">
              {menu.firmaLogoUrl ? (
                <img
                  src={menu.firmaLogoUrl}
                  alt={menu.firmaAd}
                  width={40}
                  height={40}
                  className="h-10 w-10 flex-shrink-0 rounded-full object-cover"
                />
              ) : (
                <div
                  className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                  style={{
                    background: 'var(--brand-primary)',
                    color: 'var(--brand-on-primary)',
                  }}
                  aria-hidden="true"
                >
                  {menu.firmaAd.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="truncate text-base font-semibold text-[color:var(--guest-fg)]">
                {menu.firmaAd}
              </span>
            </div>
            {/* Masa rozeti */}
            <span
              className="flex-shrink-0 rounded-full px-3 py-1 text-xs font-medium"
              style={{
                background: 'var(--brand-primary-soft)',
                color: 'var(--brand-primary-text-safe)',
              }}
            >
              {menu.masaAd}
            </span>
          </div>
        </header>

        {/* ── Sticky Kategori Sekmeleri + Görünüm Seçimi ── */}
        {gorunurKategoriler.length > 0 && (
          <nav
            ref={navRef}
            className="sticky z-20 border-b bg-white"
            style={{
              top: 'var(--guest-header-h)',
              borderBottomColor: 'var(--guest-border)',
            }}
            aria-label="Menü kategorileri"
          >
            <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-2">
              <div className="flex flex-1 gap-1 overflow-x-auto">
                {gorunurKategoriler.map((kat) => {
                  const isActive = aktifKategoriId === kat.id;
                  return (
                    <button
                      key={kat.id}
                      type="button"
                      onClick={() => scrollToKategori(kat.id)}
                      aria-pressed={isActive}
                      className="inline-flex min-h-[44px] flex-shrink-0 items-center rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--brand-primary)]"
                      style={
                        isActive
                          ? {
                              background: 'var(--brand-primary)',
                              color: 'var(--brand-on-primary)',
                            }
                          : {
                              background: 'var(--brand-primary-soft)',
                              color: 'var(--brand-primary-text-safe)',
                            }
                      }
                    >
                      {kat.ad}
                    </button>
                  );
                })}
              </div>

              {/* Görünüm seçimi: grid / liste */}
              <div className="flex flex-shrink-0 gap-1">
                {(
                  [
                    { deger: 'grid' as const, ikon: LayoutGrid, etiket: 'Izgara görünüm' },
                    { deger: 'liste' as const, ikon: List, etiket: 'Liste görünüm' },
                  ]
                ).map(({ deger, ikon: Ikon, etiket }) => {
                  const isActive = gorunum === deger;
                  return (
                    <button
                      key={deger}
                      type="button"
                      onClick={() => gorunumDegistir(deger)}
                      aria-pressed={isActive}
                      aria-label={etiket}
                      className="flex min-h-[44px] min-w-[44px] flex-shrink-0 items-center justify-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--brand-primary)]"
                      style={
                        isActive
                          ? {
                              background: 'var(--brand-primary)',
                              color: 'var(--brand-on-primary)',
                            }
                          : {
                              background: 'var(--brand-primary-soft)',
                              color: 'var(--brand-primary-text-safe)',
                            }
                      }
                    >
                      <Ikon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        )}

        {/* ── Ana İçerik ── */}
        {/* flex-1: az üründe/boş menüde büyüyerek footer'ı her zaman dibe iter.
            w-full: flex kolon içinde mx-auto ile ortalama korunur. */}
        <main className="mx-auto w-full max-w-lg flex-1 px-4 py-6">
          {/* Arama kutusu */}
          {!menuBos && (
            <div className="relative mb-6">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--guest-icon-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={arama}
                onChange={(e) => setArama(e.target.value)}
                placeholder="Ürün ara…"
                aria-label="Menüde ürün ara"
                className="w-full rounded-full border border-[color:var(--guest-border)] bg-white px-4 py-2.5 pl-10 text-sm text-[color:var(--guest-fg)] placeholder:text-[color:var(--guest-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              />
            </div>
          )}

          {/* Menü boş durumu */}
          {menuBos && (
            <div className="py-20 text-center">
              <UtensilsCrossed
                className="mx-auto mb-4 h-12 w-12 text-[color:var(--guest-icon-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="text-lg font-semibold text-[color:var(--guest-fg)]">
                Menü hazırlanıyor
              </p>
              <p className="mt-1 text-sm text-[color:var(--guest-muted)]">
                Yakında burada görebileceksiniz.
              </p>
            </div>
          )}

          {/* Duyuru şeridi — cross-module kapısından gelen aktif duyurular */}
          {!menuBos &&
            menu.aktifDuyurular &&
            menu.aktifDuyurular.length > 0 && (
              <div
                className="mb-6 flex items-start gap-3 rounded-[10px] px-4 py-3"
                style={{ background: 'var(--brand-primary-soft)' }}
                role="note"
                aria-label="Firma duyuruları"
              >
                <Megaphone
                  className="mt-0.5 h-4 w-4 flex-shrink-0"
                  style={{ color: 'var(--brand-primary-text-safe)' }}
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  {menu.aktifDuyurular.map((duyuru, idx) => (
                    <div key={duyuru.id ?? idx}>
                      <p
                        className="text-sm font-medium"
                        style={{ color: 'var(--brand-primary-text-safe)' }}
                      >
                        {duyuru.baslik}
                      </p>
                      {duyuru.icerik && (
                        <p
                          className="text-xs"
                          style={{ color: 'var(--brand-primary-text-safe)', opacity: 0.85 }}
                        >
                          {duyuru.icerik}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

          {/* Arama sonucu tümüyle boşsa */}
          {aramaSonucuBos && (
            <div className="py-16 text-center">
              <Search
                className="mx-auto mb-4 h-10 w-10 text-[color:var(--guest-icon-muted)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="text-base font-semibold text-[color:var(--guest-fg)]">
                Sonuç bulunamadı
              </p>
              <p className="mt-1 text-sm text-[color:var(--guest-muted)]">
                Farklı bir arama terimi deneyin.
              </p>
            </div>
          )}

          {/* Kategori + Ürün Kartları */}
          {gorunurKategoriler.map((kat) => {
            const gorunurUrunler = kat.urunler.filter(
              (u) => u.durum !== 'gizli' && eslesiyorMu(u),
            );
            if (!gorunurUrunler.length) return null;

            return (
              <section key={kat.id} id={`kat-${kat.id}`} className="mb-8">
                {/* Kategori başlığı (DESIGN.md §9.2) */}
                <div className="mb-4 flex items-center gap-3">
                  <h2 className="text-lg font-semibold leading-tight text-[color:var(--guest-fg)]">
                    {kat.ad}
                  </h2>
                  {/* Sol aksan şeridi → --brand-primary */}
                  <div
                    className="h-0.5 flex-1 rounded-full"
                    style={{ background: 'var(--brand-primary)' }}
                    aria-hidden="true"
                  />
                </div>

                {gorunum === 'grid' ? (
                  /* 2 sütun ürün grid — görsel 1:1 kare (admin yükleme ile aynı oran) */
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {gorunurUrunler.map((urun) => {
                      const tukendi = urun.durum === 'tukendi';
                      return (
                        <div
                          key={urun.id}
                          className="overflow-hidden rounded-[10px] border border-[color:var(--guest-border)] bg-white"
                          aria-label={`${urun.ad}, ${tukendi ? 'tükendi' : `₺${urun.fiyat}`}`}
                        >
                          {/* Ürün görseli (DESIGN.md §9.1) */}
                          {urun.gorselUrl ? (
                            <img
                              src={urun.gorselUrl}
                              alt={urun.ad}
                              className={cn(
                                'aspect-square w-full object-cover',
                                tukendi && 'opacity-50 grayscale',
                              )}
                              loading="lazy"
                            />
                          ) : (
                            <div
                              className={cn(
                                'flex aspect-square w-full items-center justify-center bg-[color:var(--guest-surface-2)]',
                                tukendi && 'opacity-50 grayscale',
                              )}
                            >
                              <UtensilsCrossed
                                className="h-8 w-8 text-[color:var(--guest-icon-muted)]"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                            </div>
                          )}

                          {/* Ürün bilgisi */}
                          <div className="p-3">
                            <p className="text-sm font-semibold leading-snug text-[color:var(--guest-fg)]">
                              {urun.ad}
                            </p>
                            {urun.aciklama && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-[color:var(--guest-muted)]">
                                {urun.aciklama}
                              </p>
                            )}
                            <div className="mt-2 flex items-center justify-between gap-1">
                              {/* Fiyat (DESIGN.md §9.3 — mono tabular-nums) */}
                              {!tukendi ? (
                                <span
                                  className="font-mono text-sm font-semibold tabular-nums"
                                  style={{ color: 'var(--brand-primary-text-safe)' }}
                                >
                                  ₺
                                  {urun.fiyat.toLocaleString('tr-TR', {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                              ) : (
                                <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--guest-icon-muted)] line-through">
                                  ₺
                                  {urun.fiyat.toLocaleString('tr-TR', {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                              )}

                              {/* Tükendi rozeti */}
                              {tukendi && (
                                <span className="rounded-full bg-[color:var(--guest-surface-2)] px-2 py-0.5 text-xs text-[color:var(--guest-muted)]">
                                  Tükendi
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Liste görünümü — yatay satır: küçük kare görsel + isim/açıklama + fiyat */
                  <div className="space-y-2">
                    {gorunurUrunler.map((urun) => {
                      const tukendi = urun.durum === 'tukendi';
                      return (
                        <div
                          key={urun.id}
                          className="flex items-center gap-3 overflow-hidden rounded-[10px] border border-[color:var(--guest-border)] bg-white p-2"
                          aria-label={`${urun.ad}, ${tukendi ? 'tükendi' : `₺${urun.fiyat}`}`}
                        >
                          {/* Ürün görseli */}
                          <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-[8px]">
                            {urun.gorselUrl ? (
                              <img
                                src={urun.gorselUrl}
                                alt={urun.ad}
                                className={cn(
                                  'aspect-square h-full w-full object-cover',
                                  tukendi && 'opacity-50 grayscale',
                                )}
                                loading="lazy"
                              />
                            ) : (
                              <div
                                className={cn(
                                  'flex h-full w-full items-center justify-center bg-[color:var(--guest-surface-2)]',
                                  tukendi && 'opacity-50 grayscale',
                                )}
                              >
                                <UtensilsCrossed
                                  className="h-6 w-6 text-[color:var(--guest-icon-muted)]"
                                  strokeWidth={1.5}
                                  aria-hidden="true"
                                />
                              </div>
                            )}
                          </div>

                          {/* Ürün bilgisi */}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold leading-snug text-[color:var(--guest-fg)]">
                              {urun.ad}
                            </p>
                            {urun.aciklama && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-[color:var(--guest-muted)]">
                                {urun.aciklama}
                              </p>
                            )}
                            <div className="mt-1 flex items-center gap-2">
                              {!tukendi ? (
                                <span
                                  className="font-mono text-sm font-semibold tabular-nums"
                                  style={{ color: 'var(--brand-primary-text-safe)' }}
                                >
                                  ₺
                                  {urun.fiyat.toLocaleString('tr-TR', {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                              ) : (
                                <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--guest-icon-muted)] line-through">
                                  ₺
                                  {urun.fiyat.toLocaleString('tr-TR', {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                              )}
                              {tukendi && (
                                <span className="rounded-full bg-[color:var(--guest-surface-2)] px-2 py-0.5 text-xs text-[color:var(--guest-muted)]">
                                  Tükendi
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          {/* ── Garson Çağır Butonu (DESIGN.md §9.4, FRONTEND.md §6.G) ── */}
          {menu.garsonCagriEntitlement && !menuBos && (
            <div className="sticky bottom-4 z-10 mt-4 mb-2">
              <button
                type="button"
                onClick={() => {
                  if (isGarsonDisabled) return;
                  garsonMutation.mutate();
                }}
                disabled={isGarsonDisabled}
                aria-live="polite"
                className={[
                  'flex w-full items-center justify-center gap-2',
                  'rounded-[var(--radius-sm,6px)] px-6 py-3.5 text-base font-medium',
                  'min-h-[44px] transition-all shadow-md',
                  'focus:outline-none focus-visible:ring-2',
                  isGarsonDisabled
                    ? 'cursor-not-allowed opacity-60'
                    : 'active:scale-[0.98]',
                ].join(' ')}
                style={{
                  background: garsonGonderildi
                    ? '#15803D'
                    : 'var(--brand-primary)',
                  color: garsonGonderildi
                    ? '#FFFFFF'
                    : 'var(--brand-on-primary)',
                }}
              >
                <Bell className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                <span>
                  {garsonGonderildi
                    ? 'Garson Çağrıldı!'
                    : cooldownSaniye > 0
                    ? `Tekrar çağır (${cooldownSaniye}s)`
                    : garsonMutation.isPending
                    ? 'Çağrılıyor…'
                    : 'Garson Çağır'}
                </span>
              </button>
            </div>
          )}
        </main>

        {/* ── Alt Funnel — Kodbox ile hazırlandı (FRONTEND.md §6.G) ── */}
        {/* flex-none: flex kolonun son öğesi; main flex-1 olduğundan bu her
            zaman sayfanın dibine oturur (az üründe boşlukta asılı kalmaz). */}
        <footer className="flex-none border-t border-[color:var(--guest-border)] bg-[color:var(--guest-surface-2)] px-4 py-5 text-center">
          <a
            href="https://kodbox.com.tr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-[color:var(--guest-muted)] transition-colors hover:text-[color:var(--guest-fg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[color:var(--guest-icon-muted)]"
          >
            <span>
              Bu menü <span className="font-semibold">Kodbox</span> ile hazırlandı
            </span>
            <span aria-hidden="true">→</span>
          </a>
        </footer>
      </div>
    </BrandThemeProvider>
  );
}
