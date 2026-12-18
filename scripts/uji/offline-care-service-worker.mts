// Uji service worker Klinik Lapangan (public/nusantara/sw.js) dengan cache dan jaringan palsu, tanpa peramban.
// Yang dibuktikan: lingkup terbatas /nusantara/, /api/ tidak pernah dicache, shell + aset ber-hash tersedia offline,
// "siap offline" hanya dilaporkan bila semua aset benar-benar ada, cache lama dibersihkan, dan sw.js utama tidak berubah.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const ORIGIN = 'https://panaceamed.id'
const SCOPE = `${ORIGIN}/nusantara/`
const HTML_V1 = '<html><head><link rel="stylesheet" href="../assets/nusantaraMain-AbCd1234.css"><link rel="modulepreload" href="../assets/react-vendor-Zz99Yy88.js"></head><body><script type="module" src="../assets/nusantaraMain-Qw12Er34.js"></script></body></html>'

type Handler = (event: any) => void

function buatLingkungan(opts: { html?: string; online?: boolean } = {}) {
  const net = { online: opts.online ?? true, html: opts.html ?? HTML_V1, calls: [] as string[] }
  const store = new Map<string, Map<string, Response>>()
  const caches = {
    async open(name: string) {
      if (!store.has(name)) store.set(name, new Map())
      const m = store.get(name)!
      return {
        async match(req: string | Request) { const r = m.get(typeof req === 'string' ? req : req.url); return r ? r.clone() : undefined },
        async put(req: string | Request, res: Response) { m.set(typeof req === 'string' ? req : req.url, res.clone()) },
        async add(url: string) { const res = await fakeFetch(url); if (!res.ok) throw new Error('add failed'); m.set(url, res) },
      }
    },
    async keys() { return [...store.keys()] },
    async delete(name: string) { return store.delete(name) },
    async match(url: string) { for (const m of store.values()) { const r = m.get(url); if (r) return r.clone() } return undefined },
  }
  async function fakeFetch(input: string | Request): Promise<Response> {
    const url = typeof input === 'string' ? input : input.url
    net.calls.push(url)
    if (!net.online) throw new TypeError('Failed to fetch')
    const p = new URL(url).pathname
    if (p === '/nusantara/' || p === '/nusantara/index.html') return new Response(net.html, { headers: { 'Content-Type': 'text/html' } })
    if (p.startsWith('/assets/') || p.endsWith('.webmanifest') || p.endsWith('.png')) return new Response(`isi ${p}`)
    if (p.startsWith('/api/')) return new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } })
    return new Response('not found', { status: 404 })
  }
  const handlers = new Map<string, Handler>()
  const posted: any[] = []
  const self: any = {
    registration: { scope: SCOPE },
    addEventListener: (t: string, h: Handler) => handlers.set(t, h),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  const ctx = vm.createContext({ self, caches, fetch: fakeFetch, URL, Response, Request, Promise, Set, Map, Error, TypeError, console })
  vm.runInContext(readFileSync(new URL('../../public/nusantara/sw.js', import.meta.url), 'utf8'), ctx)

  async function lifecycle(type: 'install' | 'activate') {
    const waits: Promise<unknown>[] = []
    handlers.get(type)!({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }
  async function request(url: string, init: { mode?: string; method?: string } = {}) {
    const req = { url, mode: init.mode ?? 'cors', method: init.method ?? 'GET' }
    let responded: Promise<Response> | null = null
    const waits: Promise<unknown>[] = []
    handlers.get('fetch')!({ request: req, respondWith: (p: Promise<Response>) => { responded = p }, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    const res = responded ? await responded : null
    await Promise.all(waits)
    return res as Response | null
  }
  async function checkReady() {
    const waits: Promise<unknown>[] = []
    handlers.get('message')!({ data: { type: 'nusantara-check-cache' }, source: { postMessage: (m: any) => posted.push(m) }, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    return posted.some((m) => m?.type === 'nusantara-cache-ready')
  }
  return { net, store, lifecycle, request, checkReady }
}

const cacheKeys = (store: Map<string, Map<string, Response>>) => [...store.values()].flatMap((m) => [...m.keys()])

// 1. Pemasangan menghangatkan shell + semua aset yang dirujuk HTML, lalu lapor siap offline.
{
  const env = buatLingkungan()
  assert.equal(await env.checkReady(), false, 'belum dipasang = belum siap')
  await env.lifecycle('install')
  await env.lifecycle('activate')
  const keys = cacheKeys(env.store)
  for (const a of ['nusantaraMain-AbCd1234.css', 'react-vendor-Zz99Yy88.js', 'nusantaraMain-Qw12Er34.js']) {
    assert.ok(keys.includes(`${ORIGIN}/assets/${a}`), `aset ${a} harus dicache saat pasang`)
  }
  assert.ok(keys.includes(SCOPE), 'shell dicache')
  assert.ok([...env.store.keys()].every((k) => !k.startsWith('panaceamed-')), 'nama cache tidak boleh berawalan panaceamed- (dihapus sw.js utama)')
  assert.equal(await env.checkReady(), true, 'siap offline setelah semua aset ada')

  // 2. Offline: navigasi mendapat shell dari cache, aset ber-hash dari cache.
  env.net.online = false
  const nav = await env.request(SCOPE, { mode: 'navigate' })
  assert.ok(nav && nav.ok, 'shell tersedia offline')
  assert.match(await nav!.text(), /nusantaraMain-Qw12Er34\.js/)
  const js = await env.request(`${ORIGIN}/assets/nusantaraMain-Qw12Er34.js`)
  assert.ok(js && js.ok, 'aset tersedia offline')

  // 3. /api/ tidak pernah diintersep atau dicache, daring maupun offline.
  env.net.online = true
  assert.equal(await env.request(`${ORIGIN}/api/offline-sync/snapshot/p1`), null, 'GET /api/ tidak boleh diintersep')
  assert.equal(await env.request(`${ORIGIN}/api/offline-sync/batch`, { method: 'POST' }), null, 'POST tidak boleh diintersep')
  assert.ok(!cacheKeys(env.store).some((k) => k.includes('/api/')), 'tidak ada respons /api/ di cache')

  // 4. Origin lain (mis. backend Render) tidak disentuh.
  assert.equal(await env.request('https://panaceamed-backend.onrender.com/api/offline-sync/devices'), null)

  // 5. Navigasi di luar lingkup tidak diintersep (aplikasi utama tetap tanpa intersepsi).
  assert.equal(await env.request(`${ORIGIN}/`, { mode: 'navigate' }), null)
}

// 6. Navigasi daring memakai jaringan (rilis baru langsung dipakai) dan menyimpan aset rilis baru.
{
  const env = buatLingkungan()
  await env.lifecycle('install')
  env.net.html = HTML_V1.replace('Qw12Er34', 'Nw56Ty78')
  const nav = await env.request(SCOPE, { mode: 'navigate' })
  assert.match(await nav!.text(), /Nw56Ty78/, 'jaringan dulu untuk navigasi')
  assert.ok(cacheKeys(env.store).includes(`${ORIGIN}/assets/nusantaraMain-Nw56Ty78.js`), 'aset rilis baru ikut dicache')
  assert.equal(await env.checkReady(), true)
}

// 7. Negatif: aset hilang dari cache = tidak dilaporkan siap (UI tidak boleh bilang "siap offline" palsu).
{
  const env = buatLingkungan()
  await env.lifecycle('install')
  for (const m of env.store.values()) m.delete(`${ORIGIN}/assets/react-vendor-Zz99Yy88.js`)
  assert.equal(await env.checkReady(), false, 'satu aset hilang = belum siap')
}

// 8. Negatif: HTML tanpa aset ber-hash (mode dev) tidak dilaporkan siap.
{
  const env = buatLingkungan({ html: '<script type="module" src="/src/app/nusantaraMain.tsx"></script>' })
  await env.lifecycle('install')
  assert.equal(await env.checkReady(), false)
}

// 9. Offline tanpa pernah dipasang: respons 503 yang jelas, bukan halaman kosong.
{
  const env = buatLingkungan({ online: false })
  const nav = await env.request(SCOPE, { mode: 'navigate' })
  assert.equal(nav!.status, 503)
}

// 10. Aktivasi versi baru menghapus cache Nusantara lama, dan hanya itu.
{
  const env = buatLingkungan()
  env.store.set('nusantara-shell-v0-assets', new Map())
  env.store.set('panaceamed-lain', new Map())
  await env.lifecycle('activate')
  assert.ok(!env.store.has('nusantara-shell-v0-assets'), 'cache Nusantara versi lama dihapus')
  assert.ok(env.store.has('panaceamed-lain'), 'cache milik aplikasi utama tidak disentuh')
}

// 11. Keputusan sw.js utama (tanpa intersepsi fetch) tidak berubah.
{
  const utama = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
  assert.doesNotMatch(utama, /addEventListener\(\s*'fetch'/)
}

console.log('offline-care-service-worker: 11 kasus lulus')
