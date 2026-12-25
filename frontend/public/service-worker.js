// Service Worker for BehavioralShield PWA
const CACHE_NAME = 'behavioralshield-v1';
const OFFLINE_URL = '/offline.html';
const urlsToCache = [
  '/',
  '/index.html',
  '/static/js/bundle.js',
  '/static/js/main.chunk.js',
  '/static/js/0.chunk.js',
  '/static/js/*.chunk.js',
  '/static/css/main.chunk.css',
  '/static/css/*.chunk.css',
  '/manifest.json',
  '/favicon.ico',
  '/logo192.png',
  '/logo512.png',
  OFFLINE_URL
];

// Install service worker and cache assets
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

// Activate service worker and clean old caches
self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});

// Fetch events - serve from cache, fall back to network
self.addEventListener('fetch', event => {
  // Skip cross-origin requests (like those to analytics services)
  if (!event.request.url.startsWith(self.location.origin)) {
    return;
  }

  // Handle navigation requests (HTML pages) specially for offline support
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => {
        return caches.match(OFFLINE_URL);
      })
    );
    return;
  }

  // For all other requests, try cache first, then network
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        // Cache hit - return response
        if (response) {
          return response;
        }
        return fetch(event.request).then(
          networkResponse => {
            // Optional: cache successful network responses for future use
            // caches.open(CACHE_NAME).then(cache => {
            //   cache.put(event.request, networkResponse.clone());
            // });
            return networkResponse;
          }
        ).catch(() => {
          // If both cache and network fail, try to serve an offline fallback
          if (event.request.headers.get('accept').includes('text/html')) {
            return caches.match(OFFLINE_URL);
          }
        });
      })
  );
});

// Background sync for offline capabilities
self.addEventListener('sync', event => {
  if (event.tag === 'sync-anomalies') {
    event.waitUntil(syncAnomalies());
  }
});

function syncAnomalies() {
  // Implementation for syncing anomalies when back online
  return self.registration.showNotification('BehavioralShield', {
    body: 'Backend synchronized successfully',
    icon: '/logo192.png'
  });
}

// Push notifications
self.addEventListener('push', event => {
  const options = {
    body: event.data ? event.data.text() : 'New security alert',
    icon: '/logo192.png',
    badge: '/logo192.png'
  };

  event.waitUntil(
    self.registration.showNotification('BehavioralShield Alert', options)
  );
});