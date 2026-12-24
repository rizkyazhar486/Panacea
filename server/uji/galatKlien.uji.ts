// Galat klien: disamarkan, didedup, dibatasi; endpoint pemilik saja yang melihat daftar.
import assert from 'node:assert/strict'
import { bersihkanGalatKlien, catatGalatKlien, ringkasanGalatKlien, daftarGalatKlien, aturUlangGalatKlien } from '../src/domains/observability/galatKlien.js'
aturUlangGalatKlien()
const g = bersihkanGalatKlien({ jenis: 'error', pesan: 'Cannot read x of budi@rs.id token eyJhbGciOiJIUzI1NiJ9abcdefghijklmnop pasien 1234567 https://x.id/a?b=1', berkas: 'https://app.id/assets/Body-abc.js?v=2', baris: 12, rute: '/emr/pasien/ABCDEFGHIJKLMNOPQRST?nik=3171', fitur: 'Genome', versi: '1.2.3<x>' })!
for (const bocor of ['budi@rs.id', 'eyJhbGci', '1234567', 'https://', 'ABCDEFGHIJKLMNOPQRST', 'nik', '3171', '<x>']) assert.ok(!JSON.stringify(g).includes(bocor), `bocor: ${bocor}`)
assert.equal(g.berkas, ''); assert.equal(g.rute, '/emr'); assert.equal(g.pesan, 'Unknown')
assert.equal(bersihkanGalatKlien({ jenis: 'lain', pesan: 'x' }), null, 'jenis tak dikenal ditolak'); assert.equal(bersihkanGalatKlien('teks'), null)
const log: string[] = []
catatGalatKlien(g, (b) => log.push(b)); catatGalatKlien(g, (b) => log.push(b))
assert.equal(log.length, 1, 'galat identik dicatat sekali'); assert.deepEqual(ringkasanGalatKlien(), { total: 2, unik: 1 }); assert.equal(daftarGalatKlien()[0].jumlah, 2)

const konteksLain = { ...g, rute: '/owner', fitur: 'Owner' }
catatGalatKlien(konteksLain, (b) => log.push(b))
assert.equal(log.length, 2, 'route atau fitur berbeda harus menghasilkan insiden unik')
assert.deepEqual(ringkasanGalatKlien(), { total: 3, unik: 2 })

catatGalatKlien(g, (b) => log.push(b))
assert.equal(log.length, 2, 'konteks yang sama tetap didedup')
assert.equal(daftarGalatKlien().find((item) => item.rute === g.rute)?.jumlah, 3)
const privateInput = { ...g, pesan:'Synthetic Alice confidential diagnosis', berkas:'Synthetic Alice.js', rute:'/emr/Synthetic Alice', fitur:'Synthetic Alice', versi:'Synthetic Alice' }
const safe = bersihkanGalatKlien(privateInput)!
assert.doesNotMatch(JSON.stringify(safe), /Synthetic Alice|confidential|diagnosis/)
catatGalatKlien(privateInput, (b)=>log.push(b))
assert.doesNotMatch(JSON.stringify(log), /Synthetic Alice|confidential|diagnosis/)
assert.doesNotMatch(JSON.stringify(daftarGalatKlien()), /Synthetic Alice|confidential|diagnosis/)
assert.equal(bersihkanGalatKlien({...g, rute:'/body-exposure/canonical?body=patient-synthetic'})?.rute, '/body')
assert.equal(bersihkanGalatKlien({...g, rute:'/clinical-hub/patient-synthetic'})?.rute, '/clinical')
console.log('galatKlien: lulus')

// Exercise the actual anonymous telemetry intake, owner-only view, and log sink.
// Synthetic identity only, isolated temporary file mode; no clinical data/provider.
const { startIsolatedServer } = await import('./support/isolatedServer.ts')
const ownerEmail = 'diagnostics-owner@localhost.test'
const running = await startIsolatedServer('diagnostics-privacy', ownerEmail, { captureLogs: true })
try {
  const { call, logs } = running
  const marker = 'Synthetic Private Diagnosis Marker'
  const input = {
    jenis: 'error', pesan: marker, berkas: marker + '.js',
    baris: 12, rute: '/clinical-hub/' + marker, fitur: marker, versi: marker,
  }
  assert.equal((await call('POST', '/api/client-errors', undefined, input)).status, 204)
  assert.equal((await call('GET', '/api/owner/client-errors')).status, 401)
  const owner = await call('POST', '/api/auth/dev-login', undefined, { email: ownerEmail, role: 'pasien', name: 'Synthetic Owner' })
  const other = await call('POST', '/api/auth/dev-login', undefined, { email: 'diagnostics-other@localhost.test', role: 'pasien', name: 'Synthetic Other' })
  assert.equal(owner.status, 200)
  assert.equal(other.status, 200)
  assert.equal((await call('GET', '/api/owner/client-errors', other.body.token)).status, 403)
  const view = await call('GET', '/api/owner/client-errors', owner.body.token)
  assert.equal(view.status, 200)
  assert.equal(view.body.ringkasan.total, 1, 'report accepted, not silently dropped')
  assert.ok(logs().includes('galat_klien'), 'real server log sink must have received the accepted diagnostic')
  assert.ok(!JSON.stringify(view.body).includes(marker) && !logs().includes(marker), 'raw diagnostic input must be absent from both owner view and server log')
  assert.equal(view.body.galat[0].rute, '/clinical')
  assert.equal(view.body.galat[0].pesan, 'Unknown')
  assert.equal((await call('GET', '/api/health')).status, 200)
  console.log('galatKlien HTTP privacy: accepted diagnostic, owner-only summary, no raw text, server healthy')
} finally {
  await running.stop()
}
