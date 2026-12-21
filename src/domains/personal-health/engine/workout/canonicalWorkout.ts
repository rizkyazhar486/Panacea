// Satu bentuk latihan untuk semua sumber (Invictus Athletica, 2026-12-18).
//
// Sebelum modul ini ada tiga model latihan yang tidak saling kenal:
//   - GpsActivity (types.ts): ringkasan rekaman GPS browser, tanpa rute dan HR;
//   - ImportedWorkout (workoutImport.ts): sesi Apple Health via Health Auto Export;
//   - Sesi (trainingPhysiology.ts): masukan mesin beban latihan.
// Modul ini TIDAK menggantikan ketiganya (strangler, bukan big-bang). Ia memberi
// satu bentuk kanonik yang bisa dibuat dari masing-masing, supaya analisis
// pace/HR, Pace 4 dan coach membaca satu bentuk saja.
//
// Aturan kejujuran yang dipegang di sini:
//   - setiap angka membawa unit, provenance (measured / derived / estimated /
//     user_reported) dan metode;
//   - nilai yang tidak ada TIDAK diisi nol (kcal 0 dari GpsActivity = "tidak ada");
//   - sampel HR di luar rentang fisiologis ditolak dan dicatat, bukan dijepit;
//   - rute disimpan per perangkat dan tidak pernah ikut forExternalModel().
// Murni: tanpa DOM dan tanpa jam sistem; waktu datang dari parameter.

import type { GpsTrackState, GpsTrackSport } from '../../../../lib/gpsTracking'
import type { ImportedWorkout } from '../../../../lib/workoutImport'
import type { GpsActivity } from '../../../../lib/types'

export const WORKOUT_SCHEMA = 'panacea.workout/v1' as const

export type Provenance = 'measured' | 'derived' | 'estimated' | 'user_reported'
export type SourceKind = 'browser_gps' | 'apple_health_export' | 'legacy_gps_summary'
export type WorkoutSport = 'run' | 'walk' | 'cycle' | 'other'
export type WorkoutEnvironment = 'outdoor' | 'indoor' | 'unknown'
export type DataQuality = 'good' | 'fair' | 'poor' | 'none'
export type MetricUnit = 'm' | 's' | 's/km' | 'bpm' | 'kcal' | 'spm' | 'steps' | 'km/h'

export type MetricKey =
  | 'distance' | 'movingTime' | 'elapsedTime' | 'avgPace' | 'avgSpeed'
  | 'avgHr' | 'maxHr' | 'activeEnergy' | 'cadence' | 'steps' | 'hrr1'

export interface MetricValue {
  value: number
  unit: MetricUnit
  provenance: Provenance
  /** Satu kalimat: dari mana angka ini datang. */
  method: string
}

export interface WorkoutSource {
  kind: SourceKind
  /** Label untuk manusia, mis. "Apple Health (Health Auto Export)". */
  label: string
  /** Id dari sumber asal, bila ada. Tidak pernah dikirim ke model eksternal. */
  externalId?: string
}

/** Detik sejak mulai sesi. */
export interface HrSample { tS: number; bpm: number }

export interface RoutePoint {
  tS: number
  lat: number
  lng: number
  accuracyM: number
  /** Ganti segmen = ada celah sinyal panjang; jangan ditarik garis lurus. */
  segment: number
  altitudeM?: number
  /** Jarak kumulatif yang diterima sampai titik ini (m), bila perekam mencatatnya. */
  cumM?: number
}

/** Lap manual dari perekam: kapan ditekan (jam dinding) dan posisi jarak/waktu bergerak saat itu. */
export interface WorkoutLap {
  n: number
  atS: number
  distanceM: number
  movingS: number
}

export interface WorkoutSplit {
  km: number
  durationS: number
  provenance: Provenance
  avgHrBpm?: number
}

