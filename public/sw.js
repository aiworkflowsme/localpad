const CACHE = "localpad-v1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch("/");
      const html = await response.clone().text();
      await cache.put("/", response);
      await cache.addAll([
        "/icon.svg",
        "/manifest.webmanifest",
        ...Array.from(
          html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g),
          (m) => m[1],
        ),
      ]);
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (event) => {
  if (
    event.request.method !== "GET" ||
    new URL(event.request.url).origin !== location.origin ||
    new URL(event.request.url).pathname.startsWith("/api/")
  )
    return;
  event.respondWith(
    fetch(event.request).catch(
      async () =>
        (await caches.match(event.request)) ??
        (event.request.mode === "navigate"
          ? await caches.match("/")
          : undefined) ??
        new Response("Offline", { status: 503 }),
    ),
  );
});
