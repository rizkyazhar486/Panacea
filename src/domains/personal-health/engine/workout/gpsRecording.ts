// Sesi rekaman GPS browser yang bisa dijeda, diberi lap, dan dipulihkan
// setelah halaman tertutup (Invictus Athletica, 2026-12-18).
//
// gpsTracking.advanceGpsTrack tetap satu-satunya aturan jarak/pace/auto-pause.
// Modul ini hanya menambah yang belum ada:
//   - jeda manual: fix selama jeda tidak dihitung, dan titik pertama setelah
//     lanjut menjadi jangkar segmen baru (jarak jeda tidak dikarang);
//   - rute penuh: track.points dipotong 1200 titik, rute di sini tidak
//     (dibatasi MAX_ROUTE_POINTS = 12 jam pada 1 Hz);
//   - lap manual;
//   - serialisasi + validasi untuk pemulihan setelah crash/reload.
// Murni: waktu selalu datang dari parameter.

import { advanceGpsTrack, newGpsTrack, type GpsFix, type GpsTrackSport, type GpsTrackState } from '../../../../lib/gpsTracking'
import { fromGpsTrack, type CanonicalWorkout, type HrSample, type RoutePoint, type WorkoutLap } from './canonicalWorkout'

export const RECORDING_VERSION = 1 as const
export const MAX_ROUTE_POINTS = 43_200
/** Rekaman lebih tua dari ini tidak ditawarkan untuk dilanjutkan, hanya disimpan atau dibuang. */
export const RESUME_WINDOW_MS = 30 * 60_000
/** Rekaman lebih tua dari ini dianggap usang dan dibuang. */
export const RECOVERY_MAX_AGE_MS = 12 * 3600_000

export interface RecordingFix extends GpsFix { altitudeM?: number | null }

export interface RecordingSession {
  v: typeof RECORDING_VERSION
  sport: GpsTrackSport
  track: GpsTrackState
  route: RoutePoint[]
  paused: boolean
  pausedAtMs?: number
  pausedTotalMs: number
  laps: WorkoutLap[]
  /** Fix pertama setelah lanjut menjadi jangkar segmen baru, tanpa jarak. */
  anchorPending: boolean
  updatedAtMs: number
}

const SPORTS: readonly GpsTrackSport[] = ['run', 'walk', 'cycle']

export function newRecording(sport: GpsTrackSport, nowMs: number): RecordingSession {
  if (!Number.isFinite(nowMs)) throw new RangeError('newRecording: nowMs must be finite')
  return { v: RECORDING_VERSION, sport, track: newGpsTrack(nowMs), route: [], paused: false, pausedTotalMs: 0, laps: [], anchorPending: false, updatedAtMs: nowMs }
}

/** Satu fix dari perangkat. Selama jeda, fix tidak mengubah jarak, waktu bergerak atau rute. */
export function addFix(s: RecordingSession, fix: RecordingFix): RecordingSession {
  if (s.paused) return s
  let next: GpsTrackState
  if (s.anchorPending) {
    // Periksa fix dengan aturan yang sama (akurasi, validitas), tanpa jarak dari titik jeda.
    const probe = advanceGpsTrack({ ...s.track, lastFix: undefined }, fix, s.sport)
    if (probe.lastFix !== fix) {
      return { ...s, track: { ...s.track, elapsedMs: probe.elapsedMs, rejectedAccuracy: probe.rejectedAccuracy, rejectedInvalid: probe.rejectedInvalid }, updatedAtMs: Math.max(s.updatedAtMs, fix.timestampMs) }
    }
    const segment = s.track.segment + 1
    next = {
      ...s.track,
      elapsedMs: probe.elapsedMs,
      lastFix: fix,
      segment,
      motion: { moving: false },
      recentSegments: [],
      points: [...s.track.points, { ...fix, cumulativeM: s.track.totalM, segment }].slice(-1200),
    }
  } else {
    next = advanceGpsTrack(s.track, fix, s.sport)
    // advanceGpsTrack menaruh fix sebagai lastFix hanya bila fix diterima.
    if (next.lastFix !== fix) return { ...s, track: next, updatedAtMs: Math.max(s.updatedAtMs, fix.timestampMs) }
  }
  const point: RoutePoint = {
    tS: Math.round((fix.timestampMs - s.track.startedAtMs) / 100) / 10,
    lat: fix.lat,
    lng: fix.lng,
    accuracyM: fix.accuracyM,
    segment: next.segment,
    cumM: Math.round(next.totalM * 10) / 10,
    ...(typeof fix.altitudeM === 'number' && Number.isFinite(fix.altitudeM) ? { altitudeM: fix.altitudeM } : {}),
  }
  const route = s.route.length >= MAX_ROUTE_POINTS ? s.route : [...s.route, point]
  return { ...s, track: next, route, anchorPending: false, updatedAtMs: fix.timestampMs }
}

export function pauseRecording(s: RecordingSession, nowMs: number): RecordingSession {
  if (s.paused) return s
  return { ...s, paused: true, pausedAtMs: nowMs, track: { ...s.track, motion: { moving: false } }, updatedAtMs: nowMs }
}

export function resumeRecording(s: RecordingSession, nowMs: number): RecordingSession {
  if (!s.paused) return s
  const pausedFor = Math.max(0, nowMs - (s.pausedAtMs ?? nowMs))
  return {
    ...s,
    paused: false,
    pausedAtMs: undefined,
    pausedTotalMs: s.pausedTotalMs + pausedFor,
    // Fix berikutnya menjadi jangkar segmen baru: jarak selama jeda tidak dihitung
    // dan rute tidak ditarik garis lurus dari titik jeda.
    anchorPending: true,
    updatedAtMs: nowMs,
  }
}

