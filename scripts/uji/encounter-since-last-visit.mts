// "Since last visit": the clinician-side comparison between the last closed
// encounter and today's draft. Synthetic fixtures only; no real patient data.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compareWithLastVisit, lastClosed } from '../../src/domains/clinical-operations/model/encounterSinceLastVisit.ts'

const prev = {
  closedAt: '2026-11-01T10:00:00.000Z',
  anamnesis: { keluhanUtama: 'Batuk 2 minggu' },
  problems: [{ title: 'Batuk kronik' }, { title: 'Hipertensi' }],
  primaryDiagnosis: { code: 'R05', title: 'Cough' },
  plan: [
    { text: 'Rontgen toraks', status: 'diverifikasi' },
    { text: 'Amlodipin 5 mg', status: 'diverifikasi' },
    { text: 'Usulan yang ditolak', status: 'ditolak' },
  ],
}
const now = {
  anamnesis: { keluhanUtama: '  batuk   2 minggu ' },
  problems: [{ title: 'hipertensi' }, { title: 'Dispepsia' }],
  primaryDiagnosis: { code: 'I10', title: 'Essential hypertension' },
  plan: [
    { text: 'Amlodipin 5 mg', status: 'diverifikasi' },
    { text: 'Omeprazol', status: 'usulan' },
  ],
}
const vitals = [
  { takenAt: '2026-10-30T09:00:00.000Z', systolic: 170, diastolic: 100, heartRate: 90, respRate: 18, tempC: 37.2, spo2: 97 },
  { takenAt: '2026-11-01T09:30:00.000Z', systolic: 160, diastolic: 96, heartRate: 88, respRate: 18, tempC: 37.4, spo2: 97, glucose: 130 },
  { takenAt: '2026-12-01T09:00:00.000Z', systolic: 150, diastolic: 95, heartRate: 80, respRate: 16, tempC: 36.9, spo2: 98 },
  { takenAt: '2026-12-10T09:00:00.000Z', systolic: 138, diastolic: 88, heartRate: 76, respRate: 16, tempC: 36.8, spo2: 98 },
  { takenAt: 'not a date', systolic: 1, diastolic: 1, heartRate: 1, respRate: 1, tempC: 1, spo2: 1 },
]

const d = compareWithLastVisit(prev, now, vitals)
assert.equal(d.chiefComplaint.changed, false, 'whitespace and case alone are not a change of complaint')
assert.deepEqual(d.problems.added, ['Dispepsia'])
assert.deepEqual(d.problems.dropped, ['Batuk kronik'])
assert.deepEqual(d.problems.continued, ['hipertensi'])
assert.equal(d.diagnosis.kind, 'changed')
assert.deepEqual(d.verifiedPlan.added, [], 'a proposed item is not a verified plan')
assert.deepEqual(d.verifiedPlan.dropped, ['Rontgen toraks'])
assert.deepEqual(d.verifiedPlan.continued, ['Amlodipin 5 mg'])
assert.equal(d.vitalsIncomplete, false)
const sbp = d.vitals.find((v) => v.key === 'systolic')!
assert.equal(sbp.before, 160, 'the reading closest before the visit closed is the baseline')
assert.equal(sbp.after, 138, 'the newest reading after the visit is the comparison')
assert.equal(sbp.delta, -22)
assert.equal(d.vitals.find((v) => v.key === 'tempC')!.delta, -0.6, 'decimal deltas are rounded, not floating-point noise')
assert.equal(d.vitals.some((v) => v.key === 'glucose'), false, 'a vital missing on one side is not compared')

// No closing time, or no reading on one side: the comparison is withheld, never guessed.
assert.equal(compareWithLastVisit({ ...prev, closedAt: undefined }, now, vitals).vitalsIncomplete, true)
assert.equal(compareWithLastVisit(prev, now, vitals.slice(0, 2)).vitals.length, 0)
assert.equal(compareWithLastVisit(prev, now, []).vitalsIncomplete, true)

// Diagnosis cases.
assert.deepEqual(compareWithLastVisit({}, { primaryDiagnosis: { code: 'J20', title: 'Bronchitis' } }).diagnosis, { kind: 'added', code: 'J20', title: 'Bronchitis' })
assert.equal(compareWithLastVisit({ primaryDiagnosis: { code: 'J20', title: 'Bronchitis' } }, {}).diagnosis.kind, 'removed')
assert.equal(compareWithLastVisit({ primaryDiagnosis: { code: 'j20', title: 'x' } }, { primaryDiagnosis: { code: 'J20', title: 'y' } }).diagnosis.kind, 'same')
assert.equal(compareWithLastVisit({}, {}).diagnosis.kind, 'none')
assert.equal(compareWithLastVisit({ anamnesis: { keluhanUtama: 'A' } }, { anamnesis: { keluhanUtama: 'B' } }).chiefComplaint.changed, true)

// The last closed encounter is chosen by closing time, ignoring invalid dates.
const enc = [{ closedAt: '2026-01-01T00:00:00Z', id: 'a' }, { closedAt: '2026-06-01T00:00:00Z', id: 'b' }, { closedAt: 'bad', id: 'c' }]
assert.equal(lastClosed(enc)?.id, 'b')
assert.equal(lastClosed([{ closedAt: 'bad' }]), undefined)

// Local-only and descriptive: the model makes no network call, uses no AI, labels nothing.
const model = readFileSync('src/domains/clinical-operations/model/encounterSinceLastVisit.ts', 'utf8')
assert.doesNotMatch(model, /\bfetch\(|import\(|XMLHttpRequest|openrouter|anthropic|openai/i, 'comparison must stay local')
assert.doesNotMatch(model, /'(normal|abnormal|high|low|critical)'/i, 'comparison must not label values')
const ui = readFileSync('src/components/clinical/KunjunganEmr.tsx', 'utf8')
assert.match(ui, /<SinceLastVisitPanel encounters=\{daftar\} current=\{record\} vitals=\{state\.vitals\[pid\] \?\? \[\]\} \/>/, 'panel must render inside the encounter section')
assert.doesNotMatch(readFileSync('src/components/clinical/SinceLastVisitPanel.tsx', 'utf8'), /\bapi\.|fetch\(/, 'panel must not send the record anywhere')

console.log('encounter-since-last-visit: problems, diagnosis, verified plan and vitals compared locally; withheld when a side is missing; no labels')
