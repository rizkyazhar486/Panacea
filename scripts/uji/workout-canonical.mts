// Skema latihan kanonik (Invictus Athletica):
//   - rekaman GPS browser, ekspor Apple Health dan ringkasan GPS lama menjadi satu bentuk;
//   - setiap angka membawa unit + provenance; kcal 0 lama tidak menjadi "0 kkal terukur";
//   - HR tidak masuk akal ditolak dan dihitung, bukan dijepit;
//   - forExternalModel tidak membawa koordinat, deret HR, id sumber atau jam mulai;
//   - GPX memisahkan segmen sinyal dan hanya menempelkan HR yang berjarak <= 5 s.
import assert from 'node:assert/strict'
import { advanceGpsTrack, newGpsTrack, type GpsTrackState } from '../../src/lib/gpsTracking.ts'
import { parseWorkouts, type ImportedWorkout } from '../../src/lib/workoutImport.ts'
import type { GpsActivity } from '../../src/lib/types.ts'
import {
  classifySport, cleanHrSeries, dedupeWorkouts, forExternalModel, fromGpsTrack, fromImportedWorkout, fromLegacyGpsActivity,
  hrCoverage, nearestHr, toGpx, validateCanonicalWorkout, workoutId, WORKOUT_SCHEMA, type HrSample,
} from '../../src/domains/personal-health/engine/workout/canonicalWorkout.ts'

const gagal = async (nama: string, f: () => void | Promise<void>) => { try { await f() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) } }

const T0 = Date.parse('2026-12-18T22:00:00Z') // 05:00 WIB, 19 Des
const M_PER_DEG_LAT = 111_195
/** Lari lurus ke utara 4 m/s (pace 4:10/km), satu fix per detik, akurasi 5 m. */
function lariLurus(detik: number, start = T0): GpsTrackState {
  let s = newGpsTrack(start)
  for (let i = 0; i <= detik; i++) {
    s = advanceGpsTrack(s, { lat: -6.2 + (i * 4) / M_PER_DEG_LAT, lng: 106.8, accuracyM: 5, timestampMs: start + i * 1000 }, 'run')
  }
  return s
}
const hrTetap = (detik: number, bpm: number, tiap = 5): HrSample[] => Array.from({ length: Math.floor(detik / tiap) + 1 }, (_, i) => ({ tS: i * tiap, bpm }))

// ── GPS browser ──
const track = lariLurus(600)
const wGps = fromGpsTrack(track, 'run', { endMs: T0 + 600_000, hr: [...hrTetap(600, 150), { tS: 7, bpm: 300 }, { tS: 9, bpm: -1 }] })

await gagal('gps_jarak_dan_pace_turunan', () => {
  const d = wGps.metrics.distance!
  assert.equal(d.unit, 'm')
  assert.equal(d.provenance, 'derived')
  assert.ok(d.value >= 2300 && d.value <= 2400, `distance ${d.value}`)
  const p = wGps.metrics.avgPace!
  assert.equal(p.provenance, 'derived')
  assert.ok(Math.abs(p.value - 250) <= 10, `pace ${p.value}`)
  assert.equal(wGps.metrics.avgSpeed, undefined)
  assert.equal(wGps.metrics.elapsedTime!.value, 600)
  assert.equal(wGps.metrics.elapsedTime!.provenance, 'measured')
})
await gagal('gps_hr_ditolak_dan_dilaporkan', () => {
  assert.equal(wGps.hr.length, 121)
  assert.ok(wGps.hr.every((s) => s.bpm === 150))
  assert.equal(wGps.metrics.avgHr!.value, 150)
  assert.ok(wGps.quality.issues.some((x) => x.startsWith('2 heart-rate sample(s) rejected')), wGps.quality.issues.join('|'))
  assert.equal(wGps.quality.hr, 'good')
})
await gagal('gps_split_km_dengan_hr_jam_dinding', () => {
  assert.equal(wGps.splits.length, 2)
  assert.deepEqual(wGps.splits.map((s) => s.km), [1, 2])
  assert.ok(wGps.splits.every((s) => s.avgHrBpm === 150 && s.provenance === 'derived'))
})
await gagal('gps_identitas_dan_kualitas', () => {
  assert.equal(wGps.schema, WORKOUT_SCHEMA)
  assert.equal(wGps.id, `browser_gps:run:${T0}`)
  assert.equal(wGps.quality.gps, 'good')
  assert.equal(wGps.route.length, track.points.length)
  assert.deepEqual(validateCanonicalWorkout(wGps), [])
})
await gagal('gps_tanpa_hr_tidak_mengarang', () => {
  const w = fromGpsTrack(track, 'run', { endMs: T0 + 600_000 })
  assert.equal(w.metrics.avgHr, undefined)
  assert.equal(w.quality.hr, 'none')
  assert.ok(w.limitations.includes('No heart-rate sensor was connected during this session.'))
  assert.equal(w.metrics.activeEnergy, undefined)
})
await gagal('gps_sepeda_memakai_kecepatan', () => {
  const w = fromGpsTrack(track, 'cycle', { endMs: T0 + 600_000 })
  assert.equal(w.metrics.avgPace, undefined)
  assert.ok(Math.abs(w.metrics.avgSpeed!.value - 14.4) <= 0.6, `speed ${w.metrics.avgSpeed!.value}`)
})
await gagal('gps_akhir_sebelum_mulai_ditolak', () => {
  assert.throws(() => fromGpsTrack(track, 'run', { endMs: T0 - 1 }), RangeError)
  assert.throws(() => fromGpsTrack(track, 'run', { endMs: Number.NaN }), RangeError)
})
await gagal('gps_terlalu_pendek_tanpa_pace', () => {
  const pendek = lariLurus(5)
  const w = fromGpsTrack(pendek, 'run', { endMs: T0 + 5000 })
  assert.equal(w.metrics.avgPace, undefined)
})

