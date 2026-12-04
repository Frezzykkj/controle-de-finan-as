/* Nivra service worker: makes the app installable and quick to open on a slow connection.
 *
 * - Pages: network first, so a new release is picked up at once; the saved shell
 *   is used only when the network fails.
 * - /assets/ (hashed file names, never change): cache first.
 * - /api/ and anything from other origins: never touched, so financial data is
 *   never stored by the worker.
 */
const CACHE = "nivra-shell-v1";
const SHELL = "/";
const MAX_ASSETS = 80;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add(new Request(SHELL, { cache: "reload" }))).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("nivra-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  const assets = keys.filter((request) => new URL(request.url).pathname.startsWith("/assets/"));
  await Promise.all(assets.slice(0, Math.max(0, assets.length - MAX_ASSETS)).map((request) => cache.delete(request)));
}

async function fromNetworkThenShell(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(SHELL, copy)).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await caches.match(SHELL);
    if (cached) return cached;
    throw error;
  }
}

async function fromCacheThenNetwork(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then(async (cache) => {
      await cache.put(request, copy);
      await trim(cache);
    }).catch(() => undefined);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fromNetworkThenShell(request));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(fromCacheThenNetwork(request));
  }
});
