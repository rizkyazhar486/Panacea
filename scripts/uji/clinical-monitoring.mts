// Gerbang layar pemantauan: tidak ada angka yang diandaikan, batasnya sama dengan server, dan "mati" tidak pernah tampil sebagai aman.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ALERTNESS, EMPTY_OBSERVATION, EMPTY_PLAN, MEASURES, NUMBERS, everyText, measureLabel, monitoringWarning, parseMonitoring, readObservationDraft, readPlanDraft, readingText, savedText } from '../../src/domains/clinical-monitoring/model/monitoring.ts'
import { CONSCIOUSNESS, MEASUREMENTS, NUMERIC, assess, notEligible, readObservation } from '../../server/src/modules/clinicalSafety/domain/surveillance.ts'
import { observe, planView, staffObservation, startPlan } from '../../server/src/modules/clinicalSafety/service/surveillanceService.ts'
import type { SurveillanceContext } from '../../server/src/modules/clinicalSafety/service/surveillanceService.ts'

const NOW = new Date('2026-12-25T08:00:00.000Z'), ASKED = [...MEASUREMENTS]
// 1. Selaras dengan server.
assert.deepEqual(MEASURES.map((m) => m.key), [...MEASUREMENTS]); assert.deepEqual(ALERTNESS.map((a) => a.id), [...CONSCIOUSNESS])
for (const n of NUMBERS) assert.deepEqual([n.min, n.max], [...NUMERIC[n.key]])

// 2. Mulai kosong, dan kosong bukan nol atau normal.
assert.ok(Object.values(EMPTY_OBSERVATION).every((v) => v === ''))
const kosong = readObservationDraft(EMPTY_OBSERVATION, ASKED, NOW); assert.equal(kosong.body, null); assert.deepEqual(kosong.missing, ASKED)
assert.equal(readObservationDraft({ ...EMPTY_OBSERVATION, diastolic: '80' }, ASKED, NOW).body, null, 'diastolik saja tidak bisa disimpan')
const sebagian = readObservationDraft({ ...EMPTY_OBSERVATION, spo2: '88' }, ASKED, NOW)
assert.deepEqual(sebagian.body, { spo2: 88, takenAt: NOW.toISOString() }); assert.equal(sebagian.missing.length, 6)
for (const [k, v] of [['spo2', '980'], ['tempC', '368'], ['heartRate', 'abc'], ['respRate', '0'], ['systolic', '-120'], ['diastolic', '90'], ['takenAt', '2027-01-01T00:00']] as const) {
  const r = readObservationDraft({ ...EMPTY_OBSERVATION, spo2: k === 'spo2' ? '' : '97', [k]: v }, ASKED, NOW); assert.equal(r.body, null, k); assert.deepEqual(r.invalid, [k])
}
const LENGKAP = { ...EMPTY_OBSERVATION, respRate: '16', spo2: '98', systolic: '120', diastolic: '80', heartRate: '72', tempC: '36,8', onOxygen: 'no', consciousness: 'alert' }
const penuh = readObservationDraft(LENGKAP, ASKED, NOW); assert.deepEqual(penuh.missing, []); assert.deepEqual(readObservation(penuh.body, NOW).invalid, []); assert.equal(penuh.body!.tempC, 36.8)

// 3. Rencana: tidak ada nilai bawaan, dan isian lengkap diterima server apa adanya.
assert.equal(EMPTY_PLAN.measurements.length, 0); assert.equal(readPlanDraft(EMPTY_PLAN, 'p', NOW).problems.length, 5)
const RENCANA = { ...EMPTY_PLAN, reason: 'Day 2 after surgery', basis: 'Agreed at discharge', every: '4', unit: 'hours' as const, until: '2026-12-28T08:00', measurements: ASKED, aged16OrOver: 'yes' as const, pregnant: 'no' as const, hypercapnicOxygenTarget: 'no' as const, respondWithin: '30', risesBy: '2', limits: { spo2: { min: '94', max: '' }, tempC: { min: '', max: '' } } }
const mem = <T extends { id: string }>() => { const m = new Map<string, T>(); return { all: () => [...m.values()], get: (id: string) => m.get(id), put: (x: T) => { m.set(x.id, x) } } }
let n = 0; const simpanan: any[] = []
const k = { events: mem(), referrals: mem(), results: mem(), plans: mem(), now: () => NOW, newId: (p: string) => `${p}-${++n}`, careTeamClinicians: () => ['d'], readings: () => simpanan } as unknown as SurveillanceContext
const dokter = { actorId: 'd', tenantId: 'praktik', role: 'clinician', authorizedClinician: true, patientIds: ['p'] } as never
const jadi = startPlan(k, dokter, readPlanDraft(RENCANA, 'p', NOW).body!); assert.ok(jadi.ok, JSON.stringify(jadi))
assert.equal(jadi.value.everyMinutes, 240); assert.deepEqual(jadi.value.limits, { spo2: { min: 94 } }); assert.equal(jadi.value.respondWithinMinutes, 30); assert.equal(jadi.value.acceptPatientReadings, false)
for (const [x, kata] of [[{ every: '4', unit: '' }, /How often/], [{ every: '2', unit: 'minutes' }, /How often/], [{ until: '2027-06-01T00:00' }, /90 days/], [{ limits: { spo2: { min: '99', max: '90' } } }, /Limits for SpO/], [{ risesBy: '0' }, /Score rise/]] as const) {
  const r = readPlanDraft({ ...RENCANA, ...x } as typeof RENCANA, 'p', NOW); assert.equal(r.body, null); assert.match(r.problems.join(), kata)
}

