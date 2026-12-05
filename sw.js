/* FriesGo Global V5.4 — PWA Offline Service Worker
 * Strategy:
 *   - Network-Only: /api/*, workers.dev, external DNS/FX/OSM/RDAP APIs (never serve stale live CRM/social data)
 *   - Network-First with Cache Fallback: HTML documents & data/*.json (always fresh when online, works offline on flights/expos)
 *   - Stale-While-Revalidate: same-origin JS bundles, static datasets, icons & manifest (instant repeat opens)
 */
const CACHE_NAME = "friesgo-shell-v6.9.0";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./rfq.html",
  "./join.html",
  "./manifest.webmanifest",
  "./favicon.png?v=3",
  "./apple-touch-icon.png?v=2",
  "./data/radar_feed.js",
  "./data/trade_data.js",
  "./data/policy_sources.js",
  "./js/fg-core.js",
  "./js/fg-country-router.js",
  "./js/fg-i18n-catalog.js",
  "./js/fg-channels.js?v=6.9.0",
  "./js/fg-playbooks-v6.js",
  "./js/fg-store.js",
  "./js/fg-cloud.js?v=6.6.0",
  "./js/fg-market-datasets.js",
  "./js/fg-workbench-app.js?v=6.9.0",
  "./js/fg-cloud-ui.js?v=6.9.0",
  "./js/fg-v3-client.js",
  "./js/fg-v3-ui.js?v=6.9.0",
  "./js/fg-valve-pipe-pro.js",
  "./js/fg-auto-social.js",
  "./js/fg-intel-ui.js?v=6.9.0",
  "./js/fg-enrichment-ui.js",
  "./js/fg-v6-crm-hub.js?v=6.9.0",
  "./js/fg-sales-playbooks-ui.js",
  "./js/fg-win-flags.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_ASSETS.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // Strictly bypass cross-origin APIs and any /api/* endpoints
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/api/") >= 0) return;

  const isHtml = req.mode === "navigate" || /\.html?$/i.test(url.pathname) || url.pathname.endsWith("/");
  const isStaticGeo = /\/data\/world-topo-110m\.json$/i.test(url.pathname);
  const isLiveData = /\/data\/.*\.(json|js)$/i.test(url.pathname) && !isStaticGeo;

  if (isHtml || isLiveData) {
    // Network-First with cache fallback for offline resilience
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok && resp.type === "basic") {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || (isHtml ? caches.match("./index.html") : undefined))
        )
    );
    return;
  }

  // Stale-While-Revalidate for same-origin JS / static assets
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((resp) => {
          if (resp && resp.ok && resp.type === "basic") {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
