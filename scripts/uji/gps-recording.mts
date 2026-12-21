// Perekam GPS dengan jeda, lap dan pemulihan (Invictus Athletica):
//   - selama jeda, fix tidak menambah jarak, waktu bergerak atau rute;
//   - setelah lanjut, fix pertama menjadi jangkar segmen baru; perpindahan selama jeda tidak dihitung;
//   - rute penuh tidak dipotong 1200 titik seperti track.points;
//   - pemulihan menolak bentuk rusak, masa depan dan usang; yang baru bisa dilanjutkan, yang lama hanya disimpan.
import assert from 'node:assert/strict'
import {
  activeElapsedS, addFix, addLap, newRecording, parseRecovery, pauseRecording, recordingToCanonical, resumeRecording,
  serializeRecording, keepRecentWorkouts, parseStoredWorkouts, recordingStorageKey, workoutsStorageKey, MAX_ROUTE_POINTS, RECOVERY_MAX_AGE_MS, RESUME_WINDOW_MS, type RecordingSession,
} from '../../src/domains/personal-health/engine/workout/gpsRecording.ts'
import { toGpx, validateCanonicalWorkout } from '../../src/domains/personal-health/engine/workout/canonicalWorkout.ts'

const gagal = async (nama: string, f: () => void | Promise<void>) => { try { await f() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) } }
const T0 = Date.parse('2026-12-18T22:00:00Z')
const M = 111_195
const fixAt = (i: number, latM: number, acc = 5, alt?: number) => ({ lat: -6.2 + latM / M, lng: 106.8, accuracyM: acc, timestampMs: T0 + i * 1000, ...(alt != null ? { altitudeM: alt } : {}) })

/** Lari 4 m/s selama n detik mulai dari detik `dari` dan posisi `posM`. */
function lari(s: RecordingSession, dari: number, n: number, posM: number): RecordingSession {
  for (let i = 0; i <= n; i++) s = addFix(s, fixAt(dari + i, posM + i * 4, 5, 10 + i * 0.1))
  return s
}

await gagal('rekam_dasar_rute_penuh_dan_ketinggian', () => {
  const s = lari(newRecording('run', T0), 0, 300, 0)
  assert.equal(s.route.length, 301)
  assert.equal(s.route[0].altitudeM, 10)
  assert.equal(s.route[0].segment, 0)
  assert.equal(s.route[300].tS, 300)
  assert.ok(s.track.totalM > 1100 && s.track.totalM <= 1201, `${s.track.totalM}`)
  assert.equal(s.route[300].cumM, Math.round(s.track.totalM * 10) / 10)
})

await gagal('fix_ditolak_tidak_masuk_rute', () => {
  let s = lari(newRecording('run', T0), 0, 10, 0)
  const n = s.route.length
  s = addFix(s, fixAt(11, 44, 80)) // akurasi buruk
  s = addFix(s, fixAt(12, 5000)) // lompatan mustahil
  assert.equal(s.route.length, n)
  assert.equal(s.track.rejectedAccuracy, 1)
  assert.equal(s.track.rejectedJump, 1)
})

await gagal('jeda_membekukan_jarak_dan_rute', () => {
  let s = lari(newRecording('run', T0), 0, 120, 0)
  const jarak = s.track.totalM
  const bergerak = s.track.movingMs
  const titik = s.route.length
  s = pauseRecording(s, T0 + 121_000)
  assert.equal(s.paused, true)
  for (let i = 0; i < 30; i++) s = addFix(s, fixAt(122 + i, 480 + i * 4))
  assert.equal(s.track.totalM, jarak)
  assert.equal(s.track.movingMs, bergerak)
  assert.equal(s.route.length, titik)
  assert.equal(pauseRecording(s, T0 + 160_000), s)
})

