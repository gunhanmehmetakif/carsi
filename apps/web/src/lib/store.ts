'use client';

/**
 * Zustand global store'ları — FRONTEND.md §4.1, BUILD-CONTRACT §6.
 *
 * useAuthStore: oturum bilgisi (currentUser, accessToken, abilities).
 *   accessToken set edilince lib/api/client.setAccessToken çağrılır.
 * useUiStore: tema + mobil sidebar durumu.
 */
import { create } from 'zustand';
import {
  setAccessToken as setTokenInClient,
  subscribeAccessToken,
} from './api/token';
import type { UserRol } from '@kodbox/shared-types';

// BUILD-CONTRACT §2 CurrentUser tipi (web kısmı — eposta + ad ek alanlar)
export interface CurrentUser {
  userId: string;
  tenantId: string | null;
  role: UserRol;
  ad: string;
  eposta: string;
}

// ── Auth Store ───────────────────────────────────────────────────────────────

interface AuthState {
  currentUser: CurrentUser | null;
  /** Bellekte tutulan access token (apiFetch'in kendi module değişkeni ile senkron). */
  accessToken: string | null;
  /** Efektif capability listesi (Entitlement ∩ Grant, sunucuda hesaplı). */
  abilities: string[];
  /** Tam auth durumunu set et; accessToken verilmişse client.ts'i de günceller. */
  setAuth(p: {
    currentUser: CurrentUser;
    abilities: string[];
    accessToken?: string;
  }): void;
  /** Yalnız access token güncelle (refresh akışı). */
  setAccessToken(token: string | null): void;
  /** Oturum kapat — tüm auth state temizle. */
  clear(): void;
}

export const useAuthStore = create<AuthState>((set) => ({
  currentUser: null,
  accessToken: null,
  abilities: [],

  setAuth({ currentUser, abilities, accessToken }) {
    // accessToken alanı ./api/token aboneliğiyle aynalanır (aşağıda).
    if (accessToken !== undefined) setTokenInClient(accessToken);
    set({ currentUser, abilities });
  },

  setAccessToken(token) {
    setTokenInClient(token); // abone store.accessToken'ı eşitler
  },

  clear() {
    setTokenInClient(null);
    set({ currentUser: null, abilities: [] });
  },
}));

// Token'ın tek doğruluk kaynağı ./api/token; store bu kaynağı AYNALAR.
// Böylece arka plan tazelemesi (apiFetch 401 → /auth/refresh) dahil her değişimde
// store.accessToken otomatik güncel kalır — asla bayatlayamaz.
subscribeAccessToken((token) => {
  useAuthStore.setState({ accessToken: token });
});

// ── UI Store ─────────────────────────────────────────────────────────────────

export type Theme = 'light' | 'dark';

interface UiState {
  theme: Theme;
  /** Mobil sidebar drawer açık mı. */
  sidebarOpen: boolean;
  setTheme(theme: Theme): void;
  toggleTheme(): void;
  toggleSidebar(): void;
  setSidebarOpen(open: boolean): void;
}

export const useUiStore = create<UiState>((set) => ({
  theme: 'light',
  sidebarOpen: false,

  setTheme(theme) {
    set({ theme });
  },

  toggleTheme() {
    set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' }));
  },

  toggleSidebar() {
    set((s) => ({ sidebarOpen: !s.sidebarOpen }));
  },

  setSidebarOpen(open) {
    set({ sidebarOpen: open });
  },
}));
