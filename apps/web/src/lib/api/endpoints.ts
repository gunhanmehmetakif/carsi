'use client';

/**
 * Tipli API sarmalayıcılar — apiFetch üstüne (FRONTEND.md §4.6, BACKEND.md §5.5).
 * Her fonksiyon birebir BACKEND.md §5.5 path'ini kullanır; zarflama apiFetch'te.
 * DTO tipleri @kodbox/shared-types'tan; eksik alan varsa modül kendi tanımlar.
 */

import { apiFetch, apiFetchWithMeta, getAccessToken } from './client';
import type {
  BildirimOzetDto,
  BildirimListeMeta,
  PushAboneRequestDto,
  PushAbonelikIptalRequestDto,
} from '../notifications/types';
import type {
  // Auth
  LoginRequestDto,
  LoginResponseDto,
  // Me
  MeDto,
  AbilitiesDto,
  UpdateProfilRequestDto,
  ChangeSifreRequestDto,
  OturumDto,
  TwoFaEnrollResponseDto,
  TwoFaVerifyRequestDto,
  TwoFaVerifyResponseDto,
  TwoFaRecoveryRequestDto,
  TwoFaRecoveryResponseDto,
  TwoFaEmailCodeResponseDto,
  Disable2FaRequestDto,
  // Firmalar (platform)
  FirmaListeDto,
  FirmaDetayDto,
  CreateFirmaRequestDto,
  UpdateFirmaRequestDto,
  FirmaSilRequestDto,
  SlugKontrolDto,
  EntitlementsDto,
  UpdateEntitlementsRequestDto,
  ModulKaldirRequestDto,
  ModulAyarlariDto,
  ModulAyarGuncelleRequestDto,
  ModulAyarGuncelleResponseDto,
  ModulGunlukDto,
  ModulGunlukKaydiDto,
  ModulRaporDto,
  ModulKpiDto,
  CreateFirmaKullaniciRequestDto,
  CreateFirmaKullaniciResponseDto,
  // Kullanıcılar (tenant)
  KullaniciListeDto,
  UserOzetDto,
  CreateKullaniciRequestDto,
  CreateKullaniciResponseDto,
  KullaniciGrantsDto,
  UpdateKullaniciRequestDto,
  UpdateKullaniciGrantsRequestDto,
  // Firma profili (tenant)
  FirmaProfilDto,
  UpdateFirmaProfilRequestDto,
  // Modüller (platform registry)
  ModuleRegistryListeDto,
  ModuleDetayDto,
  ModulOzetDto,
  ModulNabizDto,
  ModulPlatformAyarlariDto,
  ModulPlatformAyarGuncelleRequestDto,
  ModulPlatformAyarGuncelleResponseDto,
  ModulKotaDurumListeDto,
  // Modül Dış API'leri (MODULE-STANDARD §1.19)
  FirmaModulApiListesiDto,
  ModulApiKeyUretResponseDto,
  ModulApiOriginlerRequestDto,
  ModulApiDurumDto,
  // Audit Log
  AuditLogListeDto,
  AuditLogQuery,
  // Çöp Kutusu
  TrashListeDto,
  GeriYukleResponseDto,
  // Ayarlar
  BaglantilarDto,
  UpdateBaglantilarRequestDto,
  EmailTemplateDto,
  EmailTemplateListeDto,
  UpdateEmailTemplateRequestDto,
} from '@kodbox/shared-types';

// ── Auth ─────────────────────────────────────────────────────────────────────

export const authApi = {
  login: (body: LoginRequestDto) =>
    apiFetch<LoginResponseDto>('/auth/login', { method: 'POST', body }),

  refresh: () =>
    apiFetch<{ accessToken: string }>('/auth/refresh', { method: 'POST' }),

  logout: () => apiFetch<unknown>('/auth/logout', { method: 'POST' }),

  forgot: (body: { eposta: string }) =>
    apiFetch<unknown>('/auth/forgot', { method: 'POST', body }),

  reset: (body: { token: string; yeniSifre: string }) =>
    apiFetch<unknown>('/auth/reset', { method: 'POST', body }),

  setup: (body: { token: string; yeniSifre: string }) =>
    apiFetch<unknown>('/auth/setup', { method: 'POST', body }),
};

// ── Me (hesap) ────────────────────────────────────────────────────────────────