await gagal('lanjut_jangkar_segmen_baru_tanpa_jarak_jeda', () => {
  let s = lari(newRecording('run', T0), 0, 120, 0)
  const jarakSebelum = s.track.totalM
  s = pauseRecording(s, T0 + 121_000)
  s = resumeRecording(s, T0 + 181_000)
  assert.equal(s.pausedTotalMs, 60_000)
  assert.equal(s.anchorPending, true)
  // Selama jeda pelari pindah 300 m; titik pertama setelah lanjut tidak boleh menambah 300 m itu.
  s = addFix(s, fixAt(181, 480 + 300))
  assert.equal(s.track.totalM, jarakSebelum)
  assert.equal(s.route[s.route.length - 1].segment, 1)
  assert.equal(s.anchorPending, false)
  s = lari(s, 182, 60, 780 + 4)
  assert.ok(s.track.totalM > jarakSebelum + 200 && s.track.totalM < jarakSebelum + 250, `${s.track.totalM - jarakSebelum}`)
  assert.equal(resumeRecording(s, T0 + 999_000), s)
  // track.points tidak dikosongkan oleh lanjut
  assert.ok(s.track.points.length > 150)
})

await gagal('lanjut_fix_buruk_tetap_menunggu_jangkar', () => {
  let s = lari(newRecording('run', T0), 0, 30, 0)
  s = resumeRecording(pauseRecording(s, T0 + 31_000), T0 + 40_000)
  s = addFix(s, fixAt(41, 200, 90))
  assert.equal(s.anchorPending, true)
  assert.equal(s.track.rejectedAccuracy, 1)
})

await gagal('waktu_aktif_tanpa_jeda', () => {
  let s = newRecording('walk', T0)
  s = pauseRecording(s, T0 + 100_000)
  assert.equal(activeElapsedS(s, T0 + 130_000), 100)
  s = resumeRecording(s, T0 + 160_000)
  assert.equal(activeElapsedS(s, T0 + 200_000), 140)
})

await gagal('lap_manual', () => {
  let s = lari(newRecording('run', T0), 0, 100, 0)
  s = addLap(s, T0 + 100_000)
  s = lari(s, 101, 100, 404)
  s = addLap(s, T0 + 201_000)
  assert.deepEqual(s.laps.map((l) => [l.n, l.atS]), [[1, 100], [2, 201]])
  assert.ok(s.laps[1].distanceM > s.laps[0].distanceM)
  assert.equal(addLap(s, T0 + 201_000), s) // dobel tekan pada detik yang sama tidak menambah lap
})

await gagal('kanonik_dari_rekaman', () => {
  let s = lari(newRecording('run', T0), 0, 600, 0)
  s = addLap(s, T0 + 300_000)
  const hr = Array.from({ length: 121 }, (_, i) => ({ tS: i * 5, bpm: 140 + (i < 60 ? 0 : 10) }))
  const w = recordingToCanonical(s, T0 + 600_000, hr)
  assert.deepEqual(validateCanonicalWorkout(w), [])
  assert.equal(w.route.length, 601)
  assert.equal(w.laps.length, 1)
  assert.equal(w.splits.length, 2)
  assert.equal(w.splits[0].avgHrBpm, 140)
  assert.ok(toGpx(w)!.includes('<ele>10</ele>'))
})

await gagal('kanonik_mencatat_jeda', () => {
  let s = lari(newRecording('run', T0), 0, 60, 0)
  s = resumeRecording(pauseRecording(s, T0 + 61_000), T0 + 91_000)
  const w = recordingToCanonical(s, T0 + 100_000)
  assert.ok(w.limitations.includes('Paused manually for 30 s; that time is not counted as moving.'))
})

await gagal('rute_berhenti_di_batas', () => {
  const s = newRecording('run', T0)
  const penuh: RecordingSession = { ...s, route: Array.from({ length: MAX_ROUTE_POINTS }, (_, i) => ({ tS: i, lat: 0, lng: 0, accuracyM: 5, segment: 0 })) }
  const lanjut = addFix(penuh, fixAt(0, 0))
  assert.equal(lanjut.route.length, MAX_ROUTE_POINTS)
})

