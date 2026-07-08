'use client';

/**
 * NotificationProvider — Bildirim Çekirdek Servisi frontend kapısı
 * (FRONTEND.md §4.11, PRD Faz B).
 *
 * Sayfaya BAĞIMLI DEĞİL: kök layout'ta `SocketProvider`'ın İÇİNDE mount edilir
 * (bkz. lib/providers.tsx) — `useRealtime` `SocketContext`'e ihtiyaç duyar.
 *
 * Sorumluluklar:
 *   1) Oturum açıkken başlangıç okunmamış sayacını çeker (`GET
 *      /bildirimler/okunmamis-sayisi`) — aynı query key'i `NotificationBell`
 *      de okur (React Query cache paylaşımı, tekrar network isteği yok).
 *   2) `useRealtime('notification.yeni', …)`: TEK kalıcı ses player'ı ile
 *      (`getNotificationSoundPlayer` — AudioContext unlock kritik düzeltmesi)
 *      onem'e göre ses çalar + sonner toast gösterir (tıklanınca `veri.url`'e
 *      / türetilen rotaya gider) + okunmamış sayacı +1 + liste cache'i tazeler.
 *   3) `useRealtime('notification.okundu', …)`: çok-cihaz senkronizasyonu —
 *      sayaç -1 (ya da `hepsi: true` ise 0) + liste cache'i tazeler.
 */
import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useRealtime } from '../realtime';
import { useAuthStore } from '../store';
import { useAbility } from '../ability';
import { queryKeys } from '../query/keys';
import { bildirimlerApi, qrApi } from '../api/endpoints';
import { getNotificationSoundPlayer, onemSesiSec, type SoundKey } from './sounds';
import { masaAnonsuSoyle } from './konusma';
import { onemToastTuru } from './onem';
import { resolveBildirimUrl } from './deep-link';
import type { BildirimOzetDto } from './types';

/** GET /qr/garson-cagri/ses-ayarlari yanıt şekli (bkz. qr-menu.service.ts getirGarsonSesAyarlari). */
interface GarsonSesAyarlari {
  etkin: {
    anons: boolean;
    can: boolean;
    sesTuru: SoundKey;
  };
}

const GARSON_CAGRI_TUR = 'qr.garson_cagri.yeni';

export function NotificationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.currentUser);
  const ability = useAbility();
  // Garson ses ayarları tenant-scoped: yalnız bir firmaya bağlı kullanıcı için
  // anlamlı. platform_admin'in tenantId'si yoktur → cap'i olsa bile sorgu
  // ateşlenmemeli (aksi halde backend forCurrentTenant() fail-closed 500 verir).
  const garsonYetkili =
    !!currentUser?.tenantId && ability.can('qr.garson_cagri.yonet');

  // Ses unlock dinleyicilerini bağla — mount'ta bir kez, App ömrü boyunca kalıcı.
  useEffect(() => {
    getNotificationSoundPlayer().attachUnlockListeners();
  }, []);

  // Başlangıç sayacı — NotificationBell de aynı key'i okuyacağı için tek istek.
  useQuery({
    queryKey: queryKeys.bildirimler.okunmamisSayisi(),
    queryFn: () => bildirimlerApi.okunmamisSayisi(),
    enabled: !!currentUser,
    staleTime: 60 * 1000,
  });

  // Garson çağrı ses ayarları (iki katman, Model B) — cache'i sıcak tut ki
  // notification.yeni geldiğinde ağ isteği beklemeden okunabilsin.
  useQuery({
    queryKey: queryKeys.qr.garsonSesAyarlari(),
    queryFn: () => qrApi.garsonCagri.sesAyarlari() as Promise<GarsonSesAyarlari>,
    enabled: !!currentUser && garsonYetkili,
    staleTime: 60 * 1000,
  });

  // ── notification.yeni — ses + toast + sayaç + liste senk ────────────────────
  useRealtime('notification.yeni', (payload: unknown) => {
    const bildirim = payload as BildirimOzetDto;

    if (bildirim.tur === GARSON_CAGRI_TUR) {
      const sesAyarlari = queryClient.getQueryData<GarsonSesAyarlari>(
        queryKeys.qr.garsonSesAyarlari(),
      );
      // Cache henüz yoksa güvenli varsayılan: eski sabit davranış.
      const etkin = sesAyarlari?.etkin ?? { anons: false, can: true, sesTuru: onemSesiSec(bildirim.onem) };
      const veri = (bildirim.veri ?? {}) as { masaAd?: string };
      const anonsMetni = `${veri.masaAd ?? bildirim.baslik} garson çağırıyor`;

      if (etkin.can) {
        getNotificationSoundPlayer().play(etkin.sesTuru, () => {
          if (etkin.anons) masaAnonsuSoyle(anonsMetni);
        });
      } else if (etkin.anons) {
        masaAnonsuSoyle(anonsMetni);
      }
    } else {
      getNotificationSoundPlayer().play(onemSesiSec(bildirim.onem));
    }

    const url = resolveBildirimUrl(bildirim);
    const toastFn = toast[onemToastTuru(bildirim.onem)];
    toastFn(bildirim.baslik, {
      description: bildirim.govde ?? undefined,
      action: url
        ? {
            label: 'Görüntüle',
            onClick: () => {
              if (!bildirim.okunduAt) {
                void bildirimlerApi.okundu(bildirim.id).catch(() => {});
              }
              router.push(url);
            },
          }
        : undefined,
    });

    queryClient.setQueryData<number>(
      queryKeys.bildirimler.okunmamisSayisi(),
      (old) => (old ?? 0) + 1,
    );
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bildirimler.liste(),
    });
  });

  // ── notification.okundu — çok-cihaz senkronizasyonu ─────────────────────────
  useRealtime('notification.okundu', (payload: unknown) => {
    const p = payload as { id?: string; hepsi?: boolean };

    if (p.hepsi) {
      queryClient.setQueryData(queryKeys.bildirimler.okunmamisSayisi(), 0);
    } else {
      queryClient.setQueryData<number>(
        queryKeys.bildirimler.okunmamisSayisi(),
        (old) => Math.max(0, (old ?? 1) - 1),
      );
    }
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bildirimler.liste(),
    });
  });

  return <>{children}</>;
}
