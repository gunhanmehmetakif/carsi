/**
 * Web Push abonelik yardımcıları — FRONTEND.md §4.11, SECURITY.md §10.1.
 *
 * Akış (`/hesap/guvenlik` — §6.F.2):
 *   Notification.requestPermission → navigator.serviceWorker.ready →
 *   registration.pushManager.subscribe({ userVisibleOnly, applicationServerKey }) →
 *   pushApi.abone({ endpoint, keys }).
 *
 * `NEXT_PUBLIC_VAPID_PUBLIC_KEY` public anahtardır, sır DEĞİLDİR (SECURITY.md §10.1) —
 * `PushManager.subscribe` için gereklidir, client'a gömülmesi beklenen davranıştır.
 */

/** VAPID public key (URL-safe base64) → PushManager.subscribe'ın istediği Uint8Array. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/** Push desteği bu tarayıcıda var mı (SW + Notification + PushManager). */
export function pushDesteginVar(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Bu cihazda mevcut aktif push aboneliği var mı — subscribe/unsubscribe UI durumu için. */
export async function mevcutPushAbonelik(): Promise<PushSubscription | null> {
  if (!pushDesteginVar()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/**
 * Yeni push aboneliği oluşturur (izin iste + subscribe). İzin reddedilirse veya
 * VAPID public key tanımlı değilse `null` döner — çağıran taraf toast ile bilgilendirir.
 */
export async function pushAboneOl(): Promise<PushSubscription | null> {
  if (!pushDesteginVar()) return null;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!publicKey) return null;

  const izin = await Notification.requestPermission();
  if (izin !== 'granted') return null;

  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
}

/** Mevcut aboneliği tarayıcı tarafında iptal eder (backend soft-delete ayrıca çağrılmalı). */
export async function pushAbonelikIptalEt(subscription: PushSubscription): Promise<void> {
  await subscription.unsubscribe();
}

/** Bir PushSubscription'ı backend'e göndermek için { endpoint, keys } biçimine çevirir. */
export function subscriptionToDto(subscription: PushSubscription): {
  endpoint: string;
  keys: { p256dh: string; auth: string };
} {
  const json = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: json.keys?.p256dh ?? '',
      auth: json.keys?.auth ?? '',
    },
  };
}
