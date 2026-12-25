// Pemantauan perburukan: aturan murni, use-case, dan skenario penjaga A (lanjutan), E, H, I dari direktif Aegis
// 2026-12-23. Semua data sintetis. Lulus di sini BUKAN validasi klinis.
import assert from 'node:assert/strict'
import type { Actor } from '../src/modules/labResults/domain/lifecycle.js'
import { TENANT_PRAKTIK } from '../src/modules/labResults/service/labResultsService.js'
import type { HasilLabRekam, RujukanRekam } from '../src/modules/labResults/service/labResultsService.js'
import type { SafetyEvent } from '../src/modules/clinicalSafety/domain/safetyEvent.js'
import { MEASUREMENTS, NUMERIC, NUMERIC_KEYS, assess, earlyWarning, notEligible, readObservation } from '../src/modules/clinicalSafety/domain/surveillance.js'
import type { AssessmentRules, MonitoringPlan } from '../src/modules/clinicalSafety/domain/surveillance.js'
import * as s from '../src/modules/clinicalSafety/service/clinicalSafetyService.js'
import * as v from '../src/modules/clinicalSafety/service/surveillanceService.js'
import { inspectExternalAiEgress } from '../src/domains/security/clinicalAiEgressGuard.js'
import { news2 } from '../../src/domains/clinical-calculators/engine/news2.ts'

const NOW = new Date('2026-12-25T08:00:00.000Z')
const DEWASA = { aged16OrOver: 'yes', pregnant: 'no', hypercapnicOxygenTarget: 'no' } as const
const NORMAL = { respRate: 16, spo2: 98, systolic: 120, heartRate: 72, tempC: 36.8, onOxygen: false, consciousness: 'alert' }
const ATURAN: AssessmentRules = { measurements: MEASUREMENTS, eligibility: DEWASA, limits: {}, reviewIfScoreRisesBy: null }
const obs = (x: object) => readObservation({ takenAt: NOW.toISOString(), ...NORMAL, ...x }, NOW)

// 1. Tabel poin server identik dengan kalkulator NEWS2 yang ada, untuk setiap nilai yang sah.
{
  const nama = { respRate: 'rr', spo2: 'spo2', systolic: 'sbp', heartRate: 'hr', tempC: 'temp' } as const
  let n = 0
  const samakan = (x: object) => {
    const o = obs(x), k = news2({ rr: o.values.respRate!, spo2: o.values.spo2!, sbp: o.values.systolic!, hr: o.values.heartRate!, temp: o.values.tempC!, onOxygen: o.onOxygen!, alert: o.consciousness === 'alert' })
    assert.equal(earlyWarning(o).points, k.total, JSON.stringify(x)); assert.equal(earlyWarning(o).single3.length > 0, k.anyThree); n++
  }
  for (const key of NUMERIC_KEYS) {
    assert.ok(key in nama)
    const [a, b] = NUMERIC[key], langkah = key === 'tempC' ? 0.1 : 1
    for (let i = 0; a + i * langkah <= b + 1e-9; i++) samakan({ [key]: Math.min(b, Number((a + i * langkah).toFixed(1))) })
  }
  for (const consciousness of ['confused', 'voice', 'pain', 'unresponsive']) for (const onOxygen of [true, false]) samakan({ consciousness, onOxygen })
  assert.ok(n > 900, String(n))
}

