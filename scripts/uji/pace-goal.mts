// Target Pace 4 (Invictus Athletica):
//   - efisiensi = kecepatan per denyut; titik dari split km (tanpa km pertama) atau dari sesi utuh;
//   - treadmill/sepeda tidak dicampur dengan lari luar ruang;
//   - tren butuh >= 4 sesi dalam >= 14 hari, dan selang +-2 SE yang memuat nol = "belum jelas";
//   - decoupling hanya dari lari >= 30 menit dengan rute + HR;
//   - prediksi Riegel dalam rentang; tanpa tren membaik tidak ada perkiraan waktu.
import assert from 'node:assert/strict'
import {
  aerobicDecoupling, autoTargetKm, effortPoints, efficiencyOf, hrAtMatchedPace, linearTrend, pace4Status, predictTargetPace,
  PACE4_SEC_PER_KM, type EffortPoint,
} from '../../src/domains/personal-health/engine/workout/paceGoal.ts'
import type { CanonicalWorkout, MetricValue, RoutePoint } from '../../src/domains/personal-health/engine/workout/canonicalWorkout.ts'

const gagal = async (nama: string, f: () => void | Promise<void>) => { try { await f() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) } }
const DAY = 86_400_000
const NOW = Date.parse('2027-01-06T23:00:00Z')
const m = (value: number, unit: MetricValue['unit']): MetricValue => ({ value, unit, provenance: 'derived', method: 'test' })

function run(o: { day: number; km: number; pace: number; hr?: number; splitsHr?: number[]; sport?: CanonicalWorkout['sport']; env?: CanonicalWorkout['environment'] }): CanonicalWorkout {
  const startMs = NOW - o.day * DAY
  const t = o.km * o.pace
  return {
    schema: 'panacea.workout/v1', id: `w${o.day}-${o.km}-${o.pace}`, sport: o.sport ?? 'run', environment: o.env ?? 'outdoor',
    startMs, endMs: startMs + t * 1000, source: { kind: 'browser_gps', label: 't' },
    metrics: { distance: m(o.km * 1000, 'm'), movingTime: m(t, 's'), avgPace: m(o.pace, 's/km'), ...(o.hr ? { avgHr: m(o.hr, 'bpm') } : {}) },
    hr: [], route: [], laps: [],
    splits: (o.splitsHr ?? []).map((h, i) => ({ km: i + 1, durationS: o.pace, provenance: 'derived', avgHrBpm: h })),
    quality: { gps: 'good', hr: 'good', issues: [] }, limitations: [],
  }
}

await gagal('efisiensi_nilai_eksak', () => {
  assert.equal(efficiencyOf(300, 150), 1.333) // 200 m/menit / 150
  assert.throws(() => efficiencyOf(0, 150), RangeError)
  assert.throws(() => efficiencyOf(300, 0), RangeError)
})

await gagal('titik_dari_split_tanpa_km_pertama', () => {
  const pts = effortPoints([run({ day: 1, km: 3, pace: 300, splitsHr: [120, 150, 152] })])
  assert.deepEqual(pts.map((p) => p.avgHrBpm), [150, 152])
  assert.ok(pts.every((p) => p.basis === 'km_split'))
})
await gagal('titik_sesi_utuh_dan_penyaringan', () => {
  const pts = effortPoints([
    run({ day: 1, km: 5, pace: 300, hr: 150 }),
    run({ day: 2, km: 5, pace: 300, hr: 150, env: 'indoor' }),
    run({ day: 3, km: 5, pace: 300, hr: 150, sport: 'cycle' }),
    run({ day: 4, km: 1.5, pace: 300, hr: 150 }),
    run({ day: 5, km: 5, pace: 300 }),
  ])
  assert.equal(pts.length, 1)
  assert.equal(pts[0].basis, 'whole_session')
})