// ── HR helpers ──
await gagal('hr_bersih_urut_dan_ganda', () => {
  const r = cleanHrSeries([{ tS: 10, bpm: 140 }, { tS: 2, bpm: 120 }, { tS: 10, bpm: 141 }, { tS: 3, bpm: 24 }, { tS: 4, bpm: 251 }, { tS: -1, bpm: 100 }, { tS: Number.NaN, bpm: 100 }])
  assert.deepEqual(r.samples, [{ tS: 2, bpm: 120 }, { tS: 10, bpm: 141 }])
  assert.equal(r.rejected, 5)
  assert.deepEqual(cleanHrSeries([{ tS: 0, bpm: 25 }, { tS: 1, bpm: 250 }]).samples.length, 2)
})
await gagal('hr_cakupan_per_menit', () => {
  assert.equal(hrCoverage([{ tS: 0, bpm: 100 }, { tS: 60, bpm: 100 }, { tS: 120, bpm: 100 }], 300), 0.6)
  assert.equal(hrCoverage([{ tS: 0, bpm: 100 }], 0), 0)
  assert.equal(hrCoverage([{ tS: 400, bpm: 100 }], 300), 0)
})
await gagal('hr_terdekat_dalam_toleransi', () => {
  const s = [{ tS: 0, bpm: 100 }, { tS: 10, bpm: 110 }, { tS: 20, bpm: 120 }]
  assert.equal(nearestHr(s, 12), 110)
  assert.equal(nearestHr(s, 16), 120)
  assert.equal(nearestHr(s, 15, 4), undefined)
  assert.equal(nearestHr([], 5), undefined)
})

// ── klasifikasi ──
await gagal('klasifikasi_olahraga', () => {
  assert.deepEqual(classifySport('Indoor Run'), { sport: 'run', environment: 'indoor' })
  assert.deepEqual(classifySport('Outdoor Cycle'), { sport: 'cycle', environment: 'outdoor' })
  assert.deepEqual(classifySport('Treadmill'), { sport: 'run', environment: 'indoor' })
  assert.deepEqual(classifySport('Yoga'), { sport: 'other', environment: 'unknown' })
  assert.deepEqual(classifySport('Running', false), { sport: 'run', environment: 'outdoor' })
  assert.deepEqual(classifySport(undefined), { sport: 'other', environment: 'unknown' })
})

