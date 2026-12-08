// قشرة التطبيق على الموبايل: تفتح من غير نت بدل شاشة بيضا.
// قاعدة واحدة مهمة: أرقام المزرعة (/api/) عمرها ما تتخزن.
// الشاشة تعرض "مفيش نت" بدل ما تعرض رقم قديم كأنه حقيقي.
const CACHE = 'ff-shell-v2'
const SHELL = [
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/fonts/cairo-arabic.woff2',
  '/fonts/cairo-latin.woff2',
]

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(SHELL)
    // ملفات الباندل اسمها فيه hash، فبنقرا الـ index وبنخزن اللي بيشاور عليه
    try {
      const res = await fetch('/index.html', { cache: 'reload' })
      const html = await res.text()
      const urls = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)).map((m) => m[1])
      if (urls.length) await cache.addAll(urls)
    } catch (e) { /* الكاش الأساسي بيفضل شغال */ }
  })().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // الأرقام دايمًا من الشبكة
  if (url.pathname.startsWith('/api/')) return

  // فتح التطبيق: الشبكة الأول (عشان ما يعلقش على نسخة قديمة)، ولو مفيش نت القشرة المخزنة
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req)
        const copy = res.clone()
        const cache = await caches.open(CACHE)
        cache.put('/index.html', copy)
        return res
      } catch (e) {
        const cache = await caches.open(CACHE)
        return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error()
      }
    })())
    return
  }

  // الملفات الثابتة: من الكاش على طول
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/icons/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(req)
      if (hit) return hit
      const res = await fetch(req)
      if (res.ok) cache.put(req, res.clone())
      return res
    })())
  }
})
