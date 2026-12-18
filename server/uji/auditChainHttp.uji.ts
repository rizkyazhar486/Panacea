// Jejak audit tamper-evident (XVIII): setiap butir disegel HMAC berantai. Mengubah, menghapus atau menyisipkan
// butir di tengah terdeteksi; orang yang hanya bisa menulis basis data tidak bisa menyegel ulang tanpa kunci.
// Unit + HTTP nyata (mode berkas terisolasi, identitas sintetis).
import assert from 'node:assert/strict'
import { kunciRantaiAudit, segelAudit, verifikasiRantaiAudit, type ButirAudit } from '../src/domains/observability/rantaiAudit.js'
import { startIsolatedServer } from './support/isolatedServer.ts'

// ── Unit ───────────────────────────────────────────────────────────────────────────────────────────
{
  assert.equal(kunciRantaiAudit({}), null, 'no key material, no seal')
  const k = kunciRantaiAudit({ JWT_SECRET: 'a'.repeat(64) })!
  const k2 = kunciRantaiAudit({ AUDIT_CHAIN_KEY: 'separate-key-material', JWT_SECRET: 'a'.repeat(64) })!
  assert.notEqual(k.kid, k2.kid, 'AUDIT_CHAIN_KEY takes precedence')
  const bangun = (n: number, kunci = k) => {
    const daftar: ButirAudit[] = []
    for (let i = 0; i < n; i++) {
      const b: ButirAudit = { id: `a${i}`, at: `2026-01-01T00:00:0${i}Z`, userId: 'u1', userEmail: 'synthetic@localhost.test', action: `act.${i}`, target: `t${i}` }
      daftar.unshift({ ...b, ...segelAudit(b, daftar[0]?.h, kunci) })
    }
    return daftar
  }
  const asli = bangun(5)
  const ok = verifikasiRantaiAudit(asli, k)
  assert.deepEqual({ ok: ok.ok, diperiksa: ok.diperiksa, tanpaSegel: ok.tanpaSegel, kunciLama: ok.kunciLama }, { ok: true, diperiksa: 5, tanpaSegel: 0, kunciLama: 0 })
  assert.equal(ok.kepala, asli[0]!.h)
  const ubah = structuredClone(asli); ubah[2]!.action = 'act.forged'
  assert.deepEqual([verifikasiRantaiAudit(ubah, k).ok, verifikasiRantaiAudit(ubah, k).alasan, verifikasiRantaiAudit(ubah, k).rusakPada], [false, 'hash_mismatch', 2], 'an edited entry is detected')
  const hapus = structuredClone(asli); hapus.splice(2, 1)
  assert.equal(verifikasiRantaiAudit(hapus, k).alasan, 'link_broken', 'a deleted middle entry is detected')
  const sisip = structuredClone(asli); sisip.splice(2, 0, { ...asli[2]!, id: 'x', h: 'f'.repeat(64) })
  assert.equal(verifikasiRantaiAudit(sisip, k).ok, false, 'an inserted entry is detected')
  // Penyerang dengan akses tulis tapi tanpa kunci: menyegel ulang dengan kunci lain tidak lolos sebagai kunci aktif.
  const palsu = bangun(5, kunciRantaiAudit({ JWT_SECRET: 'attacker-guess' })!)
  const r = verifikasiRantaiAudit(palsu, k)
  assert.equal(r.kunciLama, 5, 'entries sealed by an unknown key are never counted as verified')
  assert.equal(r.diperiksa - r.kunciLama, 0)
  const tanpa = [...asli, { id: 'legacy', at: '2025-01-01T00:00:00Z', userId: 'u0', action: 'old' }]
  assert.deepEqual([verifikasiRantaiAudit(tanpa, k).ok, verifikasiRantaiAudit(tanpa, k).tanpaSegel], [true, 1], 'legacy unsealed entries are counted, not verified')
  const sisipPolos = structuredClone(asli); sisipPolos.splice(1, 0, { id: 'plain', at: 'x', userId: 'u9', action: 'inject' })
  assert.equal(verifikasiRantaiAudit(sisipPolos, k).alasan, 'unsealed_after_chain', 'an unsealed entry inside the chain is detected')
  assert.ok(!JSON.stringify(ok).includes('synthetic@localhost.test') && !JSON.stringify(ok).includes('act.'), 'the result carries no entry content')
}

// ── HTTP ───────────────────────────────────────────────────────────────────────────────────────────
const ownerEmail = 'audit-chain-owner@localhost.test'
const running = await startIsolatedServer('audit-chain', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => { const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email }); assert.equal(r.status, 200); return r.body as { token: string; user: { id: string } } }
  const owner = await login(ownerEmail, 'pasien')
  const doc = await login('audit-chain-doc@localhost.test', 'dokter')
  const patient = await login('audit-chain-pt@localhost.test', 'pasien')
  for (let i = 0; i < 3; i++) assert.equal((await call('POST', `/api/doctors/${doc.user.id}/verify`, owner.token, { status: i % 2 ? 'pending' : 'verified' })).status, 200)
  assert.equal((await call('GET', '/api/audit/verify', patient.token)).status, 403, 'only the owner verifies')
  assert.equal((await call('GET', '/api/audit/verify', doc.token)).status, 403)
  const v = await call('GET', '/api/audit/verify', owner.token)
  assert.equal(v.status, 200); assert.equal(v.body.ok, true); assert.ok(v.body.diperiksa >= 3)
  const entries = (await call('GET', '/api/audit', owner.token)).body.entries as ButirAudit[]
  assert.ok(entries.every((e) => typeof e.h === 'string' && e.h.length === 64), 'every new entry is sealed')

  // Ubah satu butir langsung di berkas data (seolah oleh orang dengan akses basis data), lalu mulai ulang.
  await running.restart((data) => { const a = data.audit as ButirAudit[]; a[2]!.action = a[2]!.action + '.forged' })
  const rusak = await call('GET', '/api/audit/verify', owner.token)
  assert.equal(rusak.body.ok, false, 'tampering is detected after restart')
  assert.equal(rusak.body.alasan, 'hash_mismatch')
  // Hapus butir di tengah.
  await running.restart((data) => { const a = data.audit as ButirAudit[]; const f = a.find((e) => e.action.endsWith('.forged'))!; f.action = f.action.replace('.forged', ''); if (a.length < 4) throw new Error('fixture too short'); a.splice(1, 1) })
  const hapus = await call('GET', '/api/audit/verify', owner.token)
  assert.equal(hapus.body.ok, false); assert.equal(hapus.body.alasan, 'link_broken', 'a deleted entry is detected')
  console.log('auditChainHttp: entries sealed in a keyed chain; edit, delete and insert detected; owner-only; result carries no content; passed')
} finally { await running.stop() }