export const meApi = {
  get: () => apiFetch<MeDto>('/me'),

  abilities: () => apiFetch<AbilitiesDto>('/me/abilities'),

  updateProfil: (body: UpdateProfilRequestDto) =>
    apiFetch<MeDto>('/me/profil', { method: 'PATCH', body }),

  changeSifre: (body: ChangeSifreRequestDto) =>
    apiFetch<unknown>('/me/sifre', { method: 'POST', body }),

  oturumlar: () => apiFetch<OturumDto[]>('/me/oturumlar'),

  oturumKapat: (id: string) =>
    apiFetch<unknown>(`/me/oturumlar/${id}`, { method: 'DELETE' }),

  twoFaEnroll: () =>
    apiFetch<TwoFaEnrollResponseDto>('/me/2fa/enroll', { method: 'POST' }),

  twoFaVerify: (body: TwoFaVerifyRequestDto) =>
    apiFetch<TwoFaVerifyResponseDto>('/me/2fa/verify', { method: 'POST', body }),

  twoFaRecovery: (body: TwoFaRecoveryRequestDto) =>
    apiFetch<TwoFaRecoveryResponseDto>('/me/2fa/recovery', { method: 'POST', body }),

  twoFaEmailCode: () =>
    apiFetch<TwoFaEmailCodeResponseDto>('/me/2fa/email-code', { method: 'POST' }),

  twoFaRemove: (body: Disable2FaRequestDto) =>
    apiFetch<unknown>('/me/2fa', { method: 'DELETE', body }),
};

// ── Firmalar (platform_admin) ────────────────────────────────────────────────

