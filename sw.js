// Service worker: precache app shell + boundary data, stale-while-revalidate for them.
// Precache list comes from sw-assets.json (scripts/build-sw-manifest.js). All URLs relative to scope.
const PREFIX = 'zones-';
const TILES = 'zones-tiles';
const MAX_TILES = 150;
const FALLBACK = ['./', 'index.html', 'app.js', 'style.css', 'geocode.js', 'install.js', 'install.css',
  'manifest.webmanifest', 'data/sources.json', 'data/outlines.geojson'];

let versionP;
const loadManifest = () => versionP ||= fetch('sw-assets.json', { cache: 'no-cache' })
  .then(r => r.ok ? r.json() : Promise.reject(new Error('no manifest')))
  .catch(() => ({ version: 'fallback', files: FALLBACK }));

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const m = await loadManifest();
    const cache = await caches.open(PREFIX + m.version);
    // Fetch bypassing the HTTP cache so a new version never stores stale bytes.
    await Promise.all(m.files.map(async f => {
      try { const r = await fetch(f, { cache: 'reload' }); if (r.ok) await cache.put(f, r); } catch {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const m = await loadManifest();
    for (const k of await caches.keys()) {
      if (k.startsWith(PREFIX) && k !== PREFIX + m.version && k !== TILES) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

const isTile = u => /(^|\.)tile\.|tiles?\./.test(u.hostname) || /\/\d+\/\d+\/\d+(@2x)?\.(png|jpe?g|webp)$/.test(u.pathname);

async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== location.origin) {
    if (!isTile(url)) return; // geocoder and everything else: network only, untouched
    e.respondWith((async () => {
      const cache = await caches.open(TILES);
      const hit = await cache.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') { cache.put(req, r.clone()).then(() => trimTiles(cache)); } return r; });
      return hit || net.catch(() => Response.error());
    })());
    return;
  }

  // The public API and its docs (api/) are not part of the app shell: always straight from the network.
  if (url.pathname.startsWith(new URL('api/', self.registration.scope).pathname)) return;

  e.respondWith((async () => {
    const m = await loadManifest();
    const cache = await caches.open(PREFIX + m.version);
    const hit = await cache.match(req, { ignoreSearch: true });
    // Page and code: network first, so a deploy shows up on the next load; cache only when offline.
    if (req.mode === 'navigate' || /\.(js|css|html|webmanifest)$/.test(url.pathname)) {
      try { const r = await fetch(req, { cache: 'no-cache' }); if (r.ok) cache.put(req, r.clone()); return r; }
      catch (err) {
        const fb = hit || (req.mode === 'navigate' && (await cache.match('index.html') || await cache.match('./')));
        if (fb) return fb; throw err;
      }
    }
    const refresh = fetch(req).then(r => { if (r.ok) cache.put(req, r.clone()); return r; });
    if (hit) { refresh.catch(() => {}); return hit; }
    try { return await refresh; }
    catch (err) {
      if (req.mode === 'navigate') { const idx = await cache.match('index.html') || await cache.match('./'); if (idx) return idx; }
      throw err;
    }
  })());
});
