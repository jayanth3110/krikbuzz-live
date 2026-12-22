const cacheName = "krikbuzz-shell-1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const page = await fetch("/");
      const html = await page.clone().text();
      await cache.addAll([
        "/hero.png",
        "/aus.png",
        "/manifest.json",
        "/icon.svg",
        ...Array.from(html.matchAll(/"(\/assets\/[^"]+)"/g), (m) => m[1]),
      ]);
      await cache.put("/", page);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (
    u.origin !== location.origin ||
    u.pathname.startsWith("/api/") ||
    event.request.method !== "GET"
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      try {
        const response = await fetch(event.request);
        if (response.ok) await cache.put(event.request, response.clone());
        return response;
      } catch {
        return (await cache.match(event.request)) || Response.error();
      }
    })(),
  );
});
