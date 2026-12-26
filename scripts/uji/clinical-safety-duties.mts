// Panel kewajiban keselamatan: pembacaan kontrak gagal tertutup dan isian penutupan tidak pernah diisikan otomatis.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DISPOSITION_QUESTIONS, EMPTY_CLOSE_FORM, EMPTY_CONCERN, buildConcern, concernSavedText, concernStatusText, LEVEL_LABEL, OUTCOMES, buildCloseBody, parseDuties, parseSafetyEvents, reasonLabel, safetyErrorText } from '../../src/domains/clinical-safety/model/safetyDuties.ts'

const duty = (o = {}) => ({ kind: 'referral', id: 'ref-1', reason: 'referral-open', blocking: false, label: 'Consult', status: 'requested', ownerId: null, dueAt: null, overdue: false, ...o })
const event = (o = {}) => ({ id: 's1', patientId: 'p1', status: 'open', level: 3, findings: 'f', requiredResponse: 'r', raisedBy: 'd1', source: 'clinician', owner: { id: 'd1' }, due: null, overdue: false, missing: ['due'], dismissal: null, ...o })

assert.deepEqual(parseDuties({ obligations: [], clinicians: [] }), { duties: [], clinicians: [] })
assert.equal(parseDuties({ obligations: [duty()], clinicians: [{ id: 'd1', name: null }] })?.clinicians[0].name, 'Clinician')
for (const rusak of [null, {}, { obligations: [] }, { obligations: [duty(), duty({ blocking: 'yes' })], clinicians: [] }, { obligations: [duty({ id: '' })], clinicians: [] }]) assert.equal(parseDuties(rusak), null, 'bentuk rusak bukan daftar kosong')
assert.equal(parseSafetyEvents({ events: [event()] })?.[0].ownerId, 'd1')
for (const rusak of [null, {}, { events: [event({ level: 9 })] }, { events: [event({ patientId: '' })] }, { events: [event({ findings: undefined })] }]) assert.equal(parseSafetyEvents(rusak), null)

const tahan = { ...duty({ id: 's1', blocking: true }) }, bawa = duty()
assert.deepEqual(buildCloseBody([], EMPTY_CLOSE_FORM), { body: {}, missing: [] })
assert.deepEqual(buildCloseBody([tahan], EMPTY_CLOSE_FORM).missing, ['rationale', 'evidence', 'alternativePlan'])
assert.deepEqual(buildCloseBody([bawa], { ...EMPTY_CLOSE_FORM, followUp: '  ' }).missing, ['followUp', 'responsibleId'])
const penuh = buildCloseBody([tahan, bawa], { followUp: ' f ', responsibleId: 'd1', rationale: 'a', evidence: 'b', alternativePlan: 'c' })
assert.deepEqual(penuh, { missing: [], body: { carryForward: { ids: ['ref-1'], responsibleId: 'd1', followUp: 'f' }, override: { ids: ['s1'], rationale: 'a', evidence: 'b', alternativePlan: 'c' } } })

// Cermin kontrak server: pertanyaan, hasil dan alasan tidak boleh menyimpang diam-diam.
const baca = (p: string) => readFileSync(p, 'utf8')
const daftar = (src: string, nama: string) => [...src.match(new RegExp(`${nama} = \\[([^\\]]+)\\]`))![1].matchAll(/'([^']+)'/g)].map((m) => m[1])
assert.deepEqual(DISPOSITION_QUESTIONS.map((q) => q.id), daftar(baca('server/src/modules/clinicalSafety/domain/disposition.ts'), 'DISPOSITION_QUESTIONS'))
assert.deepEqual(OUTCOMES.map((o) => o.id), daftar(baca('server/src/modules/clinicalSafety/domain/safetyEvent.ts'), 'RESOLUTIONS'))
const alasan = [...baca('server/src/modules/clinicalSafety/domain/obligations.ts').match(/type ObligationReason =([\s\S]+?)\n\n/)![1].matchAll(/'([^']+)'/g)].map((m) => m[1])
assert.ok(alasan.length >= 14); for (const a of alasan) assert.notEqual(reasonLabel(a), 'Unresolved item', a)
assert.equal(LEVEL_LABEL.length, 5); assert.equal(safetyErrorText('constructor'), 'The server did not accept this. Nothing was changed.')

const kunjungan = baca('src/components/clinical/KunjunganEmr.tsx')
assert.match(kunjungan, /kewajiban !== null && penutupan\.missing\.length === 0/, 'daftar yang gagal dimuat tidak boleh dianggap kosong')
assert.match(baca('server/src/index.ts'), /kejadianKeselamatan: _kk/, 'kejadian keselamatan bocor lewat /api/clinical')
// Laporan perawat: tidak ada isian yang diandaikan, dan "terkirim" tidak pernah ditulis sebagai "ditangani".
assert.equal(EMPTY_CONCERN.patientId, ''); assert.ok(Object.values(EMPTY_CONCERN.answers).every((a) => a === 'unknown')); assert.equal(Object.keys(EMPTY_CONCERN.answers).length, 6)
const isiLapor = { ...EMPTY_CONCERN, patientId: 'p1', findings: ' pucat ', rationale: 'tadi pagi tidak', requiredResponse: 'periksa sekarang' }
assert.deepEqual(buildConcern(isiLapor), { patientId: 'p1', findings: 'pucat', rationale: 'tadi pagi tidak', requiredResponse: 'periksa sekarang', disposition: EMPTY_CONCERN.answers })
for (const k of ['patientId', 'findings', 'rationale', 'requiredResponse']) assert.equal(buildConcern({ ...isiLapor, [k]: k === 'patientId' ? '' : '  ' }), null, k)
for (const x of [null, {}, { alerted: '2' }, { alerted: -1 }, { alerted: 1.5 }, { alerted: 0 }]) { const h = concernSavedText(x); assert.equal(h.alert, true); assert.match(h.text, /Call a clinician yourself/) }
assert.equal(concernSavedText({ alerted: 1 }).alert, false); assert.match(concernSavedText({ alerted: 1 }).text, /1 clinician\. They may not have seen it/); assert.match(concernSavedText({ alerted: 2 }).text, /2 clinicians/)
const status = daftar(baca('server/src/modules/clinicalSafety/domain/safetyEvent.ts'), 'SAFETY_STATUSES').filter((s) => !['resolved', 'dismissal_confirmed'].includes(s))
for (const s of status) assert.notEqual(concernStatusText({ status: s, ownerId: null }), 'Status not known. Ask a clinician.', s)
assert.match(concernStatusText({ status: 'acknowledged', ownerId: 'd1' }), /No action is recorded yet/); assert.match(concernStatusText({ status: 'acknowledged', ownerId: null }), /no clinician has taken it on/); assert.equal(concernStatusText({ status: 'baru', ownerId: 'd1' }), 'Status not known. Ask a clinician.')
const panelStaf = baca('src/domains/clinical-safety/ui/StaffConcernPanel.tsx')
assert.match(panelStaf, /patients\.length === 1 \? patients\[0\] : ''/, 'pasien tidak dipilihkan bila lebih dari satu'); assert.match(panelStaf, /do not assume there are none/)
assert.match(baca('src/pages/clinical/LabResultReview.tsx'), /staff && backendEnabled && <StaffConcernPanel \/>/, 'panel hilang dari meja staf')
console.log('clinical-safety-duties: kontrak dibaca gagal tertutup, isian penutupan lengkap, label selaras dengan server')