// 2. Data yang hilang tetap hilang: tidak pernah nol, normal, atau aman.
{
  const kosong = readObservation({}, NOW)
  assert.deepEqual(kosong.values, {}); assert.equal(kosong.takenAt, null)
  const a = assess(ATURAN, kosong, null)
  assert.equal(a.score, null); assert.equal(a.atLeast, null); assert.deepEqual(a.missing, [...MEASUREMENTS]); assert.deepEqual(a.signals, [])
  const nol = readObservation({ takenAt: NOW.toISOString(), systolic: 0, diastolic: 0, heartRate: 0, respRate: 0, tempC: 0, spo2: 0 }, NOW)
  assert.deepEqual(nol.values, {}); assert.equal(nol.invalid.length, 5, 'kotak kosong yang tersimpan sebagai 0 bukan pengukuran')
  assert.equal(readObservation({ respRate: '16', heartRate: NaN, spo2: Infinity, onOxygen: 'no', consciousness: 'fine' }, NOW).invalid.length, 5)
  // Enam dari tujuh: tidak ada skor, tetapi batas bawah yang sudah melewati ambang tetap memanggil orang.
  const enam = assess(ATURAN, obs({ consciousness: undefined, respRate: 26, spo2: 90, heartRate: 115 }), null)
  assert.equal(enam.score, null); assert.equal(enam.atLeast, 8); assert.equal(enam.level, 4); assert.deepEqual(enam.notScored, ['consciousness'])
  assert.match(enam.signals[0]!.detail, /at least 8/)
  assert.equal(readObservation({ ...NORMAL, takenAt: '2026-12-25T09:00:00Z' }, NOW).takenAt, null, 'waktu di masa depan tidak dipercaya')
}

// 3. NEWS2 hanya untuk populasinya; di luar itu batas pribadi dan kekhawatiran tetap bekerja.
{
  assert.deepEqual(notEligible({ aged16OrOver: 'unknown', pregnant: 'unknown', hypercapnicOxygenTarget: 'unknown' }), ['age-unknown', 'pregnancy-unknown', 'oxygen-target-unknown'])
  const buruk = { respRate: 30, spo2: 85, systolic: 80, heartRate: 140 }
  for (const eligibility of [{ ...DEWASA, aged16OrOver: 'no' }, { ...DEWASA, pregnant: 'yes' }, { ...DEWASA, hypercapnicOxygenTarget: 'yes' }, { ...DEWASA, aged16OrOver: 'unknown' }] as const) {
    const a = assess({ ...ATURAN, eligibility }, obs(buruk), 0)
    assert.equal(a.score, null); assert.equal(a.atLeast, null); assert.equal(a.notScored.length, 1); assert.deepEqual(a.signals, [], 'tanpa batas pribadi tidak ada skor pengganti yang dikarang')
    const b = assess({ ...ATURAN, eligibility, limits: { heartRate: { max: 130 } } }, obs({ ...buruk, concern: 'Mother says the child is not right' }), null)
    assert.deepEqual(b.signals.map((x) => x.code), ['personal-limit', 'concern'])
  }
}

// 4. Ambang dan arah.
{
  const kode = (x: object, sebelumnya: number | null = null, r: Partial<AssessmentRules> = {}) => assess({ ...ATURAN, ...r }, obs(x), sebelumnya).signals.map((y) => y.code)
  assert.deepEqual(kode({}), [])
  assert.deepEqual(kode({ heartRate: 112, respRate: 21 }), [], '4 poin tanpa nilai 3')
  assert.deepEqual(kode({ heartRate: 112, respRate: 21, systolic: 108 }), ['early-warning-urgent'], '5 poin')
  assert.deepEqual(kode({ consciousness: 'confused' }), ['early-warning-single-extreme'])
  assert.deepEqual(kode({ consciousness: 'confused', heartRate: 112, respRate: 21 }), ['early-warning-emergency'], '7 poin')
  assert.deepEqual(kode({ heartRate: 95, tempC: 38.4, spo2: 95 }, 0), [], 'kenaikan tanpa batas dari klinisi hanya dicatat')
  assert.deepEqual(kode({ heartRate: 95, tempC: 38.4, spo2: 95 }, 0, { reviewIfScoreRisesBy: 3 }), ['early-warning-rising'])
}

