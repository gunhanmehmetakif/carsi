/**
 * Merkezi query key fabrikası — FRONTEND.md §4.6.
 * Tüm TanStack Query sorgularının key'leri bu dosyadan gelir (drift yok).
 * Invalidation ve refetch işlemleri bu key'leri referans alır.
 */

export const queryKeys = {
  // Hesap
  me: () => ['me'] as const,
  abilities: () => ['abilities'] as const,
  oturumlar: () => ['oturumlar'] as const,

  // Platform — Firmalar
  firmalar: (params?: Record<string, unknown>) =>
    params ? (['firmalar', params] as const) : (['firmalar'] as const),
  firma: (id: string) => ['firmalar', id] as const,
  firmaKullanicilar: (firmaId: string) =>
    ['firmalar', firmaId, 'kullanicilar'] as const,
  firmaModuller: (firmaId: string) =>
    ['firmalar', firmaId, 'moduller'] as const,
  firmaEntitlements: (firmaId: string) =>
    ['firmalar', firmaId, 'entitlements'] as const,
  slugKontrol: (slug: string) => ['firmalar', 'slug-kontrol', slug] as const,

  // Platform — Kullanıcılar (tenant)
  kullanicilar: (params?: Record<string, unknown>) =>
    params
      ? (['kullanicilar', params] as const)
      : (['kullanicilar'] as const),
  kullanici: (id: string) => ['kullanicilar', id] as const,
  kullaniciGrants: (id: string) => ['kullanicilar', id, 'grants'] as const,

  // Platform — Firma profili (tenant panel)
  firmaProfil: () => ['firma', 'profil'] as const,

  // Platform — Modüller (registry)
  moduller: () => ['moduller'] as const,

  // Platform — Audit Log
  auditLog: (params?: Record<string, unknown>) =>
    params ? (['audit-log', params] as const) : (['audit-log'] as const),

  // Platform — Çöp Kutusu
  copKutusu: () => ['cop-kutusu'] as const,

  // Platform — Ayarlar
  ayarlar: {
    baglantilar: () => ['ayarlar', 'baglantilar'] as const,
    epostaSablonlari: () => ['ayarlar', 'eposta-sablonlari'] as const,
    epostaSablonu: (id: string) =>
      ['ayarlar', 'eposta-sablonlari', id] as const,
  },

  // Modül: QR Menü
  qr: {
    kategoriler: () => ['qr', 'kategoriler'] as const,
    kategori: (id: string) => ['qr', 'kategoriler', id] as const,
    urunler: (params?: Record<string, unknown>) =>
      params
        ? (['qr', 'urunler', params] as const)
        : (['qr', 'urunler'] as const),
    urun: (id: string) => ['qr', 'urunler', id] as const,
    masalar: () => ['qr', 'masalar'] as const,
    masa: (id: string) => ['qr', 'masalar', id] as const,
    garsonCagri: (params?: Record<string, unknown>) =>
      params
        ? (['qr', 'garson-cagri', params] as const)
        : (['qr', 'garson-cagri'] as const),
    ayarlar: () => ['qr', 'ayarlar'] as const,
  },

  // Modül: Duyurular
  duyurular: (params?: Record<string, unknown>) =>
    params ? (['duyurular', params] as const) : (['duyurular'] as const),
  duyuru: (id: string) => ['duyurular', id] as const,

  // Public (misafir)
  publicMenu: (masaKodu: string) => ['public', 'menu', masaKodu] as const,
} as const;
