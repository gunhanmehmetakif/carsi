/**
 * Service Worker kaydı + sessiz güncelleme (FRONTEND.md §4.10).
 *
 * - skipWaiting mesajı ile yeni SW hemen devralır
 * - controllerchange olayında sayfa yenilenir (cache invalidation)
 * - Providers mount'ta bir kez çağrılır
 */

let registered = false;

export function registerSW(): void {
  if (registered) return;
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  registered = true;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;

          newWorker.addEventListener('statechange', () => {
            if (
              newWorker.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              // Yeni SW hazır; skipWaiting ile hemen devralsın
              newWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch(() => {
        // SW kaydı opsiyonel; hata olursa sessizce geç
      });

    // Yeni SW kontrolü aldığında sayfayı yenile (uygulama kabuğu güncel olsun)
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  });
}
