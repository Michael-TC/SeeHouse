var CACHE_NAME = 'seehouse-v1';
var PRECACHE_URLS = [
    './',
    'index.html',
    'manifest.json',
    'css/variables.css',
    'css/base.css',
    'css/app.css',
    'js/db.js',
    'js/storage.js',
    'js/geo.js',
    'js/photo.js',
    'js/checklist.js',
    'js/ui.js',
    'js/app.js',
    'icons/icon-512.svg'
];

self.addEventListener('install', function(e) {
    e.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            return cache.addAll(PRECACHE_URLS);
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', function(e) {
    e.waitUntil(
        caches.keys().then(function(keys) {
            return Promise.all(keys.filter(function(k) { return k !== CACHE_NAME; }).map(function(k) { return caches.delete(k); }));
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', function(e) {
    var req = e.request;
    if (req.method !== 'GET') return;
    var url = new URL(req.url);
    if (url.origin !== location.origin) return;

    var cacheUrl = url.pathname;
    if (cacheUrl === '/') cacheUrl = '/index.html';

    e.respondWith(
        caches.match(cacheUrl).then(function(cached) {
            var fetchPromise = fetch(req).then(function(response) {
                if (response && response.status === 200) {
                    var clone = response.clone();
                    caches.open(CACHE_NAME).then(function(cache) {
                        cache.put(cacheUrl, clone);
                    });
                }
                return response;
            }).catch(function() { return cached; });
            return cached || fetchPromise;
        })
    );
});