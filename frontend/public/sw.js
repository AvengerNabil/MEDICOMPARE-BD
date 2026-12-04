/* eslint-disable no-restricted-globals */
/**
 * MediCompare BD — Production Progressive Web App Service Worker
 *
 * Caching Strategy Summary:
 *  - Precache: /offline, /manifest.webmanifest, core app icons
 *  - Navigation (HTML): Network-First -> cached page -> /offline fallback
 *  - Static Immutable Assets (/_next/static/*, /icons/*, fonts): Cache-First
 *  - Public Medicine Catalog API (GET /api/medicines/*):
 *      Network-First with bounded (max 40 entries, 24h TTL) offline fallback.
 *      Offline fallback responses are tagged with `X-MediCompare-Offline-Cache: true`
 *      so stale prices are never misrepresented as real-time data.
 *  - Security: Never caches non-GET requests, Authorization-bearing requests,
 *    or auth/admin endpoints.
 */

const CACHE_VERSION = 'medicompare-bd-v1.0.0';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGES_CACHE = `${CACHE_VERSION}-pages`;
const API_CACHE = `${CACHE_VERSION}-api`;

const ACTIVE_CACHES = [STATIC_CACHE, PAGES_CACHE, API_CACHE];
const MAX_API_CACHE_ENTRIES = 40;
const API_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const PRECACHE_URLS = [
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon.svg',
];

// Sensitive or non-cacheable path prefixes
const BYPASS_PATH_PREFIXES = ['/api/auth', '/api/admin', '/_next/webpack-hmr'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      // Use individual add calls with graceful handling so one transient failure doesn't break install
      return Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
            console.warn('[SW] Precache skipped for', url, err);
          })
        )
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !ACTIVE_CACHES.includes(key))
          .map((oldKey) => caches.delete(oldKey))
      );
      await self.clients.claim();
    })()
  );
});

// Controlled safe update flow triggered by PwaManager "Update Now" button
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCacheableStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?|css|js)$/i.test(url.pathname)
  );
}

function isPublicMedicineApi(url) {
  return url.pathname.startsWith('/api/medicines/');
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    const excess = keys.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  }
}

async function handleNavigationRequest(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
      const cache = await caches.open(PAGES_CACHE);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    // Offline: serve previously cached page if available, otherwise branded /offline fallback
    const cachedPage = await caches.match(request);
    if (cachedPage) {
      return cachedPage;
    }
    const offlineFallback = await caches.match('/offline');
    if (offlineFallback) {
      return offlineFallback;
    }
    return new Response(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Offline — MediCompare BD</title></head><body style="font-family:sans-serif;text-align:center;padding:3rem;background:#F7FAFC;color:#102A43;"><h1>You are offline</h1><p>Please check your internet connection and reload MediCompare BD.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

async function handleStaticAssetRequest(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }
  const networkResponse = await fetch(request);
  if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, networkResponse.clone());
  }
  return networkResponse;
}

async function handlePublicMedicineApiRequest(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      // Clone and store timestamped metadata header for TTL enforcement
      const headers = new Headers(networkResponse.headers);
      headers.set('X-MediCompare-Cached-At', String(Date.now()));
      const body = await networkResponse.clone().arrayBuffer();
      const cacheable = new Response(body, {
        status: networkResponse.status,
        statusText: networkResponse.statusText,
        headers,
      });
      await cache.put(request, cacheable);
      trimCache(API_CACHE, MAX_API_CACHE_ENTRIES);
    }
    return networkResponse;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) {
      const cachedAt = Number(cached.headers.get('X-MediCompare-Cached-At') || 0);
      const isFreshEnough = cachedAt > 0 && Date.now() - cachedAt < API_CACHE_TTL_MS;
      if (isFreshEnough) {
        const headers = new Headers(cached.headers);
        headers.set('X-MediCompare-Offline-Cache', 'true');
        const body = await cached.arrayBuffer();
        return new Response(body, {
          status: cached.status,
          statusText: cached.statusText,
          headers,
        });
      }
      // Expired cached prices are deleted rather than shown as current
      await cache.delete(request);
    }
    return new Response(
      JSON.stringify({
        error: 'Offline: live medicine database is currently unreachable.',
        offline: true,
        results: [],
      }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests or requests with explicit Authorization headers
  if (request.method !== 'GET' || request.headers.has('Authorization')) {
    return;
  }

  const url = new URL(request.url);

  // Only handle same-origin http/https requests
  if (url.origin !== self.location.origin) {
    return;
  }

  // Bypass sensitive / dev / auth endpoints completely
  if (BYPASS_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // 1. Page navigations: Network-First with /offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  // 2. Public read-only medicine API: Network-First with bounded 24h offline fallback
  if (isPublicMedicineApi(url)) {
    event.respondWith(handlePublicMedicineApiRequest(request));
    return;
  }

  // 3. Static immutable Next.js chunks & icons: Cache-First
  if (isCacheableStaticAsset(url)) {
    event.respondWith(handleStaticAssetRequest(request));
    return;
  }
});
