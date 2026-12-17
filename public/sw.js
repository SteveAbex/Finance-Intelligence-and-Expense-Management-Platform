// Service worker: push notifications, the offline page and caching of the app's static files.
//
// Privacy rule: only public, non-personal files are cached. Pages and API responses that contain
// financial data are never stored by the service worker. Navigations go to the network; when the
// network is unreachable the cached /offline page is shown, where transactions can be recorded and
// kept (encrypted) on the device until the connection returns.
const SHELL = "shell-v1";
const STATIC = "static-v1";
const OFFLINE_URL = "/offline";
const SHELL_FILES = [OFFLINE_URL, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_STATIC = 400;

async function cacheShell() {
  const shell = await caches.open(SHELL);
  const stat = await caches.open(STATIC);
  const res = await fetch(OFFLINE_URL, { cache: "no-store", credentials: "same-origin", redirect: "error" });
  if (!res.ok) throw new Error("offline page unavailable");
  const html = await res.clone().text();
  // The scripts and styles the offline page needs; their names contain a content hash, so they never change.
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)"/g)].map((m) => m[1]))];
  await Promise.all(assets.map((u) => stat.match(u).then((hit) => hit || stat.add(u)).catch(() => undefined)));
  await shell.put(OFFLINE_URL, res);
  await Promise.all(SHELL_FILES.slice(1).map((u) => shell.add(u).catch(() => undefined)));
}

async function trimStatic() {
  const stat = await caches.open(STATIC);
  const keys = await stat.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_STATIC))) await stat.delete(k);
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheShell().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The app asks for a refresh after each sign-in or deployment so the offline page matches the live version.
self.addEventListener("message", (event) => {
  if (event.origin && event.origin !== self.location.origin) return;
  if (event.data && event.data.type === "refresh-shell") event.waitUntil(cacheShell().then(trimStatic).catch(() => undefined));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match(OFFLINE_URL, { cacheName: SHELL })) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone()).catch(() => undefined);
        return res;
      }),
    );
    return;
  }

  if (SHELL_FILES.includes(url.pathname) && url.pathname !== OFFLINE_URL) {
    event.respondWith(fetch(req).catch(async () => (await caches.match(url.pathname, { cacheName: SHELL })) || Response.error()));
  }
});

self.addEventListener("push", (event) => {
  let data = { title: "Finance Intelligence", body: "", url: "/home" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, data: { url: data.url }, tag: data.url, icon: "/icons/icon-192.png" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/home", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url.startsWith(self.location.origin) && "focus" in c) return c.navigate(url.href).then((w) => w && w.focus());
      return self.clients.openWindow(url.href);
    }),
  );
});