export interface CanonicalWorkout {
  schema: typeof WORKOUT_SCHEMA
  id: string
  sport: WorkoutSport
  /** Nama dari sumber (mis. "Outdoor Run"), bila ada. */
  sourceName?: string
  environment: WorkoutEnvironment
  startMs: number
  endMs: number
  source: WorkoutSource
  metrics: Partial<Record<MetricKey, MetricValue>>
  hr: HrSample[]
  route: RoutePoint[]
  splits: WorkoutSplit[]
  laps: WorkoutLap[]
  quality: {
    gps: DataQuality
    hr: DataQuality
    /** Fraksi menit sesi yang punya minimal satu sampel HR (0..1). */
    hrCoverage?: number
    issues: string[]
  }
  /** Batas pengukuran yang harus ditampilkan bersama data ini. */
  limitations: string[]
}

/** Rentang yang masuk akal untuk sampel HR manusia saat latihan. Di luar ini = artefak. */
export const HR_PLAUSIBLE_BPM = { min: 25, max: 250 } as const

const SOURCE_LABEL: Record<SourceKind, string> = {
  browser_gps: 'Browser GPS on this device',
  apple_health_export: 'Apple Health (Health Auto Export)',
  legacy_gps_summary: 'Earlier GPS summary (no route or samples)',
}

export function workoutId(kind: SourceKind, startMs: number, sport: WorkoutSport): string {
  if (!Number.isFinite(startMs)) throw new RangeError('workoutId: startMs must be finite')
  return `${kind}:${sport}:${Math.round(startMs)}`
}

function round(v: number, dp: number): number {
  const f = 10 ** dp
  return Math.round(v * f) / f
}

function metric(value: number, unit: MetricUnit, provenance: Provenance, method: string): MetricValue {
  return { value, unit, provenance, method }
}

