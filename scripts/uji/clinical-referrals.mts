// Gerbang layar rujukan dan hasil kritis: setiap langkah yang ditawarkan diterima server apa adanya, tidak ada isian yang diandaikan,
// dan yang tidak terbaca tidak pernah tampil sebagai "tidak ada". Data sintetis.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ABILITIES, CONSENTS, KINDS, NEW_FIELDS, REFERRAL_STATUSES, STEPS, URGENCIES, buildReferral, buildStep, fieldsFor, isFinished, isHighRisk, lacksCapacity, parseReferrals, referralErrorText, statusText, stepsFor, type Draft, type Referral, type ReferralStatus } from '../../src/domains/referrals/model/referral.ts'
import { isOpenCritical, bolehLangkah, buildAdvance, buildQueue, parseLabResults } from '../../src/domains/lab-results/index.ts'
import { REFERRAL_FINISHED, REFERRAL_STATUSES as SERVER_STATUSES, referralLifecycle } from '../../server/src/modules/labResults/domain/definitions.ts'
import { CAPACITY_ABILITIES, CONSENT_STATUSES, URGENCIES as SERVER_URGENCIES } from '../../server/src/modules/labResults/domain/referralEvidence.ts'
import { catatTindakanKritis, JENIS_RUJUKAN, buatRujukan, daftarHasil, daftarRujukan, majukanHasil, majukanRujukan, rujukanBerisiko, tandaiKritis, terimaHasil } from '../../server/src/modules/labResults/service/labResultsService.ts'
import type { Konteks } from '../../server/src/modules/labResults/service/labResultsService.ts'

// 1. Selaras dengan server: status, pilihan, tepi, dan peran.
assert.deepEqual([...REFERRAL_STATUSES], [...SERVER_STATUSES]); assert.deepEqual(KINDS.map((k) => k.id).sort(), [...JENIS_RUJUKAN].sort()); assert.deepEqual(URGENCIES.map((k) => k.id), [...SERVER_URGENCIES])
assert.deepEqual(CONSENTS.map((c) => c.id).sort(), [...CONSENT_STATUSES].sort()); assert.deepEqual(ABILITIES.map((a) => a.id), [...CAPACITY_ABILITIES])
for (const s of REFERRAL_STATUSES) {
  assert.deepEqual(STEPS[s].map((x) => x.to).sort(), [...referralLifecycle.edges[s]].sort(), `langkah dari ${s}`)
  for (const x of STEPS[s]) assert.deepEqual([...x.by].sort(), referralLifecycle.roles[x.to]!.filter((p) => p === 'clinician' || p === 'nurse').sort(), `peran ${x.to}`)
  assert.equal(isFinished(s), REFERRAL_FINISHED.includes(s))
}

// 2. Server nyata di memori.
const mem = <T extends { id: string }>() => { const m = new Map<string, T>(); return { all: () => [...m.values()], get: (id: string) => m.get(id), put: (x: T) => { m.set(x.id, x) } } }
let n = 0, t = Date.parse('2026-12-25T08:00:00Z')
const k = { hasil: mem(), rujukan: mem(), now: () => new Date((t += 1000)), newId: (p: string) => `${p}-${++n}` } as unknown as Konteks
const dokter = { actorId: 'd', tenantId: 'praktik', role: 'clinician', authorizedClinician: true, patientIds: ['p'] } as never
const perawat = { actorId: 'n', tenantId: 'praktik', role: 'nurse', patientIds: ['p'] } as never
const layar = (): Referral[] => parseReferrals(JSON.parse(JSON.stringify({ referrals: daftarRujukan(k, dokter, 'p') })))!
const satu = (id: string) => layar().find((r) => r.id === id)!
const isi = (fs: readonly { key: string; options?: readonly { id: string }[] }[], lain: Draft = {}): Draft => ({ ...Object.fromEntries(fs.map((f) => [f.key, f.options ? f.options[0]!.id : `isi ${f.key}`])), ...lain })

