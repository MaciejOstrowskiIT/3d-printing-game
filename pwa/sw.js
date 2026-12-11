// The build prepends the emitted asset list and its content hash.
const worker = /** @type {ServiceWorkerGlobalScope & typeof globalThis} */ (self);
const scope = new URL(worker.registration.scope);
const cachePrefix = `printworks:${scope.pathname}:`;
const cacheName = cachePrefix + revision;
const shell = new URL('index.html', scope).href;
const assets = new Set(files.map(file => new URL(file, scope).href));

worker.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(file => new Request(new URL(file, scope), {
      // Hashed assets can safely reuse the HTTP cache. The entry and PWA metadata have stable URLs.
      cache: file.startsWith('assets/') ? 'force-cache' : 'reload',
    }))),
  ));
});

worker.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)));
    await worker.clients.claim();
  })());
});

worker.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(worker.skipWaiting());
});

worker.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isEntry = request.mode === 'navigate' && url.origin === scope.origin
    && (url.pathname === scope.pathname || url.pathname === new URL(shell).pathname);
  const key = isEntry ? shell : url.href;
  if (assets.has(key)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(key)) ?? fetch(request)));
  }
});