function positive(v: number | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

/** Petakan nama aktivitas dari sumber ke jenis olahraga + lingkungan. */
export function classifySport(name: string | undefined, indoorFlag?: boolean): { sport: WorkoutSport; environment: WorkoutEnvironment } {
  const n = (name ?? '').toLowerCase()
  const sport: WorkoutSport =
    /run|lari|jog|treadmill/.test(n) ? 'run'
      : /walk|jalan|hik/.test(n) ? 'walk'
        : /cycl|bike|ride|sepeda/.test(n) ? 'cycle'
          : 'other'
  const environment: WorkoutEnvironment =
    indoorFlag === true || /indoor|treadmill|dalam ruang/.test(n) ? 'indoor'
      : indoorFlag === false || /outdoor|luar/.test(n) ? 'outdoor'
        : 'unknown'
  return { sport, environment }
}

/**
 * Bersihkan deret HR: buang sampel tidak masuk akal, urutkan, satukan detik ganda.
 * Mengembalikan jumlah yang ditolak supaya bisa dilaporkan, bukan disembunyikan.
 */
export function cleanHrSeries(raw: readonly HrSample[]): { samples: HrSample[]; rejected: number } {
  const byT = new Map<number, number>()
  let rejected = 0
  for (const s of raw) {
    const ok = Number.isFinite(s?.tS) && s.tS >= 0 && Number.isFinite(s?.bpm)
      && s.bpm >= HR_PLAUSIBLE_BPM.min && s.bpm <= HR_PLAUSIBLE_BPM.max
    if (!ok) { rejected++; continue }
    const t = Math.round(s.tS)
    // Detik ganda dari pengiriman ulang: yang belakangan menang, tidak dirata-rata.
    if (byT.has(t)) rejected++
    byT.set(t, Math.round(s.bpm))
  }
  const samples = [...byT.entries()].sort((a, b) => a[0] - b[0]).map(([tS, bpm]) => ({ tS, bpm }))
  return { samples, rejected }
}

/** Fraksi menit sesi yang punya minimal satu sampel HR. */
export function hrCoverage(samples: readonly HrSample[], durationS: number): number {
  if (!(durationS > 0)) return 0
  const minutes = Math.max(1, Math.ceil(durationS / 60))
  const covered = new Set<number>()
  for (const s of samples) if (s.tS <= durationS) covered.add(Math.floor(s.tS / 60))
  return round(Math.min(1, covered.size / minutes), 3)
}

function hrQuality(coverage: number, count: number): DataQuality {
  if (count === 0) return 'none'
  if (coverage >= 0.8) return 'good'
  if (coverage >= 0.4) return 'fair'
  return 'poor'
}

function gpsQuality(route: readonly RoutePoint[], rejected: number): DataQuality {
  if (!route.length) return 'none'
  const acc = route.map((p) => p.accuracyM).sort((a, b) => a - b)
  const median = acc[Math.floor(acc.length / 2)]
  const rejectedShare = rejected / (rejected + route.length)
  if (median <= 10 && rejectedShare <= 0.1) return 'good'
  if (median <= 20 && rejectedShare <= 0.3) return 'fair'
  return 'poor'
}

/** Rata-rata HR di rentang [fromS, toS]; undefined bila tidak ada sampel. */
export function meanHr(samples: readonly HrSample[], fromS: number, toS: number): number | undefined {
  let sum = 0
  let n = 0
  for (const s of samples) if (s.tS >= fromS && s.tS <= toS) { sum += s.bpm; n++ }
  return n ? Math.round(sum / n) : undefined
}

// ── Adaptor: rekaman GPS browser ────────────────────────────────────────────

export interface FromGpsTrackOptions {
  endMs: number
  /** Deret HR dari sensor lain (detik sejak mulai), bila ada. */
  hr?: readonly HrSample[]
  /** Seluruh rute yang disimpan perangkat; default = track.points (bisa terpotong). */
  fullRoute?: readonly RoutePoint[]
  laps?: readonly WorkoutLap[]
}

export function fromGpsTrack(track: GpsTrackState, sport: GpsTrackSport, opts: FromGpsTrackOptions): CanonicalWorkout {
  if (!Number.isFinite(opts.endMs) || opts.endMs < track.startedAtMs) {
    throw new RangeError('fromGpsTrack: endMs must be at or after the track start')
  }
  const startMs = track.startedAtMs
  const durationS = (opts.endMs - startMs) / 1000
  const route: RoutePoint[] = opts.fullRoute
    ? [...opts.fullRoute]
    : track.points.map((p) => ({
        tS: round((p.timestampMs - startMs) / 1000, 1),
        lat: p.lat,
        lng: p.lng,
        accuracyM: p.accuracyM,
        segment: p.segment,
      }))
  const rejectedFixes = track.rejectedAccuracy + track.rejectedJump + track.rejectedInvalid
  const { samples, rejected: hrRejected } = cleanHrSeries(opts.hr ?? [])
  const coverage = hrCoverage(samples, durationS)

  const metrics: CanonicalWorkout['metrics'] = {
    elapsedTime: metric(Math.round(durationS), 's', 'measured', 'Device clock from start to finish'),
  }
  if (track.totalM > 0) metrics.distance = metric(Math.round(track.totalM), 'm', 'derived', 'Sum of accepted GPS legs after accuracy and jump filtering')
  if (track.movingMs > 0) metrics.movingTime = metric(Math.round(track.movingMs / 1000), 's', 'derived', 'GPS motion gate with dwell and hysteresis')
  if (track.totalM >= 50 && track.movingMs > 0) {
    const secPerKm = (track.movingMs / 1000) / (track.totalM / 1000)
    if (sport === 'cycle') metrics.avgSpeed = metric(round(3600 / secPerKm, 1), 'km/h', 'derived', 'Distance over moving time')
    else metrics.avgPace = metric(Math.round(secPerKm), 's/km', 'derived', 'Moving time over distance')
  }
  if (samples.length) {
    metrics.avgHr = metric(Math.round(samples.reduce((a, s) => a + s.bpm, 0) / samples.length), 'bpm', 'derived', 'Mean of accepted heart-rate samples')
    metrics.maxHr = metric(Math.max(...samples.map((s) => s.bpm)), 'bpm', 'measured', 'Highest accepted heart-rate sample')
  }

  // HR berjalan di jam dinding (detik sejak mulai), sedangkan split berjalan di
  // waktu bergerak. Jendela HR per km diambil dari titik rute yang melewati
  // batas km itu, supaya jeda auto-pause tidak menggeser jendela.
  const withCum = opts.fullRoute?.length && opts.fullRoute.every((p) => typeof p.cumM === 'number') ? opts.fullRoute : undefined
  const crossingS = (km: number): number | undefined => {
    if (km <= 0) return 0
    if (withCum) return withCum.find((x) => (x.cumM as number) >= km * 1000)?.tS
    const p = track.points.find((x) => x.cumulativeM >= km * 1000)
    return p ? (p.timestampMs - startMs) / 1000 : undefined
  }
  const splits: WorkoutSplit[] = track.splits.map((s) => {
    const from = crossingS(s.km - 1)
    const to = crossingS(s.km)
    return {
      km: s.km,
      durationS: round(s.splitSec, 1),
      provenance: 'derived' as const,
      avgHrBpm: from != null && to != null ? meanHr(samples, from, to) : undefined,
    }
  })

  const issues: string[] = []
  if (rejectedFixes) issues.push(`${rejectedFixes} GPS fix(es) rejected for poor accuracy, impossible jumps or invalid data`)
  if (hrRejected) issues.push(`${hrRejected} heart-rate sample(s) rejected as implausible or duplicate`)
  if (track.segment > 0) issues.push(`${track.segment} GPS signal gap(s) longer than 2 minutes`)
  if (!opts.fullRoute && track.points.length >= 1200) issues.push('Route kept only the most recent 1200 points')

  return {
    schema: WORKOUT_SCHEMA,
    id: workoutId('browser_gps', startMs, sport),
    sport,
    environment: 'outdoor',
    startMs,
    endMs: opts.endMs,
    source: { kind: 'browser_gps', label: SOURCE_LABEL.browser_gps },
    metrics,
    hr: samples,
    route,
    splits,
    laps: [...(opts.laps ?? [])],
    quality: { gps: gpsQuality(route, rejectedFixes), hr: hrQuality(coverage, samples.length), hrCoverage: coverage, issues },
    limitations: [
      'Browser GPS records only while the page stays open in the foreground.',
      'Cadence, elevation and calories are not measured by browser GPS.',
      ...(samples.length ? [] : ['No heart-rate sensor was connected during this session.']),
    ],
  }
}

// ── Adaptor: Apple Health via Health Auto Export ────────────────────────────

export function fromImportedWorkout(w: ImportedWorkout): CanonicalWorkout | null {
  const startMs = Date.parse(w.mulai)
  const endMsRaw = Date.parse(w.selesai)
  if (!Number.isFinite(startMs)) return null
  const endMs = Number.isFinite(endMsRaw) && endMsRaw >= startMs ? endMsRaw : startMs + Math.max(0, w.durasi) * 1000
  const { sport, environment } = classifySport(w.nama, w.diDalamRuangan)
  const durationS = (endMs - startMs) / 1000
  const { samples, rejected } = cleanHrSeries(w.hr.map((p) => ({ tS: p.t, bpm: p.bpm })))
  const coverage = hrCoverage(samples, durationS)
  const via = 'reported by Apple Health'

  const metrics: CanonicalWorkout['metrics'] = {}
  if (w.durasi > 0) {
    metrics.elapsedTime = metric(Math.round(w.durasi), 's',
      w.durationSource === 'source_field' ? 'measured' : 'derived',
      w.durationSource === 'source_field' ? `Session duration ${via}` : 'End minus start timestamp')
  }
  if (positive(w.jarakKm)) metrics.distance = metric(Math.round(w.jarakKm * 1000), 'm', 'measured', `Distance ${via}${environment === 'indoor' ? ' (indoor: from the watch, not GPS)' : ''}`)
  if (positive(w.paceSec) && sport !== 'cycle') metrics.avgPace = metric(w.paceSec, 's/km', 'derived', 'Duration over reported distance')
  if (positive(w.kecepatanKmh) && sport === 'cycle') metrics.avgSpeed = metric(w.kecepatanKmh, 'km/h', 'derived', 'Reported distance over duration')
  if (positive(w.avgHr)) metrics.avgHr = metric(w.avgHr, 'bpm', 'measured', `Average heart rate ${via}`)
  if (positive(w.maxHr)) metrics.maxHr = metric(w.maxHr, 'bpm', 'measured', `Maximum heart rate ${via}`)
  // Energi aktif Apple adalah estimasi model, bukan kalorimetri.
  if (positive(w.kcal)) metrics.activeEnergy = metric(w.kcal, 'kcal', 'estimated', `Active energy estimated by Apple from heart rate and motion`)
  if (positive(w.kadens)) metrics.cadence = metric(w.kadens, 'spm', 'measured', `Step cadence ${via}`)
  if (positive(w.langkah)) metrics.steps = metric(w.langkah, 'steps', 'measured', `Step count ${via}`)
  if (positive(w.hrr1)) metrics.hrr1 = metric(w.hrr1, 'bpm', 'derived', 'Drop in heart rate about 60 s after the session ended')

  const issues: string[] = []
  if (rejected) issues.push(`${rejected} heart-rate sample(s) rejected as implausible or duplicate`)
  if (w.durationSource === 'unknown') issues.push('Session duration could not be read from the source')

  return {
    schema: WORKOUT_SCHEMA,
    id: workoutId('apple_health_export', startMs, sport),
    sport,
    sourceName: w.nama,
    environment,
    startMs,
    endMs,
    source: { kind: 'apple_health_export', label: SOURCE_LABEL.apple_health_export, externalId: w.id },
    metrics,
    hr: samples,
    // Server membuang rute dari ekspor (store.ROUTE_KEYS); jalur ini tidak membawa koordinat.
    route: [],
    splits: [],
    laps: [],
    quality: { gps: 'none', hr: hrQuality(coverage, samples.length), hrCoverage: coverage, issues },
    limitations: [
      'Apple Watch heart rate during workouts is sampled every few seconds, not beat to beat.',
      'Route is not imported from Apple Health on this path.',
    ],
  }
}

// ── Adaptor: ringkasan GPS lama (GpsActivity) ───────────────────────────────

export function fromLegacyGpsActivity(a: GpsActivity): CanonicalWorkout | null {
  const startMs = Date.parse(a.at)
  if (!Number.isFinite(startMs) || !(a.durSec > 0)) return null
  const { sport } = classifySport(a.sportType || a.sport)
  const endMs = startMs + a.durSec * 1000
  const { samples, rejected } = cleanHrSeries((a.hrSamples ?? []).map((p) => ({ tS: p.s, bpm: p.bpm })))
  const coverage = hrCoverage(samples, a.durSec)

  const metrics: CanonicalWorkout['metrics'] = {
    movingTime: metric(Math.round(a.durSec), 's', 'derived', 'Moving time saved by the earlier GPS recorder'),
  }
  if (positive(a.distKm)) {
    metrics.distance = metric(Math.round(a.distKm * 1000), 'm', 'derived', 'Distance saved by the earlier GPS recorder')
    if (sport === 'cycle') metrics.avgSpeed = metric(round(a.distKm / (a.durSec / 3600), 1), 'km/h', 'derived', 'Distance over moving time')
    else metrics.avgPace = metric(Math.round(a.durSec / a.distKm), 's/km', 'derived', 'Moving time over distance')
  }
  if (positive(a.avgHr)) metrics.avgHr = metric(a.avgHr, 'bpm', 'user_reported', 'Average heart rate entered or synced with the summary')
  if (positive(a.maxHr)) metrics.maxHr = metric(a.maxHr, 'bpm', 'user_reported', 'Maximum heart rate entered or synced with the summary')
  // kcal 0 adalah sentinel "tidak tersedia" pada store lama: sengaja tidak dipetakan.

  return {
    schema: WORKOUT_SCHEMA,
    id: workoutId('legacy_gps_summary', startMs, sport),
    sport,
    sourceName: a.sport,
    environment: 'outdoor',
    startMs,
    endMs,
    source: { kind: 'legacy_gps_summary', label: SOURCE_LABEL.legacy_gps_summary, externalId: a.id },
    metrics,
    hr: samples,
    route: [],
    splits: [],
    laps: [],
    quality: { gps: 'none', hr: hrQuality(coverage, samples.length), hrCoverage: coverage, issues: rejected ? [`${rejected} heart-rate sample(s) rejected`] : [] },
    limitations: ['Only a summary was saved for this session: no route, splits or raw GPS fixes.'],
  }
}

// ── Batas privasi untuk model eksternal ─────────────────────────────────────

export interface ExternalWorkoutSummary {
  schema: typeof WORKOUT_SCHEMA
  sport: WorkoutSport
  environment: WorkoutEnvironment
  /** Tanggal lokal saja (YYYY-MM-DD) pada offset pengguna; jam dan lokasi tidak dibawa. */
  date: string
  durationS: number
  metrics: Partial<Record<MetricKey, MetricValue>>
  splits: { km: number; durationS: number; avgHrBpm?: number }[]
  quality: { gps: DataQuality; hr: DataQuality; hrCoverage?: number }
  limitations: string[]
}

/**
 * Bentuk yang boleh dikirim ke model bahasa eksternal: tanpa koordinat, tanpa
 * deret HR mentah, tanpa id sumber, tanpa jam mulai. Directive: "No raw GPS
 * trajectories sent to external language models."
 */
export function forExternalModel(w: CanonicalWorkout, tzOffsetMin: number): ExternalWorkoutSummary {
  if (!Number.isFinite(tzOffsetMin) || Math.abs(tzOffsetMin) > 14 * 60) throw new RangeError('forExternalModel: tzOffsetMin out of range')
  const date = new Date(w.startMs + tzOffsetMin * 60_000).toISOString().slice(0, 10)
  return {
    schema: w.schema,
    sport: w.sport,
    environment: w.environment,
    date,
    durationS: Math.round((w.endMs - w.startMs) / 1000),
    metrics: { ...w.metrics },
    splits: w.splits.map(({ km, durationS, avgHrBpm }) => ({ km, durationS, ...(avgHrBpm != null ? { avgHrBpm } : {}) })),
    quality: { gps: w.quality.gps, hr: w.quality.hr, hrCoverage: w.quality.hrCoverage },
    limitations: [...w.limitations],
  }
}

// ── Ekspor GPX 1.1 (milik pengguna, diunduh di perangkat) ──────────────────

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** HR terdekat dalam toleransi detik; undefined bila tidak ada yang cukup dekat. */
export function nearestHr(samples: readonly HrSample[], tS: number, toleranceS = 5): number | undefined {
  let lo = 0
  let hi = samples.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid].tS < tS) lo = mid + 1
    else hi = mid
  }
  let best: HrSample | undefined
  for (const i of [lo - 1, lo]) {
    const s = samples[i]
    if (s && Math.abs(s.tS - tS) <= toleranceS && (!best || Math.abs(s.tS - tS) < Math.abs(best.tS - tS))) best = s
  }
  return best?.bpm
}

