const CACHE = "dompetku-mobile-v1";
const SHELL = [
  "/favicon.svg",
  "/fonts/outfit-latin.woff2",
  "/fonts/fraunces-latin.woff2",
  "/fonts/outfit-latin-ext.woff2",
  "/fonts/fraunces-latin-ext.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(fillShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("dompetku-mobile-") && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has("install")) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_server")) return;
  if (url.pathname === "/sw.js") return;

  if (isShellFile(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
  }
});

function isShellFile(pathname) {
  return pathname.startsWith("/assets/") || pathname.startsWith("/fonts/") || pathname === "/favicon.svg";
}

async function fillShell() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  try {
    const page = await fetch("/", { cache: "reload" });
    if (!page.ok || page.type !== "basic" || page.redirected || page.headers.has("set-cookie")) return;
    const html = await page.clone().text();
    await cache.put("/", page);
    await Promise.all(
      assetUrls(html).map(async (path) => {
        try {
          const asset = await fetch(path);
          if (asset.ok && asset.type === "basic" && !asset.redirected) await cache.put(path, asset);
        } catch {
          /* One missing file should not block the rest of the shell. */
        }
      }),
    );
  } catch {
    /* Fonts stay cached even if the page could not be read. */
  }
}

function assetUrls(html) {
  const found = new Set();
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    try {
      const url = new URL(match[1], self.location.origin);
      if (url.origin !== self.location.origin) continue;
      if (url.pathname.startsWith("/__grok/")) continue;
      if (isShellFile(url.pathname) || url.pathname.endsWith(".css") || url.pathname.endsWith(".js")) found.add(url.pathname);
    } catch {
      /* Ignore malformed links in the document. */
    }
  }
  return [...found];
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const fresh = await fetch(request);
    if (fresh.ok && fresh.type === "basic" && !fresh.redirected) await cache.put(request, fresh.clone());
    return fresh;
  } catch {
    return new Response("", { status: 504 });
  }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok && fresh.type === "basic" && !fresh.redirected && !fresh.headers.has("set-cookie")) {
      await cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const cached = (await cache.match(request)) || (await cache.match("/"));
    if (cached) return cached;
    return new Response("Buka Dompetku sekali saat online. Setelah itu aplikasi tersimpan di HP.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}