// ── pemulihan ──
const segar = lari(newRecording('run', T0), 0, 60, 0)
const raw = serializeRecording(segar)
const kini = segar.updatedAtMs

await gagal('pulih_baru_bisa_dilanjutkan', () => {
  const r = parseRecovery(raw, kini + 60_000)
  assert.equal(r.kind, 'resumable')
  if (r.kind === 'resumable') {
    assert.equal(r.session.route.length, segar.route.length)
    // lanjut merekam setelah reload memakai aturan yang sama
    const s2 = addFix(r.session, fixAt(62, 61 * 4 + 4))
    assert.equal(s2.route.length, segar.route.length + 1)
  }
})
await gagal('pulih_lama_hanya_disimpan', () => {
  assert.equal(parseRecovery(raw, kini + RESUME_WINDOW_MS + 1).kind, 'save_only')
})
await gagal('pulih_usang_dibuang', () => {
  const r = parseRecovery(raw, kini + RECOVERY_MAX_AGE_MS + 1)
  assert.deepEqual(r, { kind: 'discard', reason: 'Saved recording is older than 12 hours' })
})
await gagal('pulih_bentuk_rusak_dibuang', () => {
  assert.deepEqual(parseRecovery(null, kini), { kind: 'none' })
  assert.deepEqual(parseRecovery('', kini), { kind: 'none' })
  assert.equal(parseRecovery('{bukan json', kini).kind, 'discard')
  assert.equal(parseRecovery(JSON.stringify({ ...segar, v: 2 }), kini).kind, 'discard')
  assert.equal(parseRecovery(JSON.stringify({ ...segar, sport: 'swim' }), kini).kind, 'discard')
  assert.equal(parseRecovery(JSON.stringify({ ...segar, track: { ...segar.track, totalM: -1 } }), kini).kind, 'discard')
  assert.equal(parseRecovery(JSON.stringify({ ...segar, route: [{ tS: 0, lat: 91, lng: 0 }] }), kini).kind, 'discard')
  assert.equal(parseRecovery(JSON.stringify({ ...segar, paused: 'ya' }), kini).kind, 'discard')
  const masaDepan = parseRecovery(raw, kini - 1)
  assert.deepEqual(masaDepan, { kind: 'discard', reason: 'Saved recording is dated in the future' })
})
await gagal('waktu_tidak_sah_ditolak', () => {
  assert.throws(() => newRecording('run', Number.NaN), RangeError)
})

await gagal('simpan_lokal_terbaru_dan_kunci_per_akun', () => {
  const a = recordingToCanonical(lari(newRecording('run', T0), 0, 60, 0), T0 + 60_000)
  const b = recordingToCanonical(lari(newRecording('run', T0 + 86_400_000), 0, 60, 0), T0 + 86_400_000 + 60_000)
  let list = keepRecentWorkouts([], a)
  list = keepRecentWorkouts(list, b)
  list = keepRecentWorkouts(list, a)
  assert.deepEqual(list.map((w) => w.id), [b.id, a.id])
  assert.equal(keepRecentWorkouts(list, a, 1).length, 1)
  assert.throws(() => keepRecentWorkouts(list, a, 0), RangeError)
  assert.equal(parseStoredWorkouts(JSON.stringify(list)).length, 2)
  assert.deepEqual(parseStoredWorkouts('{x'), [])
  assert.deepEqual(parseStoredWorkouts(JSON.stringify([{ schema: 'lain' }, null])), [])
  assert.equal(recordingStorageKey({ id: 'u 1', email: 'a@b.c' }), 'panacea.athletica.recording.v1:u%201')
  assert.equal(workoutsStorageKey({ email: 'a@b.c' }), 'panacea.athletica.workouts.v1:a%40b.c')
})

console.log('gps-recording: semua lulus')
