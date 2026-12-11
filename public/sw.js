/* Outward Bound KSA — service worker: makes the app open and work with no signal. */
const VERSION = "obksa-v3";
const SHELL = ["/", "/login", "/courses", "/course", "/evaluate", "/impressions", "/orders", "/order", "/stock",
  "/final-reports", "/journey", "/tasks", "/notifications", "/manifest.webmanifest", "/topo.svg", "/offline.html"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// Pages can ask us to pre-cache routes they will need offline.
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "precache" && Array.isArray(e.data.urls)) {
    caches.open(VERSION).then((c) => e.data.urls.forEach((u) => c.add(u).catch(() => null)));
  }
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase/API calls are handled by the app's own offline queue
  if (url.pathname.startsWith("/api/")) return;

  // React Server Component payloads: network only. If it fails, Next falls back to a full
  // page load, which is then served from the cache below.
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return;

  // Static build assets: cache first (they are content-hashed).
  if (url.pathname.startsWith("/_next/static/") || /\.(?:js|css|woff2?|png|svg|jpg|webp|ico)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
            return res;
          })
      )
    );
    return;
  }

  // Pages: network first, fall back to the cached page (query string ignored, since detail
  // pages read their id from ?id=… on the client).
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(url.pathname).then((hit) => hit || caches.match(req, { ignoreSearch: true })).then((hit) => hit || caches.match("/offline.html"))
        )
    );
  }
});

// Web push (journey alerts for staff).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(
    self.registration.showNotification(d.title || "أوتوورد باوند السعودية", {
      body: d.body || "",
      dir: "rtl",
      lang: "ar",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: d.tag || undefined,
      data: { url: d.url || "/notifications" },
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/notifications";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) { c.navigate(url).catch(() => null); return c.focus(); }
      return self.clients.openWindow(url);
    })
  );
});
