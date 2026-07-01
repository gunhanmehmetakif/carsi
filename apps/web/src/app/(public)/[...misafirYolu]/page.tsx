'use client';

/**
 * Misafir QR Dijital Menü — {firmaSlug}.kodbox.com.tr/menu/[masaKodu]
 * (FRONTEND.md §6.G, §5.5; DESIGN.md §9-10; prd.md "Anonim/public erişim").
 *
 * Katman 2 — Tenant-Branded Surface:
 *   firma --brand-* token'larını override eder; yapı ve erişilebilirlik sabittir.
 *
 * Yol şeması: misafirYolu[0] = 'menu', misafirYolu[1] = masaKodu.
 * Diğer yollar → nazik 404.
 *
 * Auth yok; publicApi kullanılır; garson çağır = cooldown + localStorage.
 * Cross-module: menü yanıtındaki aktifDuyurular → duyuru şeridi.
 */

import * as React from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Bell, Megaphone, UtensilsCrossed } from 'lucide-react';
import { toast } from 'sonner';
import { BrandThemeProvider } from '@/components/core/BrandThemeProvider';
import { Skeleton } from '@/components/ui/skeleton';
import { publicApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { resolveHost } from '@/lib/host/resolve';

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
}

// ─── Sabitler ─────────────────────────────────────────────────────────────────

const GARSON_COOLDOWN_MS = 60_000; // 60 saniye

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

/** Yükleme sırasında gösterilen iskelet (marka rengi olmadan). */
function MenuSkeleton() {
  return (
    <div className="min-h-screen bg-white" style={GUEST_PALETTE_VARS}>
      {/* Başlık iskeleti */}
      <div className="sticky top-0 z-30 border-b border-[color:var(--guest-border)] bg-white px-4 py-3 shadow-sm">
        <div className="mx-auto flex max-w-lg items-center justify-between">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <Skeleton className="h-5 w-32" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
      </div>
      {/* Sekme iskeleti */}
      <div className="sticky top-[57px] z-20 border-b border-[color:var(--guest-border)] bg-white px-4 py-2">
        <div className="mx-auto flex max-w-lg gap-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-20 rounded-full" />
          ))}
        </div>
      </div>
      {/* Ürün iskeletleri */}
      <div className="mx-auto max-w-lg space-y-8 px-4 py-6">
        {[1, 2].map((cat) => (
          <div key={cat}>
            <Skeleton className="mb-4 h-6 w-28" />
            <div className="grid grid-cols-2 gap-3">
              {[1, 2, 3, 4].map((p) => (
                <div
                  key={p}
                  className="overflow-hidden rounded-[10px] border border-[color:var(--guest-border)]"
                >
                  <Skeleton className="aspect-video w-full" />
                  <div className="space-y-2 p-3">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-5 w-14" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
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

  // Yol ayrıştırma: yalnız 'menu/[masaKodu]' desteklenir
  const isMenuRoute =
    misafirYolu[0] === 'menu' && misafirYolu.length === 2;
  const masaKodu: string | null = isMenuRoute ? (misafirYolu[1] ?? null) : null;

  // Tenant slug — window.location.host'un subdomain'inden çözülür (C5). Web
  // sabit bir API domain'ine fetch yaptığından Host header'ı backend'de
  // gerçek tenant'ı yansıtmayabilir; bu yüzden açık `x-kodbox-tenant-slug`
  // header'ı gönderilir (bkz. lib/api/endpoints.ts publicApi).
  const tenantSlug = React.useMemo<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    return resolveHost(window.location.host).slug;
  }, []);

  // ── Aktif kategori + garson çağır durumu ──────────────────────────────────────
  const [aktifKategoriId, setAktifKategoriId] = React.useState<string | null>(null);
  const [garsonGonderildi, setGarsonGonderildi] = React.useState(false);
  const [cooldownSaniye, setCooldownSaniye] = React.useState(0);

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

  // ── Erken dönüşler (hooks tamamlandıktan sonra) ───────────────────────────────

  // Geçersiz yol
  if (!isMenuRoute) return <NazikNotFound />;

  // Yükleniyor
  if (isLoading) return <MenuSkeleton />;

  // API hatası veya bilinmeyen masa/firma
  if (isError || !menu) return <NazikNotFound />;

  // ── Yardımcılar ───────────────────────────────────────────────────────────────

  const brandPrimary = menu.brandPrimary ?? '#532468';

  /** Gizli olmayan ürünleri olan kategoriler. */
  const gorunurKategoriler = menu.kategoriler.filter((k) =>
    k.urunler.some((u) => u.durum !== 'gizli'),
  );

  const menuBos = gorunurKategoriler.length === 0;

  /** Bir kategoriye kaydır ve sekmeyi etkinleştir. */
  function scrollToKategori(katId: string) {
    setAktifKategoriId(katId);
    const el = document.getElementById(`kat-${katId}`);
    if (el) {
      // sticky header (~57px) + sekme çubuğu (~49px) = ~106px
      const offset = 116;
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
        className="min-h-screen bg-white"
        style={{ fontFamily: 'Inter, system-ui, sans-serif', ...GUEST_PALETTE_VARS }}
      >

        {/* ── Sticky Firma Başlığı (FRONTEND.md §5.5 ASCII wireframe) ── */}
        <header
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

        {/* ── Sticky Kategori Sekmeleri ── */}
        {gorunurKategoriler.length > 0 && (
          <nav
            className="sticky top-[57px] z-20 overflow-x-auto border-b bg-white"
            style={{ borderBottomColor: 'var(--guest-border)' }}
            aria-label="Menü kategorileri"
          >
            <div className="mx-auto flex max-w-lg gap-1 px-4 py-2">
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
          </nav>
        )}

        {/* ── Ana İçerik ── */}
        <main className="mx-auto max-w-lg px-4 py-6">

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

          {/* Kategori + Ürün Kartları */}
          {gorunurKategoriler.map((kat) => {
            const gorunurUrunler = kat.urunler.filter(
              (u) => u.durum !== 'gizli',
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

                {/* 2 sütun ürün grid */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {gorunurUrunler.map((urun) => (
                    <div
                      key={urun.id}
                      className="overflow-hidden rounded-[10px] border border-[color:var(--guest-border)] bg-white"
                      aria-label={`${urun.ad}, ${urun.durum === 'tukendi' ? 'tükendi' : `₺${urun.fiyat}`}`}
                    >
                      {/* Ürün görseli (DESIGN.md §9.1) */}
                      {urun.gorselUrl ? (
                        <img
                          src={urun.gorselUrl}
                          alt={urun.ad}
                          className="aspect-video w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex aspect-video w-full items-center justify-center bg-[color:var(--guest-surface-2)]">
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
                          {urun.durum !== 'tukendi' ? (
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
                          {urun.durum === 'tukendi' && (
                            <span className="rounded-full bg-[color:var(--guest-surface-2)] px-2 py-0.5 text-xs text-[color:var(--guest-muted)]">
                              Tükendi
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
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
        <footer className="border-t border-[color:var(--guest-border)] bg-[color:var(--guest-surface-2)] px-4 py-5 text-center">
          <a
            href="https://kodbox.com.tr"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-[color:var(--guest-muted)] transition-colors hover:text-[color:var(--guest-fg)]"
          >
            Bu menü <span className="font-semibold">Kodbox</span> ile
            hazırlandı →
          </a>
        </footer>
      </div>
    </BrandThemeProvider>
  );
}