/**
 * GPX 1.1 dengan HR (Garmin TrackPointExtension v1) bila ada sampel dalam 5 s.
 * Setiap segmen GPS menjadi <trkseg> sendiri supaya celah sinyal tidak digambar.
 * Mengembalikan null bila tidak ada rute.
 */
export function toGpx(w: CanonicalWorkout, name = 'PanaceaMed workout'): string | null {
  if (!w.route.length) return null
  const segments = new Map<number, RoutePoint[]>()
  for (const p of w.route) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue
    const list = segments.get(p.segment) ?? []
    list.push(p)
    segments.set(p.segment, list)
  }
  if (!segments.size) return null
  const gpxType = w.sport === 'cycle' ? 'cycling' : w.sport === 'walk' ? 'walking' : w.sport === 'run' ? 'running' : 'other'
  const segXml = [...segments.entries()].sort((a, b) => a[0] - b[0]).map(([, pts]) => {
    const body = pts.map((p) => {
      const time = new Date(w.startMs + p.tS * 1000).toISOString()
      const hr = nearestHr(w.hr, p.tS)
      const ele = Number.isFinite(p.altitudeM) ? `<ele>${round(p.altitudeM as number, 1)}</ele>` : ''
      const ext = hr != null ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>` : ''
      return `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}">${ele}<time>${time}</time>${ext}</trkpt>`
    }).join('\n')
    return `    <trkseg>\n${body}\n    </trkseg>`
  }).join('\n')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="PanaceaMed" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">',
    `  <metadata><name>${xmlEscape(name)}</name><time>${new Date(w.startMs).toISOString()}</time></metadata>`,
    `  <trk><name>${xmlEscape(name)}</name><type>${gpxType}</type>`,
    segXml,
    '  </trk>',
    '</gpx>',
  ].join('\n')
}

