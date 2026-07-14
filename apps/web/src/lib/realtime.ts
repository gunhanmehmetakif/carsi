'use client';

/**
 * Realtime altyapısı — socket.io-client (FRONTEND.md §4.5, BUILD-CONTRACT §6).
 *
 * SocketProvider:
 *   - access token değişince socket yeniden bağlanır (token=accessToken handshake)
 *   - 'session.revoked' → toast + /giris yönlendirme
 *
 * useRealtime(event, handler):
 *   - mount'ta abone, unmount'ta temizle
 *   - handler ref'i ile "stale closure" sorunu yok
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { useAuthStore } from './store';
import { clearSessionAndRedirect } from './api/client';

const SocketContext = createContext<Socket | null>(null);

const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3001';

export function SocketProvider({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    if (!accessToken) {
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      return;
    }

    const s = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket'],
      autoConnect: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    // Oturum iptali (prd.md Seçenek A; BUILD-CONTRACT §2 RealtimeService)
    s.on('session.revoked', () => {
      toast.error('Oturumunuz kapatıldı', {
        description: 'Güvenlik nedeniyle oturumunuz sonlandırıldı.',
        duration: Infinity,
      });
      useAuthStore.getState().clear();
      // Token + marker cookie'leri birlikte temizle (middleware bounce'unu önler).
      clearSessionAndRedirect();
    });

    setSocket(s);

    return () => {
      s.off('session.revoked');
      s.disconnect();
      setSocket(null);
    };
  }, [accessToken]);

  // React.createElement kullanılır (.ts dosyası JSX desteklemez)
  return React.createElement(SocketContext.Provider, { value: socket }, children);
}

export function useSocket(): Socket | null {
  return useContext(SocketContext);
}

/**
 * Sayfa bazlı realtime abonelik.
 * Mount'ta socket event'e abone olur, unmount'ta temizler.
 * Handler referansı her render'da taze tutulur (stale closure yok).
 */
export function useRealtime(
  event: string,
  handler: (...args: unknown[]) => void,
): void {
  const socket = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket) return;
    const wrapped = (...args: unknown[]) => handlerRef.current(...args);
    socket.on(event, wrapped);
    return () => {
      socket.off(event, wrapped);
    };
  }, [socket, event]);
}

/**
 * Birden çok event'e tek abonelik — `useRealtime`'ın çoğul hali.
 *
 * Modül ana sayfası (hub) manifest'in `realtimeEventler` listesinin TAMAMINA abone
 * olur (MODULE-STANDARD §1.18): hangi olay gelirse gelsin nabız yeniden çekilir.
 * Bunu `events.map(e => useRealtime(e, h))` ile yapamayız — React hook'ları döngüde
 * çağrılamaz (hook sayısı render'lar arası sabit olmalı).
 */
export function useRealtimeMany(
  events: string[],
  handler: (...args: unknown[]) => void,
): void {
  const socket = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  // Manifest verisi statiktir ama çağıran her render'da yeni bir dizi literali
  // geçebilir → efekti içerikten türetilen stabil bir anahtara bağla.
  const anahtar = events.join(',');

  useEffect(() => {
    if (!socket) return;
    const liste = anahtar ? anahtar.split(',') : [];
    const wrapped = (...args: unknown[]) => handlerRef.current(...args);
    liste.forEach((e) => socket.on(e, wrapped));
    return () => {
      liste.forEach((e) => socket.off(e, wrapped));
    };
  }, [socket, anahtar]);
}
