// D7: lembar tanda tangan klinisi terikat pada hasil ukur yang sebenarnya dan diterima server apa adanya.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { GAIT_CHECKLIST, GAIT_RESULTS, GAIT_REVIEW, GAIT_TERMS, gaitStatement } from '../../src/domains/human-review/gaitReview.ts'
import { createAttestation, gateFor } from '../../server/src/modules/humanReview/domain/attestation.ts'

const bukti = readFileSync('bodyexposure/qa_reports/gait_measurability.json')
assert.equal(GAIT_REVIEW.version, createHash('sha256').update(bukti).digest('hex').slice(0, 40), 'hasil ukur berubah: perbarui versi, dan tanda tangan lama menjadi tidak berlaku')

// Angka di layar = angka di laporan, tanpa baris yang hilang.
const bagian: Record<string, string> = { heelCalcaneus: 'tumit', ballMT1: 'kaki depan' }
type Ukur = { verdict: string; slide_rms_mm?: number; slide_max_mm?: number }
const laporan = (JSON.parse(bukti.toString()).fixtures as { body: string; clip: string; landmarks: Record<string, Ukur> }[])
  .flatMap((f) => Object.entries(f.landmarks).filter(([, v]) => v.verdict !== 'not_applicable').map(([k, v]) => ({ body: f.body, clip: f.clip, part: bagian[k], rmsMm: v.slide_rms_mm, maxMm: v.slide_max_mm })))
const urut = (x: readonly object[]) => x.map((r) => JSON.stringify(r)).sort()
assert.deepEqual(urut(GAIT_RESULTS), urut(laporan))
for (const r of GAIT_RESULTS) assert.ok(r.rmsMm <= GAIT_REVIEW.rmsLimitMm && r.maxMm <= GAIT_REVIEW.maxLimitMm)

const masukan = (decision: 'approve' | 'reject', checked = true) => ({
  featureId: GAIT_REVIEW.featureId, version: GAIT_REVIEW.version, decision, transcript: gaitStatement(decision), termsAccepted: true,
  reviewer: { name: 'Peninjau Sintetis', role: 'Dokter' }, credential: { type: 'STR', number: 'SINTETIS-0001' },
  checklist: GAIT_CHECKLIST.map((item) => ({ item, checked })),
})
const orang = { kind: 'human', userId: 'u1' } as const
const t = '2027-01-02T00:00:00.000Z'
const sah = createAttestation(masukan('approve'), orang, t, 'a1')
assert.ok(sah.ok)
assert.ok(GAIT_TERMS.every((k) => sah.value.transcript.includes(k)), 'ketentuan yang disetujui ikut tersimpan')
assert.equal(gateFor([sah.value], GAIT_REVIEW.featureId, GAIT_REVIEW.version).status, 'unlocked')
assert.equal(gateFor([sah.value], GAIT_REVIEW.featureId, 'f'.repeat(40)).status, 'locked', 'versi lain tidak ikut terbuka')
assert.equal(createAttestation(masukan('approve', false), orang, t, 'a2').ok, false, 'menyetujui butuh semua centang')
assert.ok(createAttestation(masukan('reject', false), orang, t, 'a3').ok)
assert.equal(createAttestation(masukan('approve'), { kind: 'ai-service', marker: 'x' }, t, 'a4').ok, false, 'AI tidak dapat menandatangani')
assert.equal(createAttestation(masukan('approve'), { kind: 'human' }, t, 'a5').ok, false, 'harus masuk akun')

// Halaman memakai teks dan versi dari sumber ini, dan tidak mengisi identitas siapa pun.
const layar = readFileSync('src/components/clinical/ClinicianSignature.tsx', 'utf8')
assert.match(layar, /gaitStatement\(/)
assert.match(layar, /useState\(''\)/)
assert.doesNotMatch(layar, /defaultValue|account\.(name|email)/)
assert.match(readFileSync('src/pages/HumanReview.tsx', 'utf8'), /ClinicianSignature/)
console.log('tanda-tangan-gerak: ok')