const kosong = buildReferral({}, 'p'); assert.equal(kosong.body, null); assert.equal(kosong.missing.length, NEW_FIELDS.length, 'semua pertanyaan mulai kosong dan wajib')
const buat = (lain: Draft) => { const b = buildReferral(isi(NEW_FIELDS, lain), 'p'); assert.ok(b.body); const r = buatRujukan(k, dokter, b.body); assert.ok(r.ok, JSON.stringify(r)); assert.equal(isHighRisk(satu(r.value.id)), rujukanBerisiko(r.value)); return r.value.id }
const maju = (id: string, to: ReferralStatus, lain: Draft = {}, siapa = dokter, hasil: { id: string; label: string }[] = []) => {
  const r = satu(id); assert.ok(stepsFor(r, siapa === dokter ? 'clinician' : 'nurse').some((s) => s.to === to), `${r.status} -> ${to} ditawarkan`)
  const fs = fieldsFor(r, to, hasil), wajib = fs.filter((f) => !f.optional)
  const tanpa = buildStep(r, to, {}, hasil); assert.deepEqual(tanpa.missing, wajib.map((f) => f.label)); assert.equal(tanpa.body === null, wajib.length > 0)
  const b = buildStep(r, to, isi(wajib, lain), hasil); assert.ok(b.body, b.missing.join()); const j = majukanRujukan(k, siapa, id, b.body as never)
  assert.ok(j.ok, `${r.status} -> ${to}: ${JSON.stringify(j)}`); assert.equal(satu(id).status, to); assert.doesNotMatch(statusText(satu(id)), /undefined|_/)
}

// 3. Transfer darurat: penerimaan dan serah terima bernama; persetujuan yang belum ada diminta sebelum pasien dipindahkan.
const darurat = buat({ urgency: 'emergency', transfer: 'yes', 'consent.status': 'pending' })
maju(darurat, 'accepted'); assert.match(satu(darurat).acceptance!.acceptedBy, /isi/)
maju(darurat, 'scheduled', {}, perawat)
assert.equal(stepsFor(satu(darurat), 'nurse').some((s) => s.to === 'completed'), false); assert.ok(fieldsFor(satu(darurat), 'completed').some((f) => f.key === 'consent.status'))
maju(darurat, 'completed'); assert.equal(satu(darurat).consent!.status, 'consented'); assert.match(satu(darurat).handover!.receivedBy, /isi/)
maju(darurat, 'result_returned', {}, perawat); maju(darurat, 'closed')

// 4. Rumah sakit menolak atau tidak tersedia: dialihkan, dan upaya lama tetap terlihat.
const alih = buat({ urgency: 'urgent', transfer: 'no' })
maju(alih, 'declined'); maju(alih, 'requested', { toFacility: 'RS Kedua' }); assert.equal(satu(alih).toFacility, 'RS Kedua'); assert.equal(satu(alih).attempts.length, 1); assert.equal(satu(alih).acceptance, null)
maju(alih, 'facility_unavailable', {}, perawat); maju(alih, 'closed_without_transfer'); assert.ok(satu(alih).plan)

// 5. Penolakan pasien: tanpa kapasitas bukan penolakan, dan penolakan lengkap diterima server.
const tolak = buat({ urgency: 'urgent', transfer: 'yes' }), r5 = satu(tolak), lengkap = isi(fieldsFor(r5, 'patient_refused'))
for (const a of ABILITIES) { const d = { ...lengkap, [`capacity.${a.id}`]: 'no' }; assert.ok(lacksCapacity(d)); assert.equal(buildStep(r5, 'patient_refused', d).body, null) }
maju(tolak, 'capacity_review', {}, perawat); maju(tolak, 'patient_refused'); assert.match(satu(tolak).refusal!.patientReasons, /isi/); assert.equal(isFinished('patient_refused'), false, 'penolakan bukan akhir kewajiban')
maju(tolak, 'requested'); maju(tolak, 'cancelled')

// 6. Rujukan biasa tetap ringan; rujukan lab harus menunjuk hasil yang tercatat.
const biasa = buat({ kind: 'lab', urgency: 'routine', transfer: 'no' })
maju(biasa, 'accepted'); maju(biasa, 'scheduled'); assert.ok(stepsFor(satu(biasa), 'clinician').some((s) => s.label === 'Visit done')); maju(biasa, 'completed')
assert.equal(buildStep(satu(biasa), 'result_returned', { resultId: 'lab-x' }, []).body, null, 'hasil yang tidak ada di daftar tidak bisa dipilih')
const lab = terimaHasil(k, dokter, { patientId: 'p', item: { name: 'Potassium', value: 6.9, unit: 'mmol/L', collectedAt: '2026-12-25' }, source: 'lab-intake' }); assert.ok(lab.ok)
maju(biasa, 'result_returned', {}, dokter, [{ id: lab.value.id, label: 'Potassium' }])

