const SHELL_CACHE = 'media-player-offline-v1';
const SHELL = ['/downloads', '/offline-watch', '/styles/global.css', '/manifest.webmanifest',
  '/favicon.svg', '/app-icon.png', '/offline-register.js', '/offline-store.js',
  '/offline-library.js', '/offline-player.js', '/offline-download.js'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Only app shell caches are versioned; downloaded videos and progress are untouched.
    for (const key of await caches.keys()) {
      if (key.startsWith('media-player-offline-') && key !== SHELL_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const pathname = url.pathname.replace(/\/$/, '') || '/';
  if (SHELL.includes(pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      return await cache.match(pathname) || fetch(event.request);
    })());
  } else if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => Response.redirect(new URL('/downloads', self.location.origin), 302)));
  }
  // Streaming video, API responses, and the 25k-file catalog are never cached automatically.
});
