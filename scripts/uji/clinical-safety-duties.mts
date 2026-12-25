// Panel kewajiban keselamatan: pembacaan kontrak gagal tertutup dan isian penutupan tidak pernah diisikan otomatis.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DISPOSITION_QUESTIONS, EMPTY_CLOSE_FORM, LEVEL_LABEL, OUTCOMES, buildCloseBody, parseDuties, parseSafetyEvents, reasonLabel, safetyErrorText } from '../../src/domains/clinical-safety/model/safetyDuties.ts'

const duty = (o = {}) => ({ kind: 'referral', id: 'ref-1', reason: 'referral-open', blocking: false, label: 'Consult', status: 'requested', ownerId: null, dueAt: null, overdue: false, ...o })
const event = (o = {}) => ({ id: 's1', status: 'open', level: 3, findings: 'f', requiredResponse: 'r', raisedBy: 'd1', source: 'clinician', owner: { id: 'd1' }, due: null, overdue: false, missing: ['due'], dismissal: null, ...o })

assert.deepEqual(parseDuties({ obligations: [], clinicians: [] }), { duties: [], clinicians: [] })
assert.equal(parseDuties({ obligations: [duty()], clinicians: [{ id: 'd1', name: null }] })?.clinicians[0].name, 'Clinician')
for (const rusak of [null, {}, { obligations: [] }, { obligations: [duty(), duty({ blocking: 'yes' })], clinicians: [] }, { obligations: [duty({ id: '' })], clinicians: [] }]) assert.equal(parseDuties(rusak), null, 'bentuk rusak bukan daftar kosong')
assert.equal(parseSafetyEvents({ events: [event()] })?.[0].ownerId, 'd1')
for (const rusak of [null, {}, { events: [event({ level: 9 })] }, { events: [event({ findings: undefined })] }]) assert.equal(parseSafetyEvents(rusak), null)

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
console.log('clinical-safety-duties: kontrak dibaca gagal tertutup, isian penutupan lengkap, label selaras dengan server')
