/**
 * Kodbox Service Worker — FRONTEND.md §4.10.
 *
 * Strateji:
 *   - Install: uygulama kabuğunu önbellekle + skipWaiting
 *   - Activate: eski önbellekleri temizle + clients.claim
 *   - Fetch:
 *     - API/socket → network only (asla önbelleğe alma)
 *     - Navigasyon → network first (offline: önbellek fallback)
 *     - /_next/static → cache first (içerik hash'li; değişmez)
 *     - Diğer statik dosyalar → network first, başarılıysa güncelle
 *
 * Misafir yüzeyinde agresif önbellek YOK — menü her zaman güncel olmalı.
 * SW SKIP_WAITING mesajı alınca hemen aktive olur (sessiz güncelleme).
 */

const CACHE_VERSION = 'kodbox-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;

/** Uygulama kabuğu (install'da önbelleklenir). */
const APP_SHELL = ['/', '/giris'];

// ── Install ──────────────────────────────────────────────────────────────────

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

// ── Activate ─────────────────────────────────────────────────────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// ── Message (skipWaiting) ─────────────────────────────────────────────────────

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ── Fetch ─────────────────────────────────────────────────────────────────────

self.addEventListener('fetch', (event) => {
  // 0) Yalnız GET önbelleklenebilir. POST/PUT/DELETE vb. isteklere HİÇ dokunma
  //    (Cache.put yalnız GET destekler; aksi halde "Request method 'POST' is
  //    unsupported" atar ve isteği network error'a çevirir).
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // 1) API istekleri + socket.io → network only (önbellek YOK)
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io') ||
    url.hostname !== self.location.hostname
  ) {
    return; // tarayıcı varsayılanı (network)
  }

  // 2) Next.js statik dosyalar → cache first (içerik hash = hiç değişmez)
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ??
          fetch(event.request).then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(event.request, clone));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // 3) Navigasyon → network first, offline fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match('/').then((cached) => cached ?? Response.error()),
      ),
    );
    return;
  }

  // 4) Diğer (resimler, fontlar vb.) → network first, sonra cache
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached ?? Response.error())),
  );
});

// ── Push (Web Push — SECURITY.md §10.1, FRONTEND.md §4.11) ────────────────────
//
// Payload minimal tutulur (backend NotificationService.tryQueuePush):
//   { id, baslik, govde, url }. PII/hassas veri YOK.

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const baslik = data.baslik || 'Kodbox';
  const options = {
    body: data.govde || '',
    icon: '/favicon-32x32.png',
    badge: '/favicon-32x32.png',
    data: { url: data.url || '/bildirimler' },
    tag: data.id || undefined,
  };

  event.waitUntil(self.registration.showNotification(baslik, options));
});

// ── Notification click ─────────────────────────────────────────────────────────

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/bildirimler';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(url) && 'focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(url);
        }
        return undefined;
      }),
  );
});