export const firmalarApi = {
  liste: () => apiFetch<FirmaListeDto>('/firmalar'),

  slugKontrol: (slug: string) =>
    apiFetch<SlugKontrolDto>(`/firmalar/slug-kontrol?slug=${encodeURIComponent(slug)}`),

  olustur: (body: CreateFirmaRequestDto) =>
    apiFetch<FirmaDetayDto>('/firmalar', { method: 'POST', body }),

  detay: (id: string) => apiFetch<FirmaDetayDto>(`/firmalar/${id}`),

  guncelle: (id: string, body: UpdateFirmaRequestDto) =>
    apiFetch<FirmaDetayDto>(`/firmalar/${id}`, { method: 'PATCH', body }),

  sil: (id: string, body: FirmaSilRequestDto) =>
    apiFetch<unknown>(`/firmalar/${id}`, { method: 'DELETE', body }),

  getEntitlements: (id: string) =>
    apiFetch<EntitlementsDto>(`/firmalar/${id}/entitlements`),

  updateEntitlements: (id: string, body: UpdateEntitlementsRequestDto) =>
    apiFetch<EntitlementsDto>(`/firmalar/${id}/entitlements`, {
      method: 'PUT',
      body,
    }),

  modulKaldir: (firmaId: string, moduleId: string, body: ModulKaldirRequestDto) =>
    apiFetch<unknown>(`/firmalar/${firmaId}/moduller/${moduleId}/kaldir`, {
      method: 'POST',
      body,
    }),

  getModulAyarlari: (firmaId: string, moduleId: string) =>
    apiFetch<ModulAyarlariDto>(`/firmalar/${firmaId}/moduller/${moduleId}/ayarlar`),

  updateModulAyarlari: (
    firmaId: string,
    moduleId: string,
    body: ModulAyarGuncelleRequestDto,
  ) =>
    apiFetch<ModulAyarGuncelleResponseDto>(
      `/firmalar/${firmaId}/moduller/${moduleId}/ayarlar`,
      { method: 'PUT', body },
    ),

  modulGunluk: (
    firmaId: string,
    moduleId: string,
    params?: { page?: number; limit?: number },
  ) => {
    const qs = params
      ? '?' +
        Object.entries(params)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    return apiFetchWithMeta<ModulGunlukKaydiDto[]>(
      `/firmalar/${firmaId}/moduller/${moduleId}/gunluk${qs}`,
    ).then(
      ({ data, meta }) =>
        ({ data, meta } as ModulGunlukDto),
    );
  },

  modulRapor: (firmaId: string, moduleId: string, aralik: 'gunluk' | 'aylik' | 'yillik') =>
    apiFetch<ModulRaporDto>(
      `/firmalar/${firmaId}/moduller/${moduleId}/rapor?aralik=${aralik}`,
    ),

  modulKpi: (firmaId: string, moduleId: string) =>
    apiFetch<ModulKpiDto>(`/firmalar/${firmaId}/moduller/${moduleId}/kpi`),

  // Modül Dış API'leri (MODULE-STANDARD §1.19) — modülün ilan ettiği API yoksa
  // `apiler: []` döner (sekme gösterilmez); ham anahtar yalnız uret/yenile'de.
  modulApi: {
    liste: (firmaId: string, moduleId: string) =>
      apiFetch<FirmaModulApiListesiDto>(`/firmalar/${firmaId}/moduller/${moduleId}/api`),

    uret: (firmaId: string, moduleId: string, apiId: string) =>
      apiFetch<ModulApiKeyUretResponseDto>(
        `/firmalar/${firmaId}/moduller/${moduleId}/api/${apiId}/uret`,
        { method: 'POST' },
      ),

    yenile: (firmaId: string, moduleId: string, apiId: string) =>
      apiFetch<ModulApiKeyUretResponseDto>(
        `/firmalar/${firmaId}/moduller/${moduleId}/api/${apiId}/yenile`,
        { method: 'POST' },
      ),

    iptal: (firmaId: string, moduleId: string, apiId: string) =>
      apiFetch<{ iptal: true }>(
        `/firmalar/${firmaId}/moduller/${moduleId}/api/${apiId}`,
        { method: 'DELETE' },
      ),

    originlerGuncelle: (
      firmaId: string,
      moduleId: string,
      apiId: string,
      body: ModulApiOriginlerRequestDto,
    ) =>
      apiFetch<ModulApiDurumDto>(
        `/firmalar/${firmaId}/moduller/${moduleId}/api/${apiId}/originler`,
        { method: 'PUT', body },
      ),
  },

  firmaKullanicilar: (firmaId: string) =>
    apiFetch<KullaniciListeDto>(`/firmalar/${firmaId}/kullanicilar`),

  firmaKullaniciOlustur: (
    firmaId: string,
    body: CreateFirmaKullaniciRequestDto,
  ) =>
    apiFetch<CreateFirmaKullaniciResponseDto>(
      `/firmalar/${firmaId}/kullanicilar`,
      { method: 'POST', body },
    ),

  firmaKullaniciSil: (firmaId: string, userId: string) =>
    apiFetch<unknown>(`/firmalar/${firmaId}/kullanicilar/${userId}`, {
      method: 'DELETE',
    }),

  firmaKullaniciDavetYenile: (firmaId: string, userId: string) =>
    apiFetch<{ kurulumLinki: string; expiresAt: string }>(
      `/firmalar/${firmaId}/kullanicilar/${userId}/davet-yenile`,
      { method: 'POST' },
    ),
};

// ── Kullanıcılar (tenant_admin) ───────────────────────────────────────────────

export const kullanicilarApi = {
  liste: () => apiFetch<KullaniciListeDto>('/kullanicilar'),

  olustur: (body: CreateKullaniciRequestDto) =>
    apiFetch<CreateKullaniciResponseDto>('/kullanicilar', {
      method: 'POST',
      body,
    }),

  detay: (id: string) => apiFetch<UserOzetDto>(`/kullanicilar/${id}`),

  guncelle: (id: string, body: UpdateKullaniciRequestDto) =>
    apiFetch<UserOzetDto>(`/kullanicilar/${id}`, { method: 'PATCH', body }),

  sil: (id: string) =>
    apiFetch<unknown>(`/kullanicilar/${id}`, { method: 'DELETE' }),

  getGrants: (id: string) =>
    apiFetch<KullaniciGrantsDto>(`/kullanicilar/${id}/grants`),

  updateGrants: (id: string, body: UpdateKullaniciGrantsRequestDto) =>
    apiFetch<KullaniciGrantsDto>(`/kullanicilar/${id}/grants`, {
      method: 'PUT',
      body,
    }),
};

// ── Firma Profili (tenant) ────────────────────────────────────────────────────

