/* Service worker ของ Lan Project (PWA)
   - เปิดแอปแบบติดตั้งได้
   - หน้าเว็บ: เน็ตก่อน ถ้าออฟไลน์ค่อยใช้แคช
   - ไฟล์ static: แคชก่อน
*/

const CACHE = "lan-project-v3";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["/manifest.webmanifest", "/logo.png"]))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith('/_next/static/') && !['/logo.png', '/manifest.webmanifest'].includes(url.pathname)) return;

  // หน้าเว็บ: เอาจากเน็ตก่อน ถ้าล่มค่อยใช้หน้าที่แคชไว้
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match(request).then((hit) => hit || caches.match("/"))),
    );
    return;
  }

  // CSS/JS: เอาจากเน็ตก่อน (กันโค้ดเก่าค้างหลัง build ใหม่)
  if (/\.(css|js)$/.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return res;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // รูป/ฟอนต์: แคชก่อน
  if (/\.(png|jpg|jpeg|webp|gif|svg|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
            return res;
          }),
      ),
    );
  }
});
