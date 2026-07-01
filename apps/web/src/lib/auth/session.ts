'use client';

/**
 * Oturum yardımcıları — FRONTEND.md §4.1, BUILD-CONTRACT §6.
 *
 * fetchMe / fetchAbilities : apiFetch sarmalayıcıları.
 * tryRefreshAndBoot         : sayfa yükleme / AuthBootstrap için sessiz bootstrap.
 *   Raw fetch kullanır → apiFetch'in /giris yönlendirme yan etkisi YOK.
 * login / logout            : form'dan çağrılır; store + cookie senkronlar.
 */

import { apiFetch, setAccessToken } from '../api/client';
import { useAuthStore } from '../store';
import type {
  MeDto,
  AbilitiesDto,
  LoginResponseDto,
} from '@kodbox/shared-types';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3001/api/v1';

// ── Bootstrap ────────────────────────────────────────────────────────────────

/**
 * Sayfa yüklendiğinde çağrılır. httpOnly refresh cookie ile access token alır,
 * sonra /me + /me/abilities çeker. Giriş yoksa null döner (redirect YOK).
 */
export async function tryRefreshAndBoot(): Promise<{
  me: MeDto;
  abilities: string[];
} | null> {
  try {
    const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!refreshRes.ok) return null;

    const json = (await refreshRes.json()) as { data: { accessToken: string } };
    const token = json.data.accessToken;

    // Hem client.ts module değişkenini hem store'u güncelle
    setAccessToken(token);
    useAuthStore.getState().setAccessToken(token);

    const [me, abilitiesDto] = await Promise.all([
      apiFetch<MeDto>('/me'),
      apiFetch<AbilitiesDto>('/me/abilities'),
    ]);

    return { me, abilities: abilitiesDto.capabilities };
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