export const firmaApi = {
  getProfil: () => apiFetch<FirmaProfilDto>('/firma/profil'),
  updateProfil: (body: UpdateFirmaProfilRequestDto) =>
    apiFetch<FirmaProfilDto>('/firma/profil', { method: 'PATCH', body }),

  /**
   * Modül ana sayfasının (hub) nabzı — MODULE-STANDARD §1.18.
   * Platform tarafındaki `modullerApi.ozet` ile karıştırma: bu, firmanın KENDİ
   * verisidir (RLS'li) ve tenant_user da çağırabilir.
   */
  modulNabiz: (modulId: string) =>
    apiFetch<ModulNabizDto>(`/firma/moduller/${modulId}/nabiz`),
};

// ── Modüller (platform registry) ─────────────────────────────────────────────

export const modullerApi = {
  liste: () => apiFetch<ModuleRegistryListeDto>('/moduller'),
  detay: (id: string) => apiFetch<ModuleDetayDto>(`/moduller/${id}`),
  ozet: (id: string) => apiFetch<ModulOzetDto>(`/moduller/${id}/ozet`),

  // Platform (ana) ayar + kota — MODULE-STANDARD §1.17
  getAyarlar: (id: string) =>
    apiFetch<ModulPlatformAyarlariDto>(`/moduller/${id}/ayarlar`),

  updateAyarlar: (id: string, body: ModulPlatformAyarGuncelleRequestDto) =>
    apiFetch<ModulPlatformAyarGuncelleResponseDto>(`/moduller/${id}/ayarlar`, {
      method: 'PUT',
      body,
    }),

  kotaDurum: (id: string) =>
    apiFetch<ModulKotaDurumListeDto>(`/moduller/${id}/kota-durum`),
};

// ── Audit Log ─────────────────────────────────────────────────────────────────

export const auditLogApi = {
  liste: (params?: AuditLogQuery) => {
    const qs = params
      ? '?' +
        Object.entries(params)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    return apiFetch<AuditLogListeDto>(`/audit-log${qs}`);
  },
};

// ── Çöp Kutusu ────────────────────────────────────────────────────────────────

export const copKutusuApi = {
  liste: () => apiFetch<TrashListeDto>('/cop-kutusu'),
  geriYukle: (id: string) =>
    apiFetch<GeriYukleResponseDto>(`/cop-kutusu/${id}/geri-yukle`, {
      method: 'POST',
    }),
};

// ── Ayarlar ───────────────────────────────────────────────────────────────────

export const ayarlarApi = {
  getBaglantilar: () => apiFetch<BaglantilarDto>('/ayarlar/baglantilar'),
  updateBaglantilar: (body: UpdateBaglantilarRequestDto) =>
    apiFetch<BaglantilarDto>('/ayarlar/baglantilar', { method: 'PUT', body }),

  getEpostaSablonlari: () =>
    apiFetch<EmailTemplateListeDto>('/ayarlar/e-posta-sablonlari'),
  getEpostaSablonu: (id: string) =>
    apiFetch<EmailTemplateDto>(`/ayarlar/e-posta-sablonlari/${id}`),
  updateEpostaSablonu: (id: string, body: UpdateEmailTemplateRequestDto) =>
    apiFetch<EmailTemplateDto>(`/ayarlar/e-posta-sablonlari/${id}`, {
      method: 'PUT',
      body,
    }),
};

// ── QR Menü ───────────────────────────────────────────────────────────────────

// DTO'lar modül kendi tanımlar (packages/shared-types'ta yoktur)
export const qrApi = {
  kategoriler: {
    liste: () => apiFetch<unknown[]>('/qr/kategoriler'),
    detay: (id: string) => apiFetch<unknown>(`/qr/kategoriler/${id}`),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/qr/kategoriler', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/qr/kategoriler/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/qr/kategoriler/${id}`, { method: 'DELETE' }),
  },
  urunler: {
    liste: (params?: Record<string, unknown>) => {
      const qs = params
        ? '?' +
          Object.entries(params)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
            .join('&')
        : '';
      return apiFetch<unknown[]>(`/qr/urunler${qs}`);
    },
    detay: (id: string) => apiFetch<unknown>(`/qr/urunler/${id}`),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/qr/urunler', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/qr/urunler/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/qr/urunler/${id}`, { method: 'DELETE' }),
  },
  masalar: {
    liste: () => apiFetch<unknown[]>('/qr/masalar'),
    detay: (id: string) => apiFetch<unknown>(`/qr/masalar/${id}`),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/qr/masalar', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/qr/masalar/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/qr/masalar/${id}`, { method: 'DELETE' }),
  },
  garsonCagri: {
    liste: () => apiFetch<unknown[]>('/qr/garson-cagri'),
    ilgilenildi: (id: string) =>
      apiFetch<unknown>(`/qr/garson-cagri/${id}/ilgilenildi`, {
        method: 'PATCH',
      }),
    sesAyarlari: () => apiFetch<unknown>('/qr/garson-cagri/ses-ayarlari'),
    sesTercihiGuncelle: (body: unknown) =>
      apiFetch<unknown>('/qr/garson-cagri/ses-ayarlari', {
        method: 'PATCH',
        body,
      }),
  },
  ayarlar: {
    getir: () => apiFetch<unknown>('/qr/ayarlar'),
    guncelle: (body: unknown) =>
      apiFetch<unknown>('/qr/ayarlar', { method: 'PATCH', body }),
  },
};