// 4. Bolak-balik: yang disimpan perawat terbaca lagi di layar, termasuk apa yang tidak diukur.
const s = staffObservation(k, dokter, jadi.value.id, { id: 'o1', ...sebagian.body }); assert.ok(s.ok); assert.equal(s.value.vital.sebagian, true); simpanan.push(s.value.vital)
const lengkap = staffObservation(k, dokter, jadi.value.id, { id: 'o2', ...penuh.body }); assert.ok(lengkap.ok); assert.equal(lengkap.value.vital.sebagian, undefined); assert.equal(lengkap.value.vital.diastolic, 80)
const hasil = observe(k, 'p', s.value.vital, { id: 'd', clinical: true })!
const layar = parseMonitoring(JSON.parse(JSON.stringify({ on: true, watching: true, plans: [planView(k, k.plans.all()[0]!)] })))!
assert.equal(layar.plans[0]!.recent.length, 1); const teks = readingText(layar.plans[0]!.recent[0]!)
assert.match(teks, /SpO₂ 88%/); assert.match(teks, /Not measured: Breathing rate, Systolic, Pulse, Temperature, Oxygen use, Alertness/); assert.doesNotMatch(teks, /undefined|NaN|normal/i)

// 5. Jawaban server dibacakan tanpa menenangkan.
const simpan = savedText({ assessment: hasil.assessment, countsAsMonitoring: hasil.countsAsMonitoring, eventId: 'x' })!
assert.equal(simpan.tone, 'alert'); assert.match(simpan.lines.join(' '), /urgent review.*did not complete the planned reading/s)
const aman = savedText({ assessment: assess(jadi.value, readObservation(penuh.body, NOW), null), countsAsMonitoring: true, eventId: null })!
assert.equal(aman.tone, 'info'); assert.match(aman.lines.join(' '), /does not mean the patient is safe.*NEWS2 score: 0/s)
const parah = savedText({ assessment: assess(jadi.value, readObservation({ ...penuh.body, respRate: 30, spo2: 85, heartRate: 140 }, NOW), null), countsAsMonitoring: true, eventId: 'x' })!; assert.match(parah.lines[0]!, /^Emergency level/)
for (const e of [{ aged16OrOver: 'no', pregnant: 'yes', hypercapnicOxygenTarget: 'yes' }, { aged16OrOver: 'unknown', pregnant: 'unknown', hypercapnicOxygenTarget: 'unknown' }] as const) {
  const t = savedText({ assessment: assess({ ...jadi.value, eligibility: e }, readObservation(penuh.body, NOW), null), countsAsMonitoring: true, eventId: null })!.lines.join(' ')
  assert.equal(notEligible(e).length, 3); assert.doesNotMatch(t, /A measurement|score: \d/, 'tiap alasan server punya kalimatnya')
}

// 6. Mati, macet, atau tidak terbaca tidak pernah tampil sebagai tenang.
assert.match(monitoringWarning({ on: false, watching: false })!, /switched off/); assert.match(monitoringWarning({ on: true, watching: false })!, /stopped/); assert.equal(monitoringWarning({ on: true, watching: true }), null)
for (const x of [null, {}, { on: true, plans: [] }, { on: true, watching: true, plans: [{}] }, { on: true, watching: true }]) assert.equal(parseMonitoring(x), null)
assert.equal(savedText({}), null); assert.equal(everyText(240), 'Every 4 hours'); assert.equal(everyText(1440), 'Every day'); assert.equal(everyText(90), 'Every 90 minutes'); assert.equal(measureLabel('x'), 'A measurement')
const panel = readFileSync('src/domains/clinical-monitoring/ui/MonitoringPanel.tsx', 'utf8')
assert.match(panel, /do not assume nothing is late/); assert.match(readFileSync('src/pages/dashboard/Dashboard.tsx', 'utf8'), /<MonitoringPanel key=\{p\.id\}/, 'isian tidak terbawa ke pasien lain')
console.log('clinical-monitoring: empty forms, server parity, partial readings named, off and stale states; passed')