// 7. Hasil kritis: tampil paling atas, perawat tidak bisa menutupnya, dan tindakan dicatat terpisah dari penutupan.
terimaHasil(k, dokter, { patientId: 'p', item: { name: 'Sodium', value: 140, collectedAt: '2026-12-25' }, source: 'lab-intake' })
assert.ok(tandaiKritis(k, perawat, lab.value.id, { basis: 'Called by the laboratory' }).ok)
const antre = () => { const r = parseLabResults(JSON.parse(JSON.stringify({ results: daftarHasil(k, dokter) }))); assert.ok(r.ok); return buildQueue(r.records, k.now()) }
for (const to of ['pending_review', 'reviewed', 'communicated'] as const) { const b = buildAdvance(antre()[0]!, { channel: 'phone', note: 'Told the patient' }); assert.ok(b.ok); assert.equal(b.request.to, to); assert.equal(antre()[0]!.id, lab.value.id, 'kritis tetap di atas'); assert.ok(majukanHasil(k, dokter, lab.value.id, b.request).ok) }
const baris = antre()[0]!; assert.equal(baris.critical!.basis, 'Called by the laboratory')
assert.equal(bolehLangkah('perawat', 'closed', true), false); assert.equal(bolehLangkah('perawat', 'closed'), true); assert.equal(bolehLangkah('dokter', 'closed', true), true)
assert.deepEqual(buildAdvance(baris), { ok: false, reason: 'critical-action-required' }); assert.equal(isOpenCritical(baris), true)
assert.ok(catatTindakanKritis(k, dokter, baris.id, { note: 'Calcium given, sent to the emergency department' }).ok)
const ditindak = antre().find((x) => x.id === baris.id)!; assert.equal(ditindak.criticalAction!.note, 'Calcium given, sent to the emergency department'); assert.equal(ditindak.status, 'communicated', 'mencatat tindakan tidak menutup hasil')
assert.equal(isOpenCritical(ditindak), false); assert.notEqual(antre()[0]!.id, baris.id, 'kritis yang sudah ditindak tidak lagi mendahului yang menunggu')
const tutup = buildAdvance(ditindak); assert.ok(tutup.ok); assert.ok(majukanHasil(k, dokter, baris.id, tutup.request).ok)
const mentah = JSON.parse(JSON.stringify(daftarHasil(k, dokter)[0])); for (const rusak of [{}, 'x', { basis: '' }, null]) assert.equal(parseLabResults({ results: [{ ...mentah, critical: rusak }] }).ok, false, 'tanda kritis rusak tidak boleh hilang')
for (const rusak of [{}, 'x', { note: '' }, { note: 'x', at: 'kapan' }, null]) assert.equal(parseLabResults({ results: [{ ...mentah, criticalAction: rusak }] }).ok, false, 'tindakan rusak tidak boleh tampil sebagai belum ditindak')
maju(biasa, 'closed')

// 8. Yang tidak terbaca bukan "tidak ada".
const ref = JSON.parse(JSON.stringify(daftarRujukan(k, dokter)[0]))
assert.equal(parseReferrals({ referrals: [ref] })!.length, 1)
for (const x of [null, {}, [], { referrals: [{}] }, { referrals: [ref, { ...ref, status: 'baru' }] }, { referrals: [{ ...ref, urgency: 'soon' }] }, { referrals: [{ ...ref, handover: {} }] }, { referrals: [{ ...ref, refusals: [{}] }] }, { referrals: [{ ...ref, consent: null }] }]) assert.equal(parseReferrals(x), null)
assert.equal(referralErrorText('constructor'), 'The server did not accept this. Nothing was saved.')
const baca = (p: string) => readFileSync(p, 'utf8'), panel = baca('src/domains/referrals/ui/ReferralPanel.tsx')
assert.match(panel, /do not assume there are none/); assert.match(baca('src/pages/dashboard/Dashboard.tsx'), /<ReferralPanel key=\{`rujukan-\$\{p\.id\}`\}/, 'isian tidak terbawa ke pasien lain')
assert.match(baca('src/components/clinical/ResultForms.tsx'), /useState\(''\)/); assert.match(baca('src/components/clinical/StaffIntakeForm.tsx'), /ids\.length === 1 \? ids\[0\] : ''/, 'pasien tidak dipilihkan bila lebih dari satu')
console.log('clinical-referrals: server parity, every step accepted by the server, refusal needs capacity, critical results need an action; passed')