await gagal('hr_pada_pace_sebanding', () => {
  const pts: EffortPoint[] = [
    { workoutId: 'a', atMs: 1, paceSecPerKm: 300, avgHrBpm: 160, efficiency: 0, basis: 'km_split' },
    { workoutId: 'a', atMs: 1, paceSecPerKm: 305, avgHrBpm: 162, efficiency: 0, basis: 'km_split' },
    { workoutId: 'b', atMs: 2, paceSecPerKm: 298, avgHrBpm: 152, efficiency: 0, basis: 'km_split' },
    { workoutId: 'c', atMs: 3, paceSecPerKm: 330, avgHrBpm: 140, efficiency: 0, basis: 'km_split' },
  ]
  assert.deepEqual(hrAtMatchedPace(pts, 300), [
    { workoutId: 'a', atMs: 1, avgHrBpm: 161, paceSecPerKm: 303, n: 2 },
    { workoutId: 'b', atMs: 2, avgHrBpm: 152, paceSecPerKm: 298, n: 1 },
  ])
  assert.throws(() => hrAtMatchedPace(pts, 300, 0), RangeError)
})

await gagal('tren_membaik_memburuk_belum_jelas_kurang_data', () => {
  const rows = (vals: number[]) => vals.map((value, i) => ({ atMs: i * 7 * DAY, value }))
  const naik = linearTrend(rows([1.0, 1.1, 1.2, 1.3]), true)
  assert.equal(naik.verdict, 'improving')
  assert.equal(naik.slopePerWeek, 0.1)
  assert.equal(linearTrend(rows([1.3, 1.2, 1.1, 1.0]), true).verdict, 'worsening')
  assert.equal(linearTrend(rows([1.0, 1.3, 0.9, 1.2, 1.0]), true).verdict, 'flat_or_unclear')
  assert.equal(linearTrend(rows([1, 2, 3]), true).verdict, 'not_enough_data')
  assert.equal(linearTrend([0, 1, 2, 3].map((i) => ({ atMs: i * DAY, value: i })), true).verdict, 'not_enough_data') // < 14 hari
  assert.equal(linearTrend(rows([300, 295, 290, 285]), false).verdict, 'improving')
})

function steadyRun(minutes: number, hrFirst: number, hrSecond: number): CanonicalWorkout {
  const w = run({ day: 1, km: minutes / 5, pace: 300 })
  const route: RoutePoint[] = []
  for (let t = 0; t <= minutes * 60; t += 10) route.push({ tS: t, lat: 0, lng: 0, accuracyM: 5, segment: 0, cumM: (t / 300) * 1000 })
  const hr = route.map((p) => ({ tS: p.tS, bpm: p.tS < minutes * 30 ? hrFirst : hrSecond }))
  return { ...w, route, hr }
}
await gagal('decoupling_eksak_dan_label', () => {
  const d = aerobicDecoupling(steadyRun(40, 150, 150))!
  assert.equal(d.pct, 0)
  assert.equal(d.interpretation, 'coupled')
  const drift = aerobicDecoupling(steadyRun(40, 150, 165))!
  assert.ok(drift.pct > 8 && drift.pct < 10, `${drift.pct}`)
  assert.equal(drift.interpretation, 'mild_drift')
  assert.equal(aerobicDecoupling(steadyRun(40, 140, 170))!.interpretation, 'large_drift')
})
await gagal('decoupling_ditolak_bila_data_kurang', () => {
  assert.equal(aerobicDecoupling(steadyRun(20, 150, 150)), null)
  assert.equal(aerobicDecoupling({ ...steadyRun(40, 150, 150), hr: [] }), null)
  assert.equal(aerobicDecoupling({ ...steadyRun(40, 150, 150), environment: 'indoor' }), null)
  const tanpaCum = steadyRun(40, 150, 150)
  assert.equal(aerobicDecoupling({ ...tanpaCum, route: tanpaCum.route.map(({ cumM: _c, ...p }) => p) }), null)
})

await gagal('prediksi_riegel_rentang', () => {
  const p = predictTargetPace([run({ day: 3, km: 5, pace: 300 })], 10, NOW)!
  // 1500 s × 2^k / 10 km
  assert.deepEqual(p.paceSecPerKm, { best: Math.round(1500 * 2 ** 1.04 / 10), mid: Math.round(1500 * 2 ** 1.06 / 10), worst: Math.round(1500 * 2 ** 1.08 / 10) })
  assert.equal(p.gapToTargetSecPerKm, p.paceSecPerKm.mid - PACE4_SEC_PER_KM)
  assert.equal(p.basedOn.distanceKm, 5)
})
await gagal('prediksi_menolak_dasar_lemah', () => {
  assert.equal(predictTargetPace([run({ day: 3, km: 2, pace: 300 })], 5, NOW), null) // < 3 km
  assert.equal(predictTargetPace([run({ day: 3, km: 3, pace: 300 })], 21.1, NOW), null) // > 4x
  assert.equal(predictTargetPace([run({ day: 60, km: 5, pace: 300 })], 10, NOW), null) // di luar jendela
  assert.equal(predictTargetPace([run({ day: -1, km: 5, pace: 300 })], 10, NOW), null) // masa depan
  assert.throws(() => predictTargetPace([], 0, NOW), RangeError)
})

