'use client';

/**
 * Zustand global store'ları — FRONTEND.md §4.1, BUILD-CONTRACT §6.
 *
 * useAuthStore: oturum bilgisi (currentUser, accessToken, abilities,
 *   dondurulmusModuller). accessToken set edilince lib/api/client.setAccessToken çağrılır.
 * useUiStore: tema + masaüstü rail daraltma durumu (localStorage'da kalıcı).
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
  /**
   * Salt-okunur (dondurulmuş) modüllerin id listesi — /me/abilities'ten gelir.
   * `useAbility` bu modüllerin YAZMA capability'lerini gizler (MODULE-STANDARD §1.4);
   * sunucu zaten 403'ler, bu yalnız butonun hiç basılmaması içindir.
   */
  dondurulmusModuller: string[];
  /** Tam auth durumunu set et; accessToken verilmişse client.ts'i de günceller. */
  setAuth(p: {
    currentUser: CurrentUser;
    abilities: string[];
    dondurulmusModuller?: string[];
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
  dondurulmusModuller: [],

  setAuth({ currentUser, abilities, dondurulmusModuller = [], accessToken }) {
    // accessToken alanı ./api/token aboneliğiyle aynalanır (aşağıda).
    if (accessToken !== undefined) setTokenInClient(accessToken);
    set({ currentUser, abilities, dondurulmusModuller });
  },

  setAccessToken(token) {
    setTokenInClient(token); // abone store.accessToken'ı eşitler
  },

  clear() {
    setTokenInClient(null);
    set({ currentUser: null, abilities: [], dondurulmusModuller: [] });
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

/** Rail daraltma tercihinin localStorage anahtarı — TEK kaynak (bileşenlerde tekrarlanmaz). */
export const SIDEBAR_COLLAPSED_KEY = 'kb_sidebar_collapsed';

interface UiState {
  theme: Theme;
  /** Masaüstü rail daraltılmış mı (264px ↔ 80px). localStorage'da kalıcı. */
  sidebarCollapsed: boolean;
  setTheme(theme: Theme): void;
  toggleTheme(): void;
  toggleSidebarCollapsed(): void;
  setSidebarCollapsed(collapsed: boolean): void;
  /**
   * Kalıcı tercihi localStorage'dan okuyup store'a yazar.
   *
   * Başlangıç değeri her zaman `false`'tur (SSR ile hydration uyumsuzluğu olmasın);
   * gerçek tercih ilk mount'ta bu fonksiyonla uygulanır. Okuma da yazma da burada
   * durur — kalıcılık mantığı bileşene sızmaz.
   */
  hydrateSidebar(): void;
}

/** SSR'da (window yok) sessizce no-op. */
function kalicilastir(collapsed: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
}

export const useUiStore = create<UiState>((set) => ({
  theme: 'light',
  sidebarCollapsed: false,

  setTheme(theme) {
    set({ theme });
  },

  toggleTheme() {
    set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' }));
  },

  toggleSidebarCollapsed() {
    set((s) => {
      const collapsed = !s.sidebarCollapsed;
      kalicilastir(collapsed);
      return { sidebarCollapsed: collapsed };
    });
  },

  setSidebarCollapsed(collapsed) {
    kalicilastir(collapsed);
    set({ sidebarCollapsed: collapsed });
  },

  hydrateSidebar() {
    if (typeof window === 'undefined') return;
    set({
      sidebarCollapsed:
        window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1',
    });
  },
}));