// ── Apple Health (via parser yang sudah ada) ──
const imported = parseWorkouts(JSON.stringify({ data: { workouts: [{
  id: 'hae-1', name: 'Outdoor Run', isIndoor: false,
  start: '2026-12-18 05:00:00 +0700', end: '2026-12-18 05:30:00 +0700', duration: 1800,
  distance: { qty: 6, units: 'km' }, activeEnergyBurned: { qty: 1674.4, units: 'kJ' },
  avgHeartRate: { qty: 152 }, maxHeartRate: { qty: 171 },
  heartRateData: [
    { date: '2026-12-18 05:00:05 +0700', Avg: 120 }, { date: '2026-12-18 05:10:00 +0700', Avg: 150 },
    { date: '2026-12-18 05:20:00 +0700', Avg: 160 }, { date: '2026-12-18 05:29:55 +0700', Avg: 400 },
  ],
}] } }))

await gagal('apple_provenance_per_angka', () => {
  const w = fromImportedWorkout(imported[0])!
  assert.equal(w.source.kind, 'apple_health_export')
  assert.equal(w.sport, 'run')
  assert.equal(w.environment, 'outdoor')
  assert.equal(w.metrics.distance!.value, 6000)
  assert.equal(w.metrics.distance!.provenance, 'measured')
  assert.equal(w.metrics.avgPace!.value, 300)
  assert.equal(w.metrics.avgPace!.provenance, 'derived')
  assert.equal(w.metrics.activeEnergy!.provenance, 'estimated')
  assert.equal(w.metrics.activeEnergy!.value, 400)
  assert.equal(w.metrics.avgHr!.value, 152)
  assert.equal(w.endMs - w.startMs, 1_800_000)
  assert.deepEqual(validateCanonicalWorkout(w), [])
})
await gagal('apple_hr_artefak_ditolak', () => {
  const w = fromImportedWorkout(imported[0])!
  assert.deepEqual(w.hr.map((s) => s.bpm), [120, 150, 160])
  assert.ok(w.quality.issues.some((x) => x.startsWith('1 heart-rate sample(s) rejected')))
  assert.equal(w.route.length, 0)
  assert.equal(w.quality.gps, 'none')
  assert.equal(w.quality.hr, 'poor') // 3 dari 30 menit
})
await gagal('apple_mulai_tidak_sah_null', () => {
  const rusak: ImportedWorkout = { ...imported[0], mulai: 'bukan tanggal' }
  assert.equal(fromImportedWorkout(rusak), null)
})
await gagal('apple_tanpa_jarak_tidak_ada_pace', () => {
  const tanpa: ImportedWorkout = { ...imported[0], jarakKm: undefined, paceSec: undefined, kcal: undefined }
  const w = fromImportedWorkout(tanpa)!
  assert.equal(w.metrics.distance, undefined)
  assert.equal(w.metrics.avgPace, undefined)
  assert.equal(w.metrics.activeEnergy, undefined)
})

// ── Ringkasan GPS lama ──
const lama: GpsActivity = { id: 'g1', email: 'x@example.test', name: 'X', sport: 'Run', sportType: 'run', emoji: '🏃', distKm: 5, durSec: 1500, avgSpeedKmh: 12, kcal: 0, at: '2026-12-01T22:00:00.000Z', avgHr: 148 }
await gagal('lama_kcal_nol_bukan_ukuran', () => {
  const w = fromLegacyGpsActivity(lama)!
  assert.equal(w.metrics.activeEnergy, undefined)
  assert.equal(w.metrics.avgPace!.value, 300)
  assert.equal(w.metrics.avgHr!.provenance, 'user_reported')
  assert.equal(w.route.length, 0)
  assert.ok(w.limitations[0].startsWith('Only a summary'))
})
await gagal('lama_tidak_sah_null', () => {
  assert.equal(fromLegacyGpsActivity({ ...lama, durSec: 0 }), null)
  assert.equal(fromLegacyGpsActivity({ ...lama, at: 'x' }), null)
})