await gagal('status_tanpa_data', () => {
  const s = pace4Status([], 10, NOW)
  assert.equal(s.weeksToTarget, null)
  assert.match(s.reasonNoEstimate!, /No outdoor run/)
})
await gagal('status_tren_belum_cukup_tidak_ada_tanggal', () => {
  const s = pace4Status([run({ day: 2, km: 5, pace: 300, hr: 150 })], 10, NOW)
  assert.ok(s.prediction)
  assert.equal(s.weeksToTarget, null)
  assert.match(s.reasonNoEstimate!, /At least 4 runs/)
})
await gagal('status_membaik_memberi_rentang_minggu', () => {
  // 8 minggu, tiap minggu satu lari 5 km sedikit lebih cepat dengan HR sama
  const ws = Array.from({ length: 8 }, (_, i) => run({ day: (7 - i) * 7 + 1, km: 5, pace: 330 - i * 4, hr: 155 }))
  const s = pace4Status(ws, 5, NOW)
  assert.equal(s.efficiencyTrend.verdict, 'improving')
  assert.ok(s.weeksToTarget && s.weeksToTarget.low >= 1 && s.weeksToTarget.high >= s.weeksToTarget.low, JSON.stringify(s.weeksToTarget))
  assert.ok(s.limitations.length >= 3)
})
await gagal('status_sudah_mencapai_target', () => {
  const s = pace4Status([run({ day: 2, km: 5, pace: 230, hr: 170 })], 5, NOW)
  assert.deepEqual(s.weeksToTarget, { low: 0, high: 0 })
})

await gagal('target_otomatis_dari_lari_terpanjang', () => {
  assert.equal(autoTargetKm([], NOW), 5)
  assert.equal(autoTargetKm([run({ day: 3, km: 8, pace: 330 })], NOW), 10)
  assert.equal(autoTargetKm([run({ day: 3, km: 16, pace: 360 })], NOW), 21.1)
  assert.equal(autoTargetKm([run({ day: 50, km: 16, pace: 360 })], NOW), 5) // di luar 6 minggu
  assert.equal(autoTargetKm([run({ day: 3, km: 16, pace: 360, env: 'indoor' })], NOW), 5)
  assert.equal(autoTargetKm([run({ day: 3, km: 6.99, pace: 330 })], NOW), 5)
  assert.throws(() => autoTargetKm([], Number.NaN), RangeError)
})

await gagal('unknown environment is not evidence of an outdoor run', () => {
  const unknown = run({day: 1, km: 16, pace: 300, hr: 150, env: 'unknown'})
  assert.deepEqual(effortPoints([unknown]), [])
  assert.equal(predictTargetPace([unknown], 10, NOW), null)
  assert.equal(autoTargetKm([unknown], NOW), 5)
  assert.equal(aerobicDecoupling({...steadyRun(40, 150, 150), environment: 'unknown'}), null)
})

await gagal('Riegel endpoints stay ordered in both directions', () => {
  const w = run({day: 1, km: 10, pace: 300})
  for (const target of [5, 10, 21.1]) {
    const p = predictTargetPace([w], target, NOW)!.paceSecPerKm
    assert.ok(p.best <= p.mid && p.mid <= p.worst)
  }
  assert.deepEqual(predictTargetPace([w], 5, NOW)!.paceSecPerKm, {best: 284, mid: 288, worst: 292})
  assert.equal(predictTargetPace([{...w, startMs: NaN}], 5, NOW), null)
  assert.throws(() => predictTargetPace([w], Infinity, NOW), RangeError)
  for (const bad of [-1, Infinity, NaN]) {
    assert.equal(predictTargetPace([{...w, metrics: {...w.metrics, movingTime: m(bad, 's')}}], 5, NOW), null)
  }
})

console.log('pace-goal: semua lulus')