// ── Bildirimler (core, girişli — ek capability gerekmez, BACKEND.md §5.5) ────

// DTO'lar @kodbox/shared-types'ta yoktur (yalnız apps/api içinde tanımlı) —
// qrApi deseninde olduğu gibi modül kendi tipini lib/notifications/types.ts'te tanımlar.
export const bildirimlerApi = {
  /** GET /bildirimler — sayfalama (BACKEND.md §5.3: page/limit); meta da döner. */
  liste: (params?: { page?: number; limit?: number }) => {
    const qs = params
      ? '?' +
        Object.entries(params)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    return apiFetchWithMeta<BildirimOzetDto[]>(`/bildirimler${qs}`).then(
      (r) => ({ data: r.data, meta: r.meta as unknown as BildirimListeMeta | undefined }),
    );
  },

  /** GET /bildirimler/okunmamis-sayisi — Bell rozeti için okunmamış sayaç. */
  okunmamisSayisi: () =>
    apiFetch<{ sayi: number }>('/bildirimler/okunmamis-sayisi').then(
      (r) => r.sayi,
    ),

  /** PATCH /bildirimler/:id/okundu — tek bildirimi okundu işaretle. */
  okundu: (id: string) =>
    apiFetch<{ basarili: boolean }>(`/bildirimler/${id}/okundu`, {
      method: 'PATCH',
    }),

  /** POST /bildirimler/tumunu-okundu — tüm bildirimlerini okundu işaretle. */
  tumunuOkundu: () =>
    apiFetch<{ basarili: boolean }>('/bildirimler/tumunu-okundu', {
      method: 'POST',
    }),
};

// ── Push abonelik (core, girişli — BACKEND.md §5.5, SECURITY.md §10.1) ───────

export const pushApi = {
  /** POST /push/abone — body: { endpoint, keys: { p256dh, auth } } */
  abone: (body: PushAboneRequestDto) =>
    apiFetch<{ basarili: boolean }>('/push/abone', { method: 'POST', body }),

  /** POST /push/abonelik-iptal — body: { endpoint } */
  abonelikIptal: (body: PushAbonelikIptalRequestDto) =>
    apiFetch<{ basarili: boolean }>('/push/abonelik-iptal', { method: 'POST', body }),
};

// ── Duyurular ─────────────────────────────────────────────────────────────────

export const duyurularApi = {
  liste: () => apiFetch<unknown[]>('/duyurular'),
  detay: (id: string) => apiFetch<unknown>(`/duyurular/${id}`),
  olustur: (body: unknown) =>
    apiFetch<unknown>('/duyurular', { method: 'POST', body }),
  guncelle: (id: string, body: unknown) =>
    apiFetch<unknown>(`/duyurular/${id}`, { method: 'PATCH', body }),
  sil: (id: string) =>
    apiFetch<unknown>(`/duyurular/${id}`, { method: 'DELETE' }),
};

// ── Randevu ───────────────────────────────────────────────────────────────────

