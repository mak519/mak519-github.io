const CACHE = 'timer-v1'
const FILES = ['./', 'index.html', 'app.js', 'manifest.json', 'icon.png', 'manrope.woff2', 'timer-mono.woff2', 'timer-mono-bold.woff2']
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))))
self.addEventListener('fetch', e => e.respondWith(
  fetch(e.request).then(r => {
    const copy = r.clone()
    if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy))
    return r
  }).catch(() => caches.match(e.request))
))