export function addLap(s: RecordingSession, nowMs: number): RecordingSession {
  const atS = Math.max(0, Math.round((nowMs - s.track.startedAtMs) / 1000))
  const prev = s.laps[s.laps.length - 1]
  if (prev && prev.atS >= atS) return s
  const lap: WorkoutLap = { n: s.laps.length + 1, atS, distanceM: Math.round(s.track.totalM), movingS: Math.round(s.track.movingMs / 1000) }
  return { ...s, laps: [...s.laps, lap], updatedAtMs: nowMs }
}

/** Waktu dinding dikurangi jeda manual, dalam detik. */
export function activeElapsedS(s: RecordingSession, nowMs: number): number {
  const pausedNow = s.paused && s.pausedAtMs != null ? Math.max(0, nowMs - s.pausedAtMs) : 0
  return Math.max(0, (nowMs - s.track.startedAtMs - s.pausedTotalMs - pausedNow) / 1000)
}

export function recordingToCanonical(s: RecordingSession, endMs: number, hr?: readonly HrSample[]): CanonicalWorkout {
  const w = fromGpsTrack(s.track, s.sport, { endMs, hr, fullRoute: s.route, laps: s.laps })
  if (s.pausedTotalMs > 0) {
    w.limitations = [...w.limitations, `Paused manually for ${Math.round(s.pausedTotalMs / 1000)} s; that time is not counted as moving.`]
  }
  return w
}

export function serializeRecording(s: RecordingSession): string {
  return JSON.stringify(s)
}

export type RecoveryResult =
  | { kind: 'none' }
  | { kind: 'discard'; reason: string }
  | { kind: 'resumable'; session: RecordingSession }
  | { kind: 'save_only'; session: RecordingSession }

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/**
 * Baca rekaman yang tertinggal. Bentuk rusak dibuang dengan alasan, tidak
 * pernah ditebak. Yang baru (< RESUME_WINDOW_MS) boleh dilanjutkan; yang lebih
 * tua hanya boleh disimpan apa adanya, karena celahnya terlalu panjang.
 */
export function parseRecovery(raw: string | null, nowMs: number): RecoveryResult {
  if (raw == null || raw === '') return { kind: 'none' }
  let s: RecordingSession
  try { s = JSON.parse(raw) } catch { return { kind: 'discard', reason: 'Saved recording is not valid JSON' } }
  if (!s || s.v !== RECORDING_VERSION) return { kind: 'discard', reason: 'Saved recording has an unknown version' }
  if (!SPORTS.includes(s.sport)) return { kind: 'discard', reason: 'Saved recording has an unknown sport' }
  const t = s.track
  if (!t || !finite(t.startedAtMs) || !finite(t.totalM) || t.totalM < 0 || !finite(t.movingMs) || t.movingMs < 0
    || !Array.isArray(t.points) || !Array.isArray(t.splits) || !Array.isArray(t.recentSegments) || !t.motion || !finite(t.segment)) {
    return { kind: 'discard', reason: 'Saved recording is missing track fields' }
  }
  if (!Array.isArray(s.route) || !Array.isArray(s.laps) || !finite(s.updatedAtMs) || !finite(s.pausedTotalMs)
    || typeof s.paused !== 'boolean' || typeof s.anchorPending !== 'boolean') {
    return { kind: 'discard', reason: 'Saved recording is missing session fields' }
  }
  if (s.route.some((p) => !finite(p?.lat) || !finite(p?.lng) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180 || !finite(p?.tS))) {
    return { kind: 'discard', reason: 'Saved recording has an invalid coordinate' }
  }
  if (s.updatedAtMs > nowMs || t.startedAtMs > s.updatedAtMs) return { kind: 'discard', reason: 'Saved recording is dated in the future' }
  const age = nowMs - s.updatedAtMs
  if (age > RECOVERY_MAX_AGE_MS) return { kind: 'discard', reason: 'Saved recording is older than 12 hours' }
  return age <= RESUME_WINDOW_MS ? { kind: 'resumable', session: s } : { kind: 'save_only', session: s }
}

// ── Penyimpanan lokal (kunci + daftar terbaru); I/O-nya di komponen ─────────

/** Kunci per akun. Rute tidak pernah meninggalkan perangkat lewat jalur ini. */
export function recordingStorageKey(account: { id?: string; email: string }): string {
  return `panacea.athletica.recording.v1:${encodeURIComponent(account.id || account.email)}`
}

export function workoutsStorageKey(account: { id?: string; email: string }): string {
  return `panacea.athletica.workouts.v1:${encodeURIComponent(account.id || account.email)}`
}

/** Sisipkan/ganti menurut id, terbaru di depan, paling banyak `max`. */
export function keepRecentWorkouts(list: readonly CanonicalWorkout[], w: CanonicalWorkout, max = 30): CanonicalWorkout[] {
  if (!Number.isInteger(max) || max < 1) throw new RangeError('keepRecentWorkouts: max must be a positive integer')
  return [w, ...list.filter((x) => x.id !== w.id)].sort((a, b) => b.startMs - a.startMs).slice(0, max)
}

/** Baca daftar tersimpan; entri yang rusak dibuang, bukan diperbaiki. */
export function parseStoredWorkouts(raw: string | null): CanonicalWorkout[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((w) => w && typeof w === 'object' && w.schema === 'panacea.workout/v1' && Number.isFinite(w.startMs) && Array.isArray(w.route)) : []
  } catch { return [] }
}