// ── batas model eksternal ──
await gagal('eksternal_tanpa_koordinat_hr_id_jam', () => {
  const e = forExternalModel(wGps, 420)
  const json = JSON.stringify(e)
  assert.equal(e.date, '2026-12-19')
  assert.ok(!/"lat":|"lng":|"route":|"hr":\[|"tS":|externalId|T22:00/.test(json), json.slice(0, 200))
  assert.equal(e.durationS, 600)
  assert.equal(e.splits.length, 2)
  const a = forExternalModel(fromImportedWorkout(imported[0])!, 420)
  assert.ok(!JSON.stringify(a).includes('hae-1'))
})
await gagal('eksternal_offset_tidak_sah', () => {
  assert.throws(() => forExternalModel(wGps, 15 * 60), RangeError)
  assert.throws(() => forExternalModel(wGps, Number.NaN), RangeError)
})

// ── GPX ──
await gagal('gpx_segmen_dan_hr', () => {
  const w = { ...wGps, route: [
    { tS: 0, lat: -6.2, lng: 106.8, accuracyM: 5, segment: 0 },
    { tS: 2, lat: -6.19999, lng: 106.8, accuracyM: 5, segment: 0 },
    { tS: 300, lat: -6.19, lng: 106.8, accuracyM: 5, segment: 1, altitudeM: 12.34 },
  ] }
  const gpx = toGpx(w, 'Pagi <Sudirman> & GBK')!
  assert.equal((gpx.match(/<trkseg>/g) ?? []).length, 2)
  assert.equal((gpx.match(/<trkpt /g) ?? []).length, 3)
  assert.equal((gpx.match(/<gpxtpx:hr>150<\/gpxtpx:hr>/g) ?? []).length, 3)
  assert.ok(gpx.includes('<ele>12.3</ele>'))
  assert.ok(gpx.includes('Pagi &lt;Sudirman&gt; &amp; GBK'))
  assert.ok(gpx.includes(`<time>${new Date(T0 + 2000).toISOString()}</time>`))
  assert.ok(gpx.includes('<type>running</type>'))
})
await gagal('gpx_tanpa_rute_null', () => {
  assert.equal(toGpx({ ...wGps, route: [] }), null)
  assert.equal(toGpx({ ...wGps, route: [{ tS: 0, lat: Number.NaN, lng: 1, accuracyM: 5, segment: 0 }] }), null)
})

// ── validasi struktur ──
await gagal('validasi_menolak_bentuk_rusak', () => {
  assert.ok(validateCanonicalWorkout({ ...wGps, endMs: wGps.startMs - 1 }).includes('time: end before start'))
  assert.ok(validateCanonicalWorkout({ ...wGps, hr: [{ tS: 5, bpm: 100 }, { tS: 5, bpm: 101 }] }).includes('hr: samples must be strictly increasing in time'))
  assert.ok(validateCanonicalWorkout({ ...wGps, metrics: { distance: { value: -1, unit: 'm', provenance: 'derived', method: 'x' } } }).some((x) => x.startsWith('metric distance')))
  assert.ok(validateCanonicalWorkout({ ...wGps, route: [{ tS: 0, lat: 91, lng: 0, accuracyM: 1, segment: 0 }] }).includes('route: invalid coordinate'))
  assert.ok(validateCanonicalWorkout({ ...wGps, schema: 'x' as typeof WORKOUT_SCHEMA }).includes('schema: unknown version'))
})
await gagal('id_deterministik', () => {
  assert.equal(workoutId('browser_gps', 1000.4, 'walk'), 'browser_gps:walk:1000')
  assert.throws(() => workoutId('browser_gps', Number.POSITIVE_INFINITY, 'run'), RangeError)
})

await gagal('gabung_sumber_pilih_yang_terkaya', () => {
  const kaya = wGps
  const ringkas = fromLegacyGpsActivity({ ...lama, at: new Date(T0 + 30_000).toISOString(), durSec: 600 })!
  const lain = fromLegacyGpsActivity({ ...lama, at: new Date(T0 + 86_400_000).toISOString() })!
  const sepeda = { ...ringkas, sport: 'cycle' as const, id: 'x' }
  const hasil = dedupeWorkouts([[ringkas, lain], [kaya], [sepeda]])
  assert.deepEqual(hasil.map((w) => w.id), [lain.id, kaya.id, 'x'].sort((a, b) => hasil.find((w) => w.id === b)!.startMs - hasil.find((w) => w.id === a)!.startMs))
  assert.ok(hasil[0].startMs >= hasil[1].startMs && hasil[1].startMs >= hasil[2].startMs)
  assert.ok(hasil.some((w) => w.id === kaya.id))
  assert.ok(!hasil.some((w) => w.id === ringkas.id))
  assert.equal(hasil.length, 3)
  assert.deepEqual(dedupeWorkouts([]), [])
})

console.log('workout-canonical: semua lulus')
