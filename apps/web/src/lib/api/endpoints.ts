'use client';

/**
 * Tipli API sarmalayıcılar — apiFetch üstüne (FRONTEND.md §4.6, BACKEND.md §5.5).
 * Her fonksiyon birebir BACKEND.md §5.5 path'ini kullanır; zarflama apiFetch'te.
 * DTO tipleri @kodbox/shared-types'tan; eksik alan varsa modül kendi tanımlar.
 */

import { apiFetch } from './client';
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
  TwoFaRecoveryResponseDto,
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
    apiFetch<unknown>('/me/2fa/verify', { method: 'POST', body }),

  twoFaRecovery: () =>
    apiFetch<TwoFaRecoveryResponseDto>('/me/2fa/recovery', { method: 'POST' }),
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
};

// ── Modüller (platform registry) ─────────────────────────────────────────────

export const modullerApi = {
  liste: () => apiFetch<ModuleRegistryListeDto>('/moduller'),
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
  },
  ayarlar: {
    getir: () => apiFetch<unknown>('/qr/ayarlar'),
    guncelle: (body: unknown) =>
      apiFetch<unknown>('/qr/ayarlar', { method: 'PATCH', body }),
  },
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
