// Service worker Klinik Lapangan PanaceaMed (Project Nusantara).
// Lingkup: /nusantara/ saja. Service worker utama (/sw.js) sengaja tidak mencegat fetch karena WebKit iOS;
// worker ini terpisah agar keputusan itu tidak berubah untuk aplikasi utama.
//
// Aturan:
// - Navigasi ke /nusantara/: jaringan dulu (rilis baru langsung dipakai), cache hanya saat offline.
// - Aset ber-hash (/assets/*) yang diminta halaman ini: cache dulu (nama berubah tiap rilis, jadi aman).
// - /api/ dan semua origin lain TIDAK pernah dicache atau disentuh: rekam pasien hanya ada di brankas terenkripsi.
// - Nama cache tidak berawalan "panaceamed-" karena sw.js utama menghapus cache berawalan itu saat aktif.
const VERSION = 'nusantara-shell-v1'
const SHELL_CACHE = `${VERSION}-shell`
const ASSET_CACHE = `${VERSION}-assets`
const SCOPE = new URL(self.registration.scope)
const SHELL_URL = new URL('./', SCOPE).href
const SHELL_FILES = ['./', './manifest.webmanifest', '../logo-mark.png'].map((p) => new URL(p, SCOPE).href)

const sameOrigin = (url) => url.origin === SCOPE.origin
const isApi = (url) => url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')
const isHashedAsset = (url) => sameOrigin(url) && /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2?|png|svg|webp)$/.test(url.pathname)

// Ambil daftar aset dari HTML shell (script/link ber-hash) supaya semuanya tersedia offline sejak pemasangan.
function assetsIn(html, base) {
  const urls = new Set()
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = new URL(m[1], base)
    if (isHashedAsset(u)) urls.add(u.href)
  }
  return [...urls]
}

async function cacheAssetsOf(html) {
  const assets = await caches.open(ASSET_CACHE)
  const list = assetsIn(html, SHELL_URL)
  await Promise.all(list.map(async (u) => { if (!(await assets.match(u))) await assets.add(u) }))
  return list
}

async function warmShell() {
  const shell = await caches.open(SHELL_CACHE)
  const res = await fetch(SHELL_URL, { cache: 'no-store' })
  if (!res.ok) throw new Error(`shell ${res.status}`)
  const html = await res.clone().text()
  await shell.put(SHELL_URL, res)
  await Promise.all(SHELL_FILES.slice(1).map(async (u) => {
    const r = await fetch(u, { cache: 'no-store' })
    if (r.ok) await shell.put(u, r)
  }))
  return cacheAssetsOf(html)
}

// Siap offline hanya jika shell DAN setiap aset yang dirujuknya benar-benar ada di cache.
async function verifyReady() {
  const shell = await caches.open(SHELL_CACHE)
  const res = await shell.match(SHELL_URL)
  if (!res) return false
  const list = assetsIn(await res.text(), SHELL_URL)
  if (list.length === 0) return false
  const assets = await caches.open(ASSET_CACHE)
  for (const u of list) if (!(await assets.match(u))) return false
  return true
}

self.addEventListener('install', (event) => {
  event.waitUntil(warmShell().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nusantara-shell-') && !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (!sameOrigin(url) || isApi(url)) return // biarkan browser yang menangani; tidak pernah dicache

  if (req.mode === 'navigate' && url.href.startsWith(SCOPE.href)) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req)
        if (res.ok && (url.pathname === SCOPE.pathname || url.pathname === `${SCOPE.pathname}index.html`)) {
          const copy = res.clone()
          event.waitUntil((async () => {
            const html = await copy.clone().text()
            await (await caches.open(SHELL_CACHE)).put(SHELL_URL, copy)
            await cacheAssetsOf(html).catch(() => {})
          })())
        }
        return res
      } catch {
        const cached = await (await caches.open(SHELL_CACHE)).match(SHELL_URL)
        return cached ?? new Response('Offline: buka halaman ini sekali saat ada internet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
      }
    })())
    return
  }

  if (isHashedAsset(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSET_CACHE)
      const hit = await cache.match(req)
      if (hit) return hit
      const res = await fetch(req)
      if (res.ok) event.waitUntil(cache.put(req, res.clone()))
      return res
    })())
    return
  }

  if (SHELL_FILES.includes(url.href)) {
    event.respondWith((async () => {
      try { return await fetch(req) } catch { return (await (await caches.open(SHELL_CACHE)).match(url.href)) ?? Response.error() }
    })())
  }
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'nusantara-check-cache') return
  event.waitUntil(verifyReady().then((ok) => {
    if (ok) event.source?.postMessage({ type: 'nusantara-cache-ready' })
  }))
})
