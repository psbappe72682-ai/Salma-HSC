const CACHE_NAME = "salma-hsc-v21";
const CORE_ASSETS = ["./", "./index.html", "./manifest.json", "./salma.jpg", "./icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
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
    await Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)));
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

  // HTML ও কোর ফাইল: Network-First (সবসময় নতুন কোড আসবে)
  if (isDoc || isCore) {
    e.respondWith(
      fetch(e.request, { cache: "no-store" }).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
        }
        return res;
      }).catch(async () => {
        const cached = await caches.match(e.request);
        if (cached) return cached;
        return caches.match("./index.html");
      })
    );
    return;
  }

  // বই ও গাইডের ছবি: Cache-First (অফলাইনে সুপার ফাস্ট)
  if (isImage) {
    e.respondWith(
      caches.match(e.request).then((cached) => {
        if (cached) return cached;
        return fetch(e.request).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  // বাকি সব: আগে ক্যাশ, পেছনে আপডেট
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetchPromise = fetch(e.request).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