let t = NOW.getTime(), n = 0
const mem = <T extends { id: string }>() => { const m = new Map<string, T>(); return { get: (id: string) => m.get(id), put: (r: T) => { m.set(r.id, structuredClone(r)) }, all: () => [...m.values()].map((x) => structuredClone(x)) } }
const P = 'surveillance-patient', MENIT = 60_000
const dunia = (tim: string[] = ['surgeon', 'gp']): v.SurveillanceContext => ({ events: mem<SafetyEvent>(), referrals: mem<RujukanRekam>(), results: mem<HasilLabRekam>(), plans: mem<MonitoringPlan>(), now: () => new Date(t), newId: (p) => `${p}-${++n}`, careTeamClinicians: () => tim, readings: () => [] })
const bedah: Actor = { actorId: 'surgeon', role: 'clinician', tenantId: TENANT_PRAKTIK, authorizedClinician: true, patientIds: [P] }
const umum: Actor = { ...bedah, actorId: 'gp' }, perawat: Actor = { actorId: 'home-nurse', role: 'nurse', tenantId: TENANT_PRAKTIK, patientIds: [P] }
const ok = <T>(r: { ok: true; value: T } | { ok: false; reason: string; missing?: string[] }): T => { assert.ok(r.ok, JSON.stringify(r)); return r.value }
const RENCANA = () => ({ patientId: P, reason: 'Day 2 after abdominal surgery', basis: 'Agreed by the surgeon at discharge', measurements: [...MEASUREMENTS], everyMinutes: 240, until: new Date(t + 5 * 86_400_000).toISOString(), eligibility: DEWASA })
const catat = (k: v.SurveillanceContext, x: object = {}, clinical = true) => v.observe(k, P, { id: `v-${++n}`, takenAt: new Date(t).toISOString(), ...NORMAL, ...x }, { id: 'home-nurse', clinical })

// 5. Hanya klinisi tim yang menetapkan jarak, dan tanpa dasar tertulis tidak ada rencana. Tidak ada nilai bawaan.
{
  const k = dunia()
  for (const a of [perawat, { ...bedah, authorizedClinician: false }, { ...bedah, patientIds: [] }, { ...bedah, role: 'admin' } as Actor]) assert.equal(v.startPlan(k, a, RENCANA()).ok, false)
  for (const hapus of ['reason', 'basis', 'measurements', 'everyMinutes', 'until'] as const) assert.equal(v.startPlan(k, bedah, { ...RENCANA(), [hapus]: undefined }).ok, false, hapus)
  for (const x of [{ everyMinutes: 0 }, { everyMinutes: 1.5 }, { measurements: ['mood'] }, { measurements: [] }, { until: '2020-01-01T00:00:00Z' }, { limits: { heartRate: {} } }, { limits: { heartRate: { min: 120, max: 60 } } }, { limits: { __proto__x: { min: 1 } } }, { responsibleId: 'stranger' }, { respondWithinMinutes: -1 }, { acceptPatientReadings: 'yes' }]) assert.equal(v.startPlan(k, bedah, { ...RENCANA(), ...x }).ok, false, JSON.stringify(x))
  assert.equal(k.plans.all().length, 0)
  const p = ok(v.startPlan(k, bedah, RENCANA())); assert.equal(p.acceptPatientReadings, false); assert.equal(p.respondWithinMinutes, null)
  assert.deepEqual(v.startPlan(k, bedah, RENCANA()), { ok: false, reason: 'not-allowed-step', missing: ['active-plan'] })
  assert.equal(v.endPlan(k, perawat, p.id, { reason: 'x' }).ok, false); assert.equal(v.endPlan(k, bedah, p.id, {}).ok, false)
  ok(v.endPlan(k, bedah, p.id, { reason: 'Seen in clinic' })); assert.equal(catat(k, { respRate: 40 }), null)
}