// ── Validasi struktural ─────────────────────────────────────────────────────

/** Daftar pelanggaran struktur; kosong = sah. Dipakai sebelum menyimpan/membaca. */
export function validateCanonicalWorkout(w: CanonicalWorkout): string[] {
  const out: string[] = []
  if (w.schema !== WORKOUT_SCHEMA) out.push('schema: unknown version')
  if (!Number.isFinite(w.startMs) || !Number.isFinite(w.endMs)) out.push('time: start/end must be finite')
  else if (w.endMs < w.startMs) out.push('time: end before start')
  for (const [k, m] of Object.entries(w.metrics) as [MetricKey, MetricValue][]) {
    if (!m || !Number.isFinite(m.value) || m.value < 0) out.push(`metric ${k}: value must be a finite non-negative number`)
    if (m && !m.method) out.push(`metric ${k}: method is required`)
  }
  for (let i = 1; i < w.hr.length; i++) {
    if (w.hr[i].tS <= w.hr[i - 1].tS) { out.push('hr: samples must be strictly increasing in time'); break }
  }
  if (w.hr.some((s) => s.bpm < HR_PLAUSIBLE_BPM.min || s.bpm > HR_PLAUSIBLE_BPM.max)) out.push('hr: sample outside plausible range')
  if (w.route.some((p) => !Number.isFinite(p.lat) || !Number.isFinite(p.lng) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180)) out.push('route: invalid coordinate')
  return out
}

// ── Gabungan sumber ─────────────────────────────────────────────────────────

function richness(w: CanonicalWorkout): number {
  return (w.route.length ? 4 : 0) + (w.hr.length ? 2 : 0) + (w.source.kind === 'legacy_gps_summary' ? 0 : 1)
}

/**
 * Satu sesi bisa tiba dari dua jalur (mis. rekaman GPS browser dan ringkasan
 * lamanya). Sesi dengan olahraga sama yang mulai dalam `windowMs` dianggap satu;
 * yang datanya lebih kaya (rute, lalu HR) dipertahankan. Terbaru di depan.
 */
export function dedupeWorkouts(lists: readonly (readonly CanonicalWorkout[])[], windowMs = 120_000): CanonicalWorkout[] {
  const all = lists.flat().slice().sort((a, b) => richness(b) - richness(a))
  const kept: CanonicalWorkout[] = []
  for (const w of all) {
    if (kept.some((k) => k.id === w.id || (k.sport === w.sport && Math.abs(k.startMs - w.startMs) <= windowMs))) continue
    kept.push(w)
  }
  return kept.sort((a, b) => b.startMs - a.startMs)
}
