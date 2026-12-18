// Penjaga CSRF sesi cookie: positif (aplikasi resmi, bearer, origin diizinkan, klien non-peramban) dan negatif (origin asing,
// lintas situs tanpa Origin), serta uji HTTP nyata bahwa POST lintas situs dengan cookie sesi ditolak sebelum aksi berjalan.
import assert from 'node:assert/strict'
import { putuskanCsrf } from '../src/shared/csrfOrigin.ts'
import { startIsolatedServer } from './support/isolatedServer.ts'

const izin = ['https://panaceamed.id', 'http://localhost:5173']
const dasar = { method: 'POST', adaCookieSesi: true }

// Positif
assert.deepEqual(putuskanCsrf({ ...dasar, method: 'GET', origin: 'https://evil.example' }, izin), { ok: true }, 'safe methods are never blocked')
assert.deepEqual(putuskanCsrf({ ...dasar, method: 'options', origin: 'https://evil.example' }, izin), { ok: true })
assert.deepEqual(putuskanCsrf({ ...dasar, origin: 'https://panaceamed.id' }, izin), { ok: true }, 'allowed origin passes')
assert.deepEqual(putuskanCsrf({ ...dasar, authorization: 'Bearer abc.def', origin: 'https://evil.example' }, izin), { ok: true }, 'bearer auth cannot be forged cross-site, so it passes')
assert.deepEqual(putuskanCsrf({ method: 'POST', adaCookieSesi: false, origin: 'https://evil.example' }, izin), { ok: true }, 'no session cookie: nothing to ride on')
assert.deepEqual(putuskanCsrf({ ...dasar }, izin), { ok: true }, 'non-browser client (no Origin, no Sec-Fetch-Site) is not CSRF')
assert.deepEqual(putuskanCsrf({ ...dasar, secFetchSite: 'same-origin' }, izin), { ok: true })
assert.deepEqual(putuskanCsrf({ ...dasar, secFetchSite: 'none' }, izin), { ok: true }, 'user-typed navigation')
// Negatif
assert.deepEqual(putuskanCsrf({ ...dasar, origin: 'https://evil.example' }, izin), { ok: false, alasan: 'origin_not_allowed' })
assert.deepEqual(putuskanCsrf({ ...dasar, method: 'DELETE', origin: 'https://panaceamed.id.evil.example' }, izin), { ok: false, alasan: 'origin_not_allowed' }, 'prefix look-alike origin refused')
assert.deepEqual(putuskanCsrf({ ...dasar, origin: 'null' }, izin), { ok: false, alasan: 'origin_not_allowed' }, 'sandboxed iframe origin "null" refused')
assert.deepEqual(putuskanCsrf({ ...dasar, authorization: 'Bearer ', origin: 'https://evil.example' }, izin), { ok: false, alasan: 'origin_not_allowed' }, 'an empty bearer is not a bearer')
assert.deepEqual(putuskanCsrf({ ...dasar, secFetchSite: 'cross-site' }, izin), { ok: false, alasan: 'cross_site_without_origin' })
assert.deepEqual(putuskanCsrf({ ...dasar, secFetchSite: 'Same-Site' }, izin), { ok: false, alasan: 'cross_site_without_origin' }, 'a sibling subdomain is not the app')

// HTTP nyata: cookie sesi sah + Origin asing -> 403 tanpa efek; Origin sah -> aksi berjalan.
const running = await startIsolatedServer('csrf-origin', 'csrf-owner@localhost.test')
try {
  const login = await fetch(`${running.origin}/api/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'csrf-user@localhost.test', role: 'pasien', name: 'csrf' }) })
  assert.equal(login.status, 200)
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]!
  assert.match(cookie, /^pmd_session=/)
  const logout = (origin: string) => fetch(`${running.origin}/api/auth/logout`, { method: 'POST', headers: { cookie, origin } })
  const ditolak = await logout('https://evil.example')
  assert.equal(ditolak.status, 403, 'cross-site cookie POST refused')
  assert.deepEqual(await ditolak.json(), { error: 'csrf_refused', reason: 'origin_not_allowed' })
  const me = await fetch(`${running.origin}/api/auth/me`, { headers: { cookie } })
  assert.equal(me.status, 200, 'the refused request had no effect: the session still works')
  assert.equal((await logout('http://localhost:5173')).status, 200, 'the app origin passes')
  console.log('csrfOrigin: cookie-session state changes need an allowed Origin; bearer, safe methods and non-browser clients pass; cross-site refused before any effect; passed')
} finally {
  await running.stop()
}