// A (lanjutan). Perawatan pascaoperasi di rumah memburuk: sistem sendiri memanggil tim, tidak menunggu laporan.
{
  const k = dunia(); ok(v.startPlan(k, bedah, { ...RENCANA(), respondWithinMinutes: 30 }))
  assert.equal(catat(k)!.event, null)
  t += 200 * MENIT
  const satu = catat(k, { heartRate: 112, respRate: 21, systolic: 108 })!
  assert.equal(satu.event!.level, 2); assert.equal(satu.event!.owner!.id, 'surgeon'); assert.deepEqual(satu.alert!.recipients, ['surgeon', 'gp'])
  assert.equal(satu.event!.source, 'surveillance'); assert.ok(satu.event!.disposition.reasons.every((r) => r.endsWith('-unknown')), 'sistem tidak mengaku telah menilai pasien')
  assert.equal(Date.parse(satu.event!.due!.at) - t, 30 * MENIT)
  t += 5 * MENIT
  const sama = catat(k, { heartRate: 113, respRate: 21, systolic: 108 })!
  assert.equal(sama.alert, null, 'tanda yang sama tidak memanggil ulang'); assert.equal(sama.event!.id, satu.event!.id); assert.equal(sama.event!.entries.length, 1)
  const khawatir = catat(k, { heartRate: 113, respRate: 21, systolic: 108, concern: 'Family says he is getting confused' })!
  assert.ok(khawatir.alert, 'jenis tanda baru memanggil lagi')
  const darurat = catat(k, { heartRate: 135, respRate: 28, spo2: 90, consciousness: 'confused' })!
  assert.equal(darurat.event!.level, 4); assert.ok(darurat.alert); assert.equal(k.events.all().length, 1)
  const tutup = s.decideEncounterClose(k, P, 'surgeon', {}); assert.ok(!tutup.ok && tutup.error === 'unresolved_safety_obligations')
  // Batas waktu dari rencana lewat: tim dipanggil sekali, bukan tiap menit.
  t += 40 * MENIT
  assert.deepEqual(v.sweep(k).map((a) => a.kind), ['overdue']); assert.deepEqual(v.sweep(k), [])
  // Pembacaan normal sesudahnya tidak menyelesaikan kejadian: orang yang menutupnya.
  catat(k); assert.equal(k.events.all()[0]!.status, 'open')
}

// 6. Yang tidak lengkap atau dari pasien tidak diam-diam dihitung sebagai pemantauan, tetapi tetap dinilai.
{
  const k = dunia(), p = ok(v.startPlan(k, bedah, RENCANA()))
  assert.equal(catat(k, { consciousness: undefined })!.countsAsMonitoring, false)
  assert.equal(catat(k, {}, false)!.countsAsMonitoring, false)
  assert.equal(catat(k, { takenAt: 'yesterday' })!.countsAsMonitoring, false)
  assert.equal(k.plans.get(p.id)!.lastCompleteAt, null)
  const pasien = catat(k, { spo2: 88 }, false)!; assert.ok(pasien.alert); assert.match(pasien.event!.findings, /reported by the patient/)
  const o = v.staffObservation(k, perawat, p.id, { id: 'n1', takenAt: new Date(t).toISOString(), respRate: 18, dicatatOleh: { id: 'surgeon', klinisi: true }, extra: 'x' })
  assert.deepEqual(ok(o).vital, { id: 'n1', takenAt: new Date(t).toISOString(), respRate: 18, sebagian: true, dicatatPerawat: { id: 'home-nurse' } }, 'identitas pencatat tidak bisa dikirim klien')
  assert.equal(v.staffObservation(k, { ...perawat, patientIds: [] }, p.id, { id: 'n2' }).ok, false)
  assert.deepEqual(v.staffObservation(k, perawat, p.id, { id: 'n2', takenAt: new Date(t).toISOString(), tempC: 370 }), { ok: false, reason: 'invalid-input', missing: ['tempC'] })
  assert.equal(v.staffObservation(k, perawat, p.id, { id: 'n2', takenAt: new Date(t).toISOString() }).ok, false)
}

