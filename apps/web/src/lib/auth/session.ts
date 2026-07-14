'use client';

/**
 * Oturum yardımcıları — FRONTEND.md §4.1, BUILD-CONTRACT §6.
 *
 * fetchMe / fetchAbilities : apiFetch sarmalayıcıları.
 * tryRefreshAndBoot         : sayfa yükleme / AuthBootstrap için sessiz bootstrap.
 *   Raw fetch kullanır → apiFetch'in /giris yönlendirme yan etkisi YOK.
 * login / logout            : form'dan çağrılır; store + cookie senkronlar.
 */

import { apiFetch, tryRefresh } from '../api/client';
import { setAccessToken } from '../api/token';
import { useAuthStore } from '../store';
import type {
  MeDto,
  AbilitiesDto,
  LoginResponseDto,
} from '@kodbox/shared-types';

// ── Bootstrap ────────────────────────────────────────────────────────────────

/**
 * Sayfa yüklendiğinde çağrılır. httpOnly refresh cookie ile access token alır,
 * sonra /me + /me/abilities çeker. Giriş yoksa null döner (redirect YOK).
 */
export async function tryRefreshAndBoot(): Promise<{
  me: MeDto;
  abilities: string[];
  dondurulmusModuller: string[];
} | null> {
  try {
    // KRİTİK: client.ts'in dedup'lı tryRefresh'ini kullan (ayrı ham fetch DEĞİL).
    // Rotating refresh token'da, bootstrap ve bileşenlerin paralel 401'leri iki ayrı
    // /auth/refresh atarsa biri token'ı döndürür, diğeri "Oturum bulunamadı" 401'i alıp
    // sonsuz reload döngüsünü tetikler. Tek refreshPromise ile bu yarış tümden biter.
    const ok = await tryRefresh();
    if (!ok) return null;

    const [me, abilitiesDto] = await Promise.all([
      apiFetch<MeDto>('/me'),
      apiFetch<AbilitiesDto>('/me/abilities'),
    ]);

    return {
      me,
      abilities: abilitiesDto.capabilities,
      dondurulmusModuller: abilitiesDto.dondurulmusModuller,
    };
  } catch {
    return null;
  }
}

// ── Tek-çağrı sarmalayıcılar ─────────────────────────────────────────────────

export async function fetchMe(): Promise<MeDto> {
  return apiFetch<MeDto>('/me');
}

export async function fetchAbilities(): Promise<string[]> {
  const dto = await apiFetch<AbilitiesDto>('/me/abilities');
  return dto.capabilities;
}

// ── Login / Logout ───────────────────────────────────────────────────────────

/**
 * Giriş — e-posta + şifre. Başarıda store + kb_role cookie set edilir.
 * Yetenekler (abilities) hemen çekilir (store'a yazılır); redirect çağıran yapar.
 */
export async function login(
  eposta: string,
  sifre: string,
): Promise<LoginResponseDto> {
  const data = await apiFetch<LoginResponseDto>('/auth/login', {
    method: 'POST',
    body: { eposta, sifre },
  });

  // Access token bellekte
  setAccessToken(data.accessToken);

  // Yetenekleri hemen çek
  const abilitiesDto = await apiFetch<AbilitiesDto>('/me/abilities');

  useAuthStore.getState().setAuth({
    currentUser: {
      userId: data.kullanici.id,
      tenantId: data.kullanici.tenantId,
      role: data.kullanici.rol,
      ad: data.kullanici.ad,
      eposta: data.kullanici.eposta,
    },
    abilities: abilitiesDto.capabilities,
    dondurulmusModuller: abilitiesDto.dondurulmusModuller,
    accessToken: data.accessToken,
  });

  // Middleware'in giriş kontrolü ve rol yönlendirmesi için non-httpOnly cookie (7 gün)
  if (typeof document !== 'undefined') {
    document.cookie = `kb_refresh=1; path=/; max-age=604800; SameSite=Lax`;
    document.cookie = `kb_role=${data.kullanici.rol}; path=/; max-age=604800; SameSite=Lax`;
  }

  return data;
}

/**
 * Çıkış — POST /auth/logout (httpOnly refresh cookie temizlenir sunucuda),
 * ardından store + cookie temizlenir ve /giris'e yönlendirilir.
 */
export async function logout(): Promise<void> {
  try {
    await apiFetch<unknown>('/auth/logout', { method: 'POST' });
  } finally {
    setAccessToken(null);
    useAuthStore.getState().clear();
    if (typeof document !== 'undefined') {
      document.cookie = 'kb_refresh=; path=/; max-age=0';
      document.cookie = 'kb_role=; path=/; max-age=0';
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/giris');
    }
  }
}
