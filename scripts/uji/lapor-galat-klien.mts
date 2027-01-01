// Pelapor galat klien: dedup, batas per sesi, tanpa query rute, tidak pernah melempar.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buatPelapor, MAKS_LAPORAN_PER_SESI, pasangPelaporGalat } from '../../src/lib/laporGalatKlien.ts'
const kirim: unknown[] = []
let ruteAktif = '/emr?pasien=123'
const lapor = buatPelapor((l) => kirim.push(l), () => ruteAktif, '1.0')
assert.equal(lapor('error', new TypeError('x undefined'), 'https://a.id/assets/Foo-1.js?v=1', 10), true)
assert.equal(lapor('error', new TypeError('x undefined'), 'https://a.id/assets/Foo-1.js?v=1', 10), false, 'galat identik tidak dikirim ulang')
ruteAktif = '/owner?token=rahasia'
assert.equal(
  lapor('error', new TypeError('x undefined'), 'https://a.id/assets/Foo-1.js?v=1', 10),
  true,
  'error yang sama pada route berbeda harus tetap menjadi insiden unik',
)
const l = kirim[0] as { rute: string; berkas: string; pesan: string }
assert.equal(l.rute, '/emr', 'query rute dibuang'); assert.equal(l.berkas, ''); assert.equal(l.pesan, 'TypeError')
for (let i = 0; i < 20; i++) lapor('rejection', `galat ${i}`, '', i)
assert.equal(kirim.length, MAKS_LAPORAN_PER_SESI, 'dibatasi per sesi')
const rusak = buatPelapor(() => { throw new Error('jaringan') }, () => '/')
assert.doesNotThrow(() => rusak('error', 'y'), 'telemetri tidak boleh melempar')
assert.match(readFileSync('src/main.tsx', 'utf8'), /pasangPelaporGalat\(/); assert.match(readFileSync('src/components/ui/FeatureErrorBoundary.tsx', 'utf8'), /laporGalat\('boundary'/)
const confidential: unknown[] = []
const capture = buatPelapor((v)=>confidential.push(v),()=>'/emr/Synthetic Alice?note=confidential', 'Synthetic Alice')
capture('error', new Error('Synthetic Alice diagnosis confidential'), 'Synthetic Alice.js', 12, 'Synthetic Alice')
capture('rejection', { note: 'Synthetic Alice confidential' })
assert.doesNotMatch(JSON.stringify(confidential), /Synthetic Alice|diagnosis|confidential/)
assert.equal((confidential[0] as {rute:string}).rute, '/emr')
assert.doesNotMatch(readFileSync('src/components/ui/FeatureErrorBoundary.tsx', 'utf8'), /console\.error|error\.message/, 'technical error UI and console must not echo arbitrary exception text')
let route = '/body-exposure/canonical?body=private-synthetic'
const routes: unknown[] = []
const tagged = buatPelapor((v) => routes.push(v), () => route)
tagged('error', new Error('synthetic private text'))
route = '/clinical-hub/patient-synthetic'
tagged('error', new Error('synthetic private text'))
assert.deepEqual(routes.map((x) => (x as { rute: string }).rute), ['/body', '/clinical'])
assert.doesNotMatch(JSON.stringify(routes), /private|patient-synthetic/)
const hostileCapture = buatPelapor(() => {}, () => { throw new Error('secret route input') })
assert.doesNotThrow(() => hostileCapture('error', new Proxy({}, { getPrototypeOf() { throw new Error('secret') } })))
for (const file of ['src/components/layout/ErrorBoundary.tsx', 'src/components/common/ErrorBoundary.tsx']) {
  const source = readFileSync(file, 'utf8')
  assert.doesNotMatch(source, /console\.error|error\.message|Your data is safe|telemetry remains uncompromised/, file)
}
// Check the actual installed event-to-fetch adapter, not only the pure formatter.
const saved = Object.fromEntries(['window', 'location', 'fetch'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
const listeners = new Map<string, (event: any) => void>()
const requests: Array<{ url: string; init: RequestInit }> = []
try {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    addEventListener: (kind: string, handler: (event: any) => void) => listeners.set(kind, handler),
  } })
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { hash: '#/clinical-hub/synthetic-private?patient=synthetic-private' } })
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: (url: string, init: RequestInit) => {
    requests.push({ url, init }); return Promise.resolve(new Response(null, { status: 204 }))
  } })
  pasangPelaporGalat('https://synthetic.invalid', '1.2.3')
  listeners.get('error')?.({ error: new TypeError('synthetic-private'), filename: 'synthetic-private.js', lineno: 4 })
  listeners.get('unhandledrejection')?.({ reason: { input: 'synthetic-private' } })
  assert.equal(requests.length, 2, 'both real event handlers must report')
  for (const request of requests) {
    assert.equal(request.url, 'https://synthetic.invalid/api/client-errors')
    assert.equal(request.init.credentials, 'omit')
    assert.equal(request.init.referrerPolicy, 'no-referrer')
    assert.doesNotMatch(String(request.init.body), /synthetic-private/)
    assert.equal(JSON.parse(String(request.init.body)).rute, '/clinical')
    assert.deepEqual(request.init.headers, { 'content-type': 'application/json' })
  }
} finally {
  for (const [key, descriptor] of Object.entries(saved)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  }
}
console.log('lapor-galat-klien: lulus')