// H. Server mati: jadwal yang terlewat selama itu muncul pada sapuan pertama, tidak dianggap baik-baik saja.
{
  const k = dunia(); ok(v.startPlan(k, bedah, RENCANA())); catat(k)
  t += 239 * MENIT; assert.deepEqual(v.sweep(k), [])
  t += 13 * 60 * MENIT   // tidak ada sapuan selama 13 jam
  const setelah = v.sweep(k); assert.deepEqual(setelah.map((a) => a.kind), ['missed'])
  const e = k.events.get(setelah[0]!.eventId!)!; assert.equal(e.level, 2); assert.match(e.findings, /No complete observation since/); assert.match(e.rationale, /not known/)
  assert.deepEqual(v.sweep(k), [], 'sapuan ulang tidak menggandakan')
  t += 240 * MENIT; assert.equal(v.sweep(k).length, 1, 'jadwal berikutnya lewat dan belum ada yang mengambil: panggil lagi')
  ok(s.advanceEvent(k, umum, e.id, { to: 'acknowledged' }))
  t += 240 * MENIT; assert.deepEqual(v.sweep(k), [], 'sudah diambil orang: tidak dipanggil terus')
  assert.equal(k.events.all().length, 1)
  // Celah baru setelah pengamatan lengkap dilaporkan lagi; bila perburukan masih terbuka, tingkatnya naik.
  catat(k, { heartRate: 135, respRate: 28, spo2: 90 }); t += 241 * MENIT
  const lagi = v.sweep(k).filter((a) => a.kind === 'missed'); assert.equal(lagi.length, 1); assert.equal(k.events.get(lagi[0]!.eventId!)!.level, 3)
  // Tanpa klinisi di tim, penanggung jawab rencana yang dipanggil.
  const sepi = dunia([]); ok(v.startPlan(sepi, bedah, RENCANA())); t += 241 * MENIT; assert.deepEqual(v.sweep(sepi)[0]!.recipients, ['surgeon'])
}

// Rencana yang habis masanya tidak berhenti diam-diam.
{
  const k = dunia(), p = ok(v.startPlan(k, bedah, { ...RENCANA(), everyMinutes: 10_000, until: new Date(t + 60 * MENIT).toISOString() }))
  t += 61 * MENIT; assert.deepEqual(v.sweep(k).map((a) => a.kind), ['plan-ended']); assert.deepEqual(v.sweep(k), [])
  assert.deepEqual(k.plans.get(p.id)!.ended, { at: new Date(t).toISOString(), by: null, reason: 'Planned end reached' })
}

// I. Peringatan yang tidak tepat: klinisi boleh mengesampingkan dengan alasan; tingkat tinggi tetap butuh klinisi kedua,
// dan perburukan berikutnya membuka kejadian baru.
{
  const k = dunia(); ok(v.startPlan(k, bedah, RENCANA()))
  const e = catat(k, { heartRate: 135, respRate: 28, spo2: 90 })!.event!
  assert.equal(s.advanceEvent(k, bedah, e.id, { to: 'dismissed' }).ok, false)
  ok(s.advanceEvent(k, bedah, e.id, { to: 'dismissed', dismissal: { rationale: 'Probe was on a cold finger, repeated by hand', evidence: 'Repeat values normal', alternativePlan: 'Next reading in one hour' } }))
  assert.equal(s.advanceEvent(k, bedah, e.id, { to: 'dismissal_confirmed' }).ok, false, 'orang yang sama tidak bisa mengonfirmasi')
  const baru = catat(k, { heartRate: 136, respRate: 29, spo2: 89 })!; assert.notEqual(baru.event!.id, e.id); assert.ok(baru.alert)
  ok(s.advanceEvent(k, umum, e.id, { to: 'dismissal_confirmed' }))
}

// E. Tulisan pemantauan yang memuat identitas pasien tidak boleh lewat ke AI luar. Penjaganya milik modul keamanan;
// tes ini hanya memastikan ia tetap menahan bentuk data yang dihasilkan di sini.
{
  const k = dunia(); ok(v.startPlan(k, bedah, RENCANA()))
  const e = catat(k, { spo2: 88, concern: 'Patient name: Synthetic, phone 081234567890, No. RM: AB-123456' })!.event!
  const r = inspectExternalAiEgress('', [{ content: JSON.stringify(e) }]); assert.equal(r.ok, false)
}
console.log('clinicalSurveillance: NEWS2 parity, missing data, eligibility, plan rules, sentinel A/E/H/I; passed')
