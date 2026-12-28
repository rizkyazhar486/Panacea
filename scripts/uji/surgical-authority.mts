// Gerbang layar wewenang operasi: tidak ada centang keselamatan yang terisi sendiri, dan alasannya selaras dengan server.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { READINESS_ITEMS, RESOURCE_ITEMS, WHO_STAGES, authorityState, parseAuthorities, parseAuthorization, reasonText, resourcePayload, surgeryErrorText } from '../../src/domains/surgical-authority/model/surgicalAuthority.ts'
import { decideSurgery } from '../../server/src/modules/clinicalSafety/domain/actionPolicy.ts'
import type { SurgeryFacts } from '../../server/src/modules/clinicalSafety/domain/actionPolicy.ts'
import type { AuthorityStatus } from '../../server/src/modules/clinicalSafety/domain/clinicalAuthority.ts'

const mesin = readFileSync('server/src/modules/orchestration/workflowSurgeryPublishingEngine.ts', 'utf8')
const rute = readFileSync('server/src/modules/orchestration/httpRoutes.ts', 'utf8')
const hub = readFileSync('src/pages/clinical/ServiceOrchestrationHub.tsx', 'utf8')

// Butir WHO di layar persis yang diwajibkan server, per tahap.
for (const [tahap, s] of Object.entries(WHO_STAGES)) {
  const m = new RegExp(`${tahap}: \\[([^\\]]+)\\]`).exec(mesin.slice(mesin.indexOf('REQUIRED_ITEMS')))
  assert.ok(m, tahap); assert.deepEqual(s.items.map((i) => i.id), [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]), tahap)
}
for (const i of [...READINESS_ITEMS, ...RESOURCE_ITEMS]) assert.ok(rute.includes(`b.${i.id}`), `server membaca ${i.id}`)

// Yang tidak dicentang dikirim false; tidak ada pernyataan keselamatan bernilai true yang tertulis di layar.
assert.deepEqual(resourcePayload([]), { equipmentAvailable: false, sterileInstrumentsReady: false, postOpBedAvailable: false })
assert.equal(resourcePayload(['postOpBedAvailable']).postOpBedAvailable, true)
assert.doesNotMatch(hub, /(Privileged|Available|Ready|Complete|Cleared|Signed)\s*:\s*true\b/, 'layar tidak boleh menyatakan kesiapan atas nama orang')
assert.doesNotMatch(hub, /surgeonPrivileged|anesthesiologistPrivileged|itemsByStage/)

// Setiap alasan yang bisa dihasilkan server punya kalimat; kode asing tetap terlihat.
const st: AuthorityStatus[] = ['verified', 'not-recorded', 'outside-scope', 'expired', 'revoked']
const kode = new Set<string>()
for (const a of st) for (const ok of [true, false]) for (const priority of ['elective', 'emergency'] as const) for (const proposedByAiOnly of [true, false]) {
  const f: SurgeryFacts = { priority, proposedByAiOnly, surgeon: a, anesthesiologist: a, facility: a, resources: { equipment: ok, sterileInstruments: ok, postOpBed: ok } }
  const d = decideSurgery(f, { authority: true, resources: true }); d.reasons.forEach((r) => kode.add(r)); assert.ok(parseAuthorization(JSON.parse(JSON.stringify(d))))
}
assert.equal(kode.size, 17)
for (const k of kode) { assert.notEqual(reasonText(k), k, k); assert.doesNotMatch(reasonText(k), /[—_]/) }
assert.equal(reasonText('something-new'), 'something-new'); assert.equal(reasonText('constructor'), 'constructor'); assert.match(surgeryErrorText('toString'), /toString/)

// Jawaban server yang rusak tidak dibaca sebagai "tidak ada" atau "aman".
for (const x of [null, {}, { authorities: 'x' }, { authorities: [{ id: 'a' }] }]) assert.equal(parseAuthorities(x), null)
assert.deepEqual(parseAuthorities({ authorities: [] }), [])
for (const x of [undefined, {}, { decision: 'ALLOW', reasons: [1], enforced: true }, { decision: 'ALLOW', reasons: [] }]) assert.equal(parseAuthorization(x), null)
const t = Date.parse('2026-12-25T00:00:00Z')
assert.equal(authorityState({ revoked: null, expiresAt: '2026-12-25T00:00:00Z' }, t), 'Expired'); assert.equal(authorityState({ revoked: null, expiresAt: '2026-12-25T00:00:01Z' }, t), 'On record'); assert.equal(authorityState({ revoked: { reason: 'x' }, expiresAt: '2027-01-01' }, t), 'Revoked')
console.log('surgical-authority: tidak ada centang otomatis, butir WHO dan alasan selaras dengan server, jawaban rusak gagal tertutup')