// DTO'lar modül kendi tanımlar (packages/shared-types'ta yoktur; qrApi deseni).
export const randevuApi = {
  ozet: () => apiFetch<unknown>('/randevu/ozet'),
  takvim: (ay: string) => apiFetch<unknown>(`/randevu/takvim?ay=${encodeURIComponent(ay)}`),
  gun: (tarih: string) => apiFetch<unknown>(`/randevu/gun?tarih=${encodeURIComponent(tarih)}`),

  ayarlar: {
    getir: () => apiFetch<unknown>('/randevu/ayarlar'),
    guncelle: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar', { method: 'PATCH', body }),
  },

  calismaSaatleri: {
    getir: () => apiFetch<unknown[]>('/randevu/ayarlar/calisma-saatleri'),
    guncelle: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/calisma-saatleri', { method: 'PUT', body }),
  },

  tatiller: {
    liste: () => apiFetch<unknown[]>('/randevu/ayarlar/tatiller'),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/tatiller', { method: 'POST', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/randevu/ayarlar/tatiller/${id}`, { method: 'DELETE' }),
  },

  sebepler: {
    liste: () => apiFetch<unknown[]>('/randevu/sebepler'),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/randevu/sebepler', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/randevu/sebepler/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/randevu/sebepler/${id}`, { method: 'DELETE' }),
  },

  sebepCeviriler: {
    liste: (sebepId: string) =>
      apiFetch<unknown[]>(`/randevu/ayarlar/sebep-ceviriler?sebepId=${encodeURIComponent(sebepId)}`),
    upsert: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/sebep-ceviriler', { method: 'POST', body }),
  },

  calisanlar: {
    liste: () => apiFetch<unknown[]>('/randevu/ayarlar/calisanlar'),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/calisanlar', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/randevu/ayarlar/calisanlar/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/randevu/ayarlar/calisanlar/${id}`, { method: 'DELETE' }),
  },

  // n8n yetkili personel numaraları (prd-randevu-n8n.md §4.3) — firma yönetir.
  yetkiliTelefonlar: {
    liste: () => apiFetch<unknown[]>('/randevu/ayarlar/yetkili-telefonlar'),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/yetkili-telefonlar', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/randevu/ayarlar/yetkili-telefonlar/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/randevu/ayarlar/yetkili-telefonlar/${id}`, { method: 'DELETE' }),
  },

  etiketler: {
    liste: () => apiFetch<unknown[]>('/randevu/ayarlar/etiketler'),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/etiketler', { method: 'POST', body }),
    guncelle: (id: string, body: unknown) =>
      apiFetch<unknown>(`/randevu/ayarlar/etiketler/${id}`, { method: 'PATCH', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/randevu/ayarlar/etiketler/${id}`, { method: 'DELETE' }),
  },

  diller: {
    liste: () => apiFetch<unknown[]>('/randevu/ayarlar/diller'),
    olustur: (body: unknown) =>
      apiFetch<unknown>('/randevu/ayarlar/diller', { method: 'POST', body }),
    sil: (id: string) =>
      apiFetch<unknown>(`/randevu/ayarlar/diller/${id}`, { method: 'DELETE' }),
  },

  kvkk: {
    getir: (dil?: string) => apiFetch<unknown>(`/randevu/ayarlar/kvkk${dil ? `?dil=${encodeURIComponent(dil)}` : ''}`),
    yayinla: (body: unknown) => apiFetch<unknown>('/randevu/ayarlar/kvkk', { method: 'POST', body }),
  },

  kvkkVarsayilan: {
    getir: (dil?: string) => apiFetch<unknown>(`/admin/randevu/kvkk-varsayilan${dil ? `?dil=${encodeURIComponent(dil)}` : ''}`),
    yayinla: (body: unknown) => apiFetch<unknown>('/admin/randevu/kvkk-varsayilan', { method: 'POST', body }),
  },

  // R2 — randevu CRUD + yaşam döngüsü
  olustur: (body: unknown) => apiFetch<unknown>('/randevu', { method: 'POST', body }),
  guncelle: (id: string, body: unknown) => apiFetch<unknown>(`/randevu/${id}`, { method: 'PATCH', body }),
  detay: (id: string) => apiFetch<unknown>(`/randevu/${id}`),
  iptal: (id: string) => apiFetch<unknown>(`/randevu/${id}/iptal`, { method: 'POST' }),
  onayla: (id: string) => apiFetch<unknown>(`/randevu/${id}/onayla`, { method: 'POST' }),
  reddet: (id: string, body?: unknown) => apiFetch<unknown>(`/randevu/${id}/reddet`, { method: 'POST', body: body ?? {} }),
  tamamla: (id: string, body: unknown) => apiFetch<unknown>(`/randevu/${id}/tamamla`, { method: 'POST', body }),
  gelmedi: (id: string, body?: unknown) => apiFetch<unknown>(`/randevu/${id}/gelmedi`, { method: 'POST', body: body ?? {} }),
  liste: (params: Record<string, unknown>) => {
    const temiz = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
    const qs = new URLSearchParams(temiz as Record<string, string>).toString();
    return apiFetchWithMeta<unknown[]>(`/randevu/liste${qs ? `?${qs}` : ''}`);
  },
  talepler: (params: Record<string, unknown>) => {
    const temiz = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
    const qs = new URLSearchParams(temiz as Record<string, string>).toString();
    return apiFetchWithMeta<unknown[]>(`/randevu/talepler${qs ? `?${qs}` : ''}`);
  },

  // R5 — rapor (randevu.rapor.goruntule)
  rapor: {
    ozet: (params: Record<string, unknown>) => {
      const temiz = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
      const qs = new URLSearchParams(temiz as Record<string, string>).toString();
      return apiFetch<unknown>(`/randevu/rapor/ozet${qs ? `?${qs}` : ''}`);
    },
    detay: (params: Record<string, unknown>) => {
      const temiz = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
      const qs = new URLSearchParams(temiz as Record<string, string>).toString();
      return apiFetch<unknown>(`/randevu/rapor/detay${qs ? `?${qs}` : ''}`);
    },
  },
};

// ── Müşteri Bulma ────────────────────────────────────────────────────────────

export const musteriBulmaApi = {
  kota: () => apiFetch<unknown>('/musteri-bulma/kota'),
  liste: (params?: Record<string, unknown>) => {
    const qs = params
      ? `?${new URLSearchParams(params as Record<string, string>).toString()}`
      : '';
    return apiFetchWithMeta<unknown[]>(`/musteri-bulma/aramalar${qs}`);
  },
  detay: (id: string) => apiFetch<unknown>(`/musteri-bulma/aramalar/${id}`),
  olustur: (body: unknown) =>
    apiFetch<unknown>('/musteri-bulma/aramalar', { method: 'POST', body }),
  sil: (id: string) =>
    apiFetch<unknown>(`/musteri-bulma/aramalar/${id}`, { method: 'DELETE' }),
  /**
   * Dışa aktarım — binary indirme; apiFetch'in JSON zarfı burada uygulanmaz.
   * 401/refresh-retry burada YAPILMAZ (manuel indirme butonu — token süresi
   * dolmuşsa kullanıcı hata görür, tekrar dener; edge case, kabul edilebilir).
   */
  disariAktar: async (
    id: string,
    format: 'excel' | 'csv',
  ): Promise<{ blob: Blob; filename: string }> => {
    const base =
      process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3001/api/v1';
    const token = getAccessToken();
    const res = await fetch(
      `${base}/musteri-bulma/aramalar/${id}/disari-aktar?format=${format}`,
      {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: 'include',
      },
    );
    if (!res.ok) throw new Error('Dışa aktarım başarısız');
    const blob = await res.blob();
    const cd = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(cd);
    const uzanti = format === 'excel' ? 'xlsx' : 'csv';
    return { blob, filename: match?.[1] ?? `arama.${uzanti}` };
  },
};

// ── Public (misafir, auth yok) ────────────────────────────────────────────────
// `tenantSlug` verilirse `x-kodbox-tenant-slug` header'ı olarak iletilir —
// backend bunu Host header'a ÖNCELİKLİ kabul eder (web sabit bir API domain'ine
// fetch yaptığından Host her zaman gerçek tenant subdomain'ini yansıtmaz).

function tenantSlugHeaders(tenantSlug?: string): HeadersInit | undefined {
  return tenantSlug ? { 'x-kodbox-tenant-slug': tenantSlug } : undefined;
}

export const publicApi = {
  menu: (masaKodu: string, tenantSlug?: string) =>
    apiFetch<unknown>(`/public/menu/${masaKodu}`, {
      headers: tenantSlugHeaders(tenantSlug),
    }),
  garsonCagri: (masaKodu: string, tenantSlug?: string) =>
    apiFetch<unknown>(`/public/garson-cagri/${masaKodu}`, {
      method: 'POST',
      headers: tenantSlugHeaders(tenantSlug),
    }),
};
