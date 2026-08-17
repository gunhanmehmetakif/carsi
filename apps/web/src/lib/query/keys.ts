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
  firmaModulAyar: (firmaId: string, modulId: string) =>
    ['firmalar', firmaId, 'moduller', modulId, 'ayarlar'] as const,
  firmaModulGunluk: (firmaId: string, modulId: string, params?: Record<string, unknown>) =>
    params
      ? (['firmalar', firmaId, 'moduller', modulId, 'gunluk', params] as const)
      : (['firmalar', firmaId, 'moduller', modulId, 'gunluk'] as const),
  firmaModulRapor: (firmaId: string, modulId: string, aralik: string) =>
    ['firmalar', firmaId, 'moduller', modulId, 'rapor', aralik] as const,
  firmaModulKpi: (firmaId: string, modulId: string) =>
    ['firmalar', firmaId, 'moduller', modulId, 'kpi'] as const,
  // Modül Dış API'leri (MODULE-STANDARD §1.19)
  firmaModulApi: (firmaId: string, modulId: string) =>
    ['firmalar', firmaId, 'moduller', modulId, 'api'] as const,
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

  // Tenant panel — Firma profili
  firmaProfil: () => ['firma', 'profil'] as const,

  // Tenant panel — Modül ana sayfası (hub) nabzı (MODULE-STANDARD §1.18)
  firmaModulNabiz: (modulId: string) =>
    ['firma', 'moduller', modulId, 'nabiz'] as const,

  // Platform — Modüller (registry)
  moduller: () => ['moduller'] as const,
  modulDetay: (id: string) => ['moduller', id] as const,
  modulOzet: (id: string) => ['moduller', id, 'ozet'] as const,
  modulPlatformAyar: (id: string) => ['moduller', id, 'ayarlar'] as const,
  modulKotaDurum: (id: string) => ['moduller', id, 'kota-durum'] as const,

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
    garsonSesAyarlari: () => ['qr', 'garson-cagri', 'ses-ayarlari'] as const,
    ayarlar: () => ['qr', 'ayarlar'] as const,
  },

  // Modül: Duyurular
  duyurular: (params?: Record<string, unknown>) =>
    params ? (['duyurular', params] as const) : (['duyurular'] as const),
  duyuru: (id: string) => ['duyurular', id] as const,

  // Modül: Randevu
  randevu: {
    ozet: () => ['randevu', 'ozet'] as const,
    takvim: (ay: string) => ['randevu', 'takvim', ay] as const,
    gun: (tarih: string) => ['randevu', 'gun', tarih] as const,
    ayar: () => ['randevu', 'ayar'] as const,
    calismaSaatleri: () => ['randevu', 'calisma-saatleri'] as const,
    tatiller: () => ['randevu', 'tatiller'] as const,
    sebepler: () => ['randevu', 'sebepler'] as const,
    sebepCeviriler: (sebepId: string) => ['randevu', 'sebep-ceviriler', sebepId] as const,
    calisanlar: () => ['randevu', 'calisanlar'] as const,
    yetkiliTelefonlar: () => ['randevu', 'yetkiliTelefonlar'] as const,
    etiketler: () => ['randevu', 'etiketler'] as const,
    diller: () => ['randevu', 'diller'] as const,
    kvkk: (dil?: string) => ['randevu', 'kvkk', dil ?? 'tr'] as const,
    kvkkVarsayilan: (dil?: string) => ['randevu', 'kvkk-varsayilan', dil ?? 'tr'] as const,
    detay: (id: string) => ['randevu', 'detay', id] as const,
    liste: (params: Record<string, unknown>) => ['randevu', 'liste', params] as const,
    talepler: (params: Record<string, unknown>) => ['randevu', 'talepler', params] as const,
    raporOzet: (params: Record<string, unknown>) => ['randevu', 'rapor', 'ozet', params] as const,
    raporDetay: (params: Record<string, unknown>) => ['randevu', 'rapor', 'detay', params] as const,
  },

  // Modül: Müşteri Bulma
  musteriBulmaAramalar: (params?: Record<string, unknown>) =>
    params
      ? (['musteri-bulma', 'aramalar', params] as const)
      : (['musteri-bulma', 'aramalar'] as const),
  musteriBulmaArama: (id: string) => ['musteri-bulma', 'aramalar', id] as const,
  musteriBulmaKota: () => ['musteri-bulma', 'kota'] as const,

  // Bildirim Çekirdek Servisi (core, FRONTEND.md §4.11/§6.C.7)
  bildirimler: {
    liste: (params?: Record<string, unknown>) =>
      params
        ? (['bildirimler', 'liste', params] as const)
        : (['bildirimler', 'liste'] as const),
    okunmamisSayisi: () => ['bildirimler', 'okunmamis-sayisi'] as const,
  },

  // Public (misafir)
  publicMenu: (masaKodu: string) => ['public', 'menu', masaKodu] as const,
} as const;
