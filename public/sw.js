/* USE PLAYER — Service Worker (offline-first hosted build) */
const VERSION = "use-player-v3";
const CORE = ["./", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(CORE).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreVary: true });
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res && res.status === 200 && res.type !== "opaque") {
      const cache = await caches.open(VERSION);
      cache.put(request, res.clone()).catch(() => undefined);
    }
    return res;
  } catch (err) {
    const fallback = await caches.match("./", { ignoreVary: true });
    if (fallback) return fallback;
    throw err;
  }
}

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    if (res && res.ok && request.method === "GET") {
      const cache = await caches.open(VERSION);
      cache.put(request, res.clone()).catch(() => undefined);
    }
    return res;
  } catch (err) {
    const cached = await caches.match(request, { ignoreVARY: true, ignoreVary: true });
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Same-origin API → network first (works offline once cached)
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(request).catch(() => new Response(JSON.stringify({ error: "offline" }), { status: 503, headers: { "Content-Type": "application/json" } })));
    return;
  }

  // Next.js build assets & fonts are immutable → cache first
  if (url.pathname.includes("/_next/static/") || url.hostname.endsWith("fonts.gstatic.com") || url.hostname.endsWith("fonts.googleapis.com")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Navigations: network first so updates land, cache as fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(VERSION).then((c) => c.put("./", clone)).catch(() => undefined);
          }
          return res;
        })
        .catch(async () => (await caches.match("./", { ignoreVary: true })) || Response.error())
    );
    return;
  }

  if (url.origin === self.location.origin) event.respondWith(cacheFirst(request));
});
