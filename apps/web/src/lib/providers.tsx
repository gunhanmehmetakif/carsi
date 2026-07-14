'use client';

/**
 * Providers — kök layout'u sarar (FRONTEND.md §4, BUILD-CONTRACT §6).
 *
 * Sıra (iç → dış):
 *   QueryClientProvider → ThemeProvider → SocketProvider → NotificationProvider →
 *   TooltipProvider → AuthBootstrap → children → Toaster
 *
 * NotificationProvider SocketProvider'ın İÇİNDE mount edilir (FRONTEND.md §4.11) —
 * `useRealtime('notification.yeni'|'notification.okundu', …)` SocketContext'e
 * ihtiyaç duyar; sayfaya bağımlı değildir, uygulama hangi sayfada olursa olsun çalışır.
 *
 * AuthBootstrap: her sayfa yüklenmesinde refresh cookie ile access token alır,
 * /me + /me/abilities çeker ve store'u doldurur. Sessiz başarısızlık (giriş yoksa
 * yalnız state temizlenir; middleware /giris'e zaten yönlendirir).
 */
import {
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { SocketProvider } from './realtime';
import { NotificationProvider } from './notifications/NotificationProvider';
import { useAuthStore, useUiStore } from './store';
import { tryRefreshAndBoot } from './auth/session';
import { registerSW } from './version/sw-register';

// ── QueryClient tek örnek (browser) ─────────────────────────────────────────

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 dk
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return makeQueryClient();
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}

// ── Tema Yönetimi ────────────────────────────────────────────────────────────

function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);

  // İlk yüklemede localStorage veya sistem tercihi
  useEffect(() => {
    const saved = localStorage.getItem('kodbox-theme') as
      | 'light'
      | 'dark'
      | null;
    if (saved === 'light' || saved === 'dark') {
      setTheme(saved);
    } else {
      const prefersDark =
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      setTheme(prefersDark ? 'dark' : 'light');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tema değişince <html> attribute'u güncelle + localStorage'a yaz
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('kodbox-theme', theme);
  }, [theme]);

  return <>{children}</>;
}

// ── Auth Bootstrap ───────────────────────────────────────────────────────────

function AuthBootstrap() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const clear = useAuthStore((s) => s.clear);
  const booted = useRef(false);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;

    tryRefreshAndBoot()
      .then((result) => {
        if (!result) {
          clear();
          return;
        }
        setAuth({
          currentUser: {
            userId: result.me.id,
            tenantId: result.me.tenantId,
            role: result.me.rol,
            ad: result.me.ad,
            eposta: result.me.eposta,
          },
          abilities: result.abilities,
          dondurulmusModuller: result.dondurulmusModuller,
        });
      })
      .catch(() => clear());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

// ── SW Kaydı ─────────────────────────────────────────────────────────────────

function SwRegister() {
  useEffect(() => {
    registerSW();
  }, []);
  return null;
}

// ── Ana Provider Ağacı ───────────────────────────────────────────────────────

export function Providers({ children }: { children: ReactNode }) {
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <SocketProvider>
          <NotificationProvider>
            <TooltipProvider delayDuration={300}>
              <SwRegister />
              <AuthBootstrap />
              {children}
              <Toaster
                position="bottom-right"
                richColors
                closeButton
                toastOptions={{ duration: 5000 }}
              />
            </TooltipProvider>
          </NotificationProvider>
        </SocketProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
