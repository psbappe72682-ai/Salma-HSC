const SHELL_CACHE = "salma-shell-v23";
const IMAGE_CACHE = "salma-images-v1";
const SCOPE = self.registration.scope;
const INDEX_URL = new URL("./index.html", SCOPE).href;
const CORE_ASSETS = ["./", "./index.html", "./manifest.json", "./salma.jpg", "./icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    for (const url of CORE_ASSETS) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res && res.ok) await cache.put(url, res.clone());
      } catch (err) {}
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const imgCache = await caches.open(IMAGE_CACHE);
    for (const k of keys) {
      if (k === SHELL_CACHE || k === IMAGE_CACHE) continue;
      try {
        const old = await caches.open(k);
        const reqs = await old.keys();
        for (const req of reqs) {
          const path = new URL(req.url).pathname;
          if (/\.(jpe?g|png|webp|gif)$/i.test(path) || path.includes("/pages/") || path.includes("/guide-pages/")) {
            const res = await old.match(req);
            if (res) {
              try { await imgCache.put(req, res.clone()); } catch (err) {}
            }
          }
        }
      } catch (err) {}
      try { await caches.delete(k); } catch (err) {}
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.hostname.includes("api.github.com")) return;

  const isDoc = e.request.mode === "navigate" || e.request.destination === "document";
  const isCore = url.pathname.endsWith("/") ||
                 url.pathname.endsWith("/index.html") ||
                 url.pathname.endsWith("/manifest.json") ||
                 url.pathname.endsWith("/sw.js");
  const isImage = /\.(jpe?g|png|webp|gif|svg)$/i.test(url.pathname) ||
                  url.pathname.includes("/pages/") ||
                  url.pathname.includes("/guide-pages/");

  // HTML ও কোর ফাইল: Network-First, অফলাইনে shell cache
  if (isDoc || isCore) {
    e.respondWith(
      fetch(e.request, { cache: "no-store" }).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      }).catch(async () => {
        const cached = await caches.match(e.request);
        if (cached) return cached;
        const idx = await caches.match(INDEX_URL);
        if (idx) return idx;
        return caches.match("./index.html");
      })
    );
    return;
  }

  // বই ও গাইডের ছবি: আগে হুবহু ক্যাশ, না থাকলে নেটওয়ার্ক; অফলাইনে ignoreSearch ফলব্যাক
  if (isImage) {
    e.respondWith(
      caches.match(e.request).then((cached) => {
        if (cached) return cached;
        return fetch(e.request).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(IMAGE_CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        }).catch(async () => {
          const any = await caches.match(e.request, { ignoreSearch: true });
          if (any) return any;
          return new Response("", { status: 404, statusText: "Offline" });
        });
      })
    );
    return;
  }

  // বাকি সব
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetchPromise = fetch(e.request).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
