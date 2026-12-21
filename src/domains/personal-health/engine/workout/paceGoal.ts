// Target Pace 4 dan perbandingan pada kondisi yang sebanding (Invictus Athletica).
//
// Pertanyaan yang dijawab, semuanya dari latihan kanonik yang benar-benar tercatat:
//   1. Berapa HR saya pada pace yang sama, dari waktu ke waktu? (matched pace)
//   2. Apakah efisiensi aerobik (kecepatan per denyut) membaik? (tren + ketidakpastian)
//   3. Pada lari stabil, berapa besar HR "lepas" dari pace di paruh kedua? (decoupling)
//   4. Seberapa dekat saya dengan 4:00/km pada jarak target? (prediksi rentang, bukan janji)
//
// Batas yang dipegang:
//   - hanya lari di luar ruang dengan jarak dari GPS/jam; treadmill tidak dicampur;
//   - suhu, kelembapan, tanjakan dan kurang tidur BELUM diukur di jalur ini,
//     jadi "sebanding" hanya berarti pace dan jenis sesi sebanding; itu dinyatakan;
//   - prediksi memakai rumus Riegel dengan rentang eksponen, bukan satu angka;
//   - tidak ada tanggal pencapaian bila datanya kurang atau tren tidak membaik.
// Murni: waktu "sekarang" datang dari parameter.

import type { CanonicalWorkout } from './canonicalWorkout'

export const PACE4_SEC_PER_KM = 240

/** Satu titik kerja-respon: pace dan HR rata-rata pada potongan latihan yang stabil. */
export interface EffortPoint {
  workoutId: string
  atMs: number
  paceSecPerKm: number
  avgHrBpm: number
  /** Kecepatan (m/menit) per denyut: naik = lebih efisien. */
  efficiency: number
  basis: 'km_split' | 'whole_session'
}

const DAY_MS = 86_400_000

export function isOutdoorRun(w: CanonicalWorkout): boolean {
  return w.sport === 'run' && w.environment === 'outdoor' && Number.isFinite(w.startMs)
}

export function efficiencyOf(paceSecPerKm: number, avgHrBpm: number): number {
  if (!(paceSecPerKm > 0) || !(avgHrBpm > 0)) throw new RangeError('efficiencyOf: pace and heart rate must be positive')
  const mPerMin = 60_000 / paceSecPerKm
  return Math.round((mPerMin / avgHrBpm) * 1000) / 1000
}

/**
 * Titik kerja-respon dari lari luar ruang. Split per km dipakai bila ada HR
 * per split (lebih tajam); kalau tidak, satu titik per sesi dari pace dan HR
 * rata-rata sesi. Km pertama dibuang: HR belum stabil saat pemanasan.
 */
export function effortPoints(workouts: readonly CanonicalWorkout[]): EffortPoint[] {
  const out: EffortPoint[] = []
  for (const w of workouts) {
    if (!isOutdoorRun(w)) continue
    const splits = w.splits.filter((s) => s.km > 1 && s.avgHrBpm != null && s.durationS > 0)
    if (splits.length) {
      for (const s of splits) {
        out.push({ workoutId: w.id, atMs: w.startMs, paceSecPerKm: s.durationS, avgHrBpm: s.avgHrBpm as number, efficiency: efficiencyOf(s.durationS, s.avgHrBpm as number), basis: 'km_split' })
      }
      continue
    }
    const pace = w.metrics.avgPace?.value
    const hr = w.metrics.avgHr?.value
    if (pace && hr && (w.metrics.distance?.value ?? 0) >= 2000) {
      out.push({ workoutId: w.id, atMs: w.startMs, paceSecPerKm: pace, avgHrBpm: hr, efficiency: efficiencyOf(pace, hr), basis: 'whole_session' })
    }
  }
  return out.sort((a, b) => a.atMs - b.atMs)
}

export interface MatchedPaceRow { workoutId: string; atMs: number; avgHrBpm: number; paceSecPerKm: number; n: number }

/**
 * HR pada pace yang sebanding (±toleransi detik/km), satu baris per sesi.
 * Turunnya HR pada pace yang sama dari waktu ke waktu = tanda adaptasi aerobik,
 * SELAMA cuaca, tidur dan rute juga sebanding (belum diukur di sini).
 */
export function hrAtMatchedPace(points: readonly EffortPoint[], paceSecPerKm: number, toleranceS = 10): MatchedPaceRow[] {
  if (!(paceSecPerKm > 0) || !(toleranceS > 0)) throw new RangeError('hrAtMatchedPace: pace and tolerance must be positive')
  const byWorkout = new Map<string, EffortPoint[]>()
  for (const p of points) {
    if (Math.abs(p.paceSecPerKm - paceSecPerKm) > toleranceS) continue
    const list = byWorkout.get(p.workoutId) ?? []
    list.push(p)
    byWorkout.set(p.workoutId, list)
  }
  return [...byWorkout.entries()].map(([workoutId, ps]) => ({
    workoutId,
    atMs: ps[0].atMs,
    avgHrBpm: Math.round(ps.reduce((a, p) => a + p.avgHrBpm, 0) / ps.length),
    paceSecPerKm: Math.round(ps.reduce((a, p) => a + p.paceSecPerKm, 0) / ps.length),
    n: ps.length,
  })).sort((a, b) => a.atMs - b.atMs)
}

export interface Trend {
  /** Perubahan per 7 hari. */
  slopePerWeek: number
  /** Setengah lebar selang ±2 SE dari kemiringan, per 7 hari. */
  uncertaintyPerWeek: number
  n: number
  spanDays: number
  verdict: 'improving' | 'flat_or_unclear' | 'worsening' | 'not_enough_data'
}

/**
 * Tren linier (kuadrat terkecil) nilai terhadap waktu. `higherIsBetter` menentukan
 * arah "membaik". Butuh ≥4 sesi berbeda dalam ≥14 hari; kalau selang ±2 SE
 * memuat nol, hasilnya "flat_or_unclear", bukan klaim membaik.
 */
export function linearTrend(rows: readonly { atMs: number; value: number }[], higherIsBetter: boolean): Trend {
  const n = rows.length
  const span = n ? (Math.max(...rows.map((r) => r.atMs)) - Math.min(...rows.map((r) => r.atMs))) / DAY_MS : 0
  if (n < 4 || span < 14) return { slopePerWeek: 0, uncertaintyPerWeek: 0, n, spanDays: Math.round(span), verdict: 'not_enough_data' }
  const xs = rows.map((r) => r.atMs / (7 * DAY_MS))
  const ys = rows.map((r) => r.value)
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let sxx = 0
  let sxy = 0
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my) }
  const slope = sxy / sxx
  const intercept = my - slope * mx
  let sse = 0
  for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2
  const se = Math.sqrt(sse / (n - 2) / sxx)
  const half = 2 * se
  const good = higherIsBetter ? slope - half > 0 : slope + half < 0
  const bad = higherIsBetter ? slope + half < 0 : slope - half > 0
  const r = (v: number) => Math.round(v * 1000) / 1000
  return { slopePerWeek: r(slope), uncertaintyPerWeek: r(half), n, spanDays: Math.round(span), verdict: good ? 'improving' : bad ? 'worsening' : 'flat_or_unclear' }
}

export interface Decoupling {
  /** (EF paruh pertama − EF paruh kedua) / EF paruh pertama × 100. */
  pct: number
  firstHalfEf: number
  secondHalfEf: number
  interpretation: 'coupled' | 'mild_drift' | 'large_drift'
}

/**
 * Decoupling aerobik pada satu lari stabil ≥ 30 menit dengan rute + HR.
 * Butuh jarak kumulatif per titik rute (perekam GPS PanaceaMed menyimpannya).
 * Batas 5% / 10% adalah ambang praktik pelatih ketahanan, bukan cut-off klinis.
 */
export function aerobicDecoupling(w: CanonicalWorkout): Decoupling | null {
  if (!isOutdoorRun(w) || w.hr.length < 20) return null
  const route = w.route.filter((p) => typeof p.cumM === 'number')
  if (route.length < 20) return null
  const t0 = Math.max(route[0].tS, w.hr[0].tS)
  const t1 = Math.min(route[route.length - 1].tS, w.hr[w.hr.length - 1].tS)
  if (t1 - t0 < 1800) return null
  const mid = (t0 + t1) / 2
  const distAt = (t: number): number => {
    let best = route[0]
    for (const p of route) { if (p.tS <= t) best = p; else break }
    return best.cumM as number
  }
  const half = (a: number, b: number) => {
    const meters = distAt(b) - distAt(a)
    const hrs = w.hr.filter((s) => s.tS >= a && s.tS <= b)
    if (meters <= 0 || !hrs.length) return null
    const hr = hrs.reduce((x, s) => x + s.bpm, 0) / hrs.length
    return ((meters / ((b - a) / 60)) / hr)
  }
  const e1 = half(t0, mid)
  const e2 = half(mid, t1)
  if (e1 == null || e2 == null) return null
  const pct = Math.round(((e1 - e2) / e1) * 1000) / 10
  return {
    pct,
    firstHalfEf: Math.round(e1 * 1000) / 1000,
    secondHalfEf: Math.round(e2 * 1000) / 1000,
    interpretation: pct < 5 ? 'coupled' : pct < 10 ? 'mild_drift' : 'large_drift',
  }
}

// ── Prediksi jarak target (Riegel) ──────────────────────────────────────────

/**
 * Riegel (1981): T2 = T1 × (D2/D1)^k, k ≈ 1,06 untuk lari. Variasi antarpelari
 * nyata, jadi dipakai rentang k 1,04–1,08 dan hasilnya disajikan sebagai rentang.
 */
export const RIEGEL_K = { low: 1.04, mid: 1.06, high: 1.08 } as const

export interface PacePrediction {
  targetKm: number
  basedOn: { workoutId: string; distanceKm: number; timeS: number; atMs: number }
  /** Pace prediksi (detik/km) untuk k rendah/tengah/tinggi. */
  paceSecPerKm: { best: number; mid: number; worst: number }
  gapToTargetSecPerKm: number
}

/**
 * Upaya terbaik dalam `windowDays` terakhir sebagai dasar prediksi. Hanya lari
 * luar ruang ≥ 3 km dengan waktu bergerak; ekstrapolasi lebih dari 4× jarak
 * dasar ditolak karena ketidakpastiannya terlalu lebar.
 */
export function predictTargetPace(workouts: readonly CanonicalWorkout[], targetKm: number, nowMs: number, windowDays = 42): PacePrediction | null {
  if (!Number.isFinite(targetKm) || !(targetKm > 0) || !Number.isFinite(nowMs)) throw new RangeError('predictTargetPace: targetKm must be positive and nowMs finite')
  let best: PacePrediction | null = null
  for (const w of workouts) {
    if (!isOutdoorRun(w) || w.startMs > nowMs || nowMs - w.startMs > windowDays * DAY_MS) continue
    const dKm = (w.metrics.distance?.value ?? 0) / 1000
    const t = w.metrics.movingTime?.value ?? w.metrics.elapsedTime?.value
    if (!Number.isFinite(dKm) || dKm < 3 || !t || !Number.isFinite(t) || t <= 0 || targetKm / dKm > 4) continue
    const at = (k: number) => Math.round((t * (targetKm / dKm) ** k) / targetKm)
    // For shorter targets the larger exponent produces the faster time.
    const low = at(RIEGEL_K.low)
    const high = at(RIEGEL_K.high)
    const p: PacePrediction = {
      targetKm,
      basedOn: { workoutId: w.id, distanceKm: Math.round(dKm * 100) / 100, timeS: Math.round(t), atMs: w.startMs },
      paceSecPerKm: { best: Math.min(low, high), mid: at(RIEGEL_K.mid), worst: Math.max(low, high) },
      gapToTargetSecPerKm: 0,
    }
    p.gapToTargetSecPerKm = p.paceSecPerKm.mid - PACE4_SEC_PER_KM
    if (!best || p.paceSecPerKm.mid < best.paceSecPerKm.mid) best = p
  }
  return best
}

export interface Pace4Status {
  targetKm: number
  prediction: PacePrediction | null
  efficiencyTrend: Trend
  /** Perkiraan minggu sampai 4:00/km pada jarak target, sebagai rentang; null = tidak diperkirakan. */
  weeksToTarget: { low: number; high: number } | null
  reasonNoEstimate?: string
  limitations: string[]
}

/**
 * Status Pace 4. Perkiraan waktu hanya bila: ada prediksi, efisiensi membaik
 * secara meyakinkan, dan tren pace dari prediksi mingguan membaik. Kalau
 * tidak, alasannya dinyatakan. Tidak pernah ada tanggal pasti.
 */
export function pace4Status(workouts: readonly CanonicalWorkout[], targetKm: number, nowMs: number): Pace4Status {
  const prediction = predictTargetPace(workouts, targetKm, nowMs)
  const points = effortPoints(workouts.filter((w) => w.startMs <= nowMs))
  const perSession = new Map<string, { atMs: number; sum: number; n: number }>()
  for (const p of points) {
    const r = perSession.get(p.workoutId) ?? { atMs: p.atMs, sum: 0, n: 0 }
    r.sum += p.efficiency; r.n++
    perSession.set(p.workoutId, r)
  }
  const efficiencyTrend = linearTrend([...perSession.values()].map((r) => ({ atMs: r.atMs, value: r.sum / r.n })), true)

  const limitations = [
    'Temperature, humidity, hills and sleep are not yet part of the comparison, so a hot or hilly day can look like lost fitness.',
    'Predictions use the Riegel formula with a range of exponents; individual runners differ.',
    'A timeline assumes the recent weekly improvement continues; improvement usually slows as fitness rises.',
  ]
  const base = { targetKm, prediction, efficiencyTrend, limitations }

  if (!prediction) return { ...base, weeksToTarget: null, reasonNoEstimate: 'No outdoor run of at least 3 km in the last 6 weeks to predict from.' }
  if (prediction.gapToTargetSecPerKm <= 0) return { ...base, weeksToTarget: { low: 0, high: 0 } }
  if (efficiencyTrend.verdict !== 'improving') {
    return { ...base, weeksToTarget: null, reasonNoEstimate: efficiencyTrend.verdict === 'not_enough_data'
      ? 'At least 4 runs over 2 weeks with heart rate are needed before estimating a timeline.'
      : 'Aerobic efficiency is not clearly improving yet, so no timeline is estimated.' }
  }

  // Pace prediksi per minggu dari upaya terbaik minggu itu.
  const weekly: { atMs: number; value: number }[] = []
  for (let wk = 0; wk < 12; wk++) {
    const end = nowMs - wk * 7 * DAY_MS
    const p = predictTargetPace(workouts.filter((w) => w.startMs <= end && end - w.startMs < 7 * DAY_MS), targetKm, end, 7)
    if (p) weekly.push({ atMs: end, value: p.paceSecPerKm.mid })
  }
  const paceTrend = linearTrend(weekly, false)
  if (paceTrend.verdict !== 'improving') {
    return { ...base, weeksToTarget: null, reasonNoEstimate: 'Predicted pace is not yet improving week to week, so no timeline is estimated.' }
  }
  const fast = Math.abs(paceTrend.slopePerWeek) + paceTrend.uncertaintyPerWeek
  const slow = Math.max(0.1, Math.abs(paceTrend.slopePerWeek) - paceTrend.uncertaintyPerWeek)
  const gap = prediction.gapToTargetSecPerKm
  return { ...base, weeksToTarget: { low: Math.ceil(gap / fast), high: Math.ceil(gap / slow) } }
}

export const PACE4_DISTANCES_KM = [5, 10, 21.1] as const

/**
 * Jarak target otomatis supaya pengguna tidak perlu mengisi apa pun:
 * jarak standar terdekat yang masih dekat dengan lari luar ruang terpanjang
 * dalam 6 minggu (>= 15 km -> 21,1; >= 7 km -> 10; selain itu 5). Pengguna
 * tetap bisa memilih jarak lain; pilihan itu yang dipakai.
 */
export function autoTargetKm(workouts: readonly CanonicalWorkout[], nowMs: number): (typeof PACE4_DISTANCES_KM)[number] {
  if (!Number.isFinite(nowMs)) throw new RangeError('autoTargetKm: nowMs must be finite')
  let longest = 0
  for (const w of workouts) {
    if (!isOutdoorRun(w) || w.startMs > nowMs || nowMs - w.startMs > 42 * DAY_MS) continue
    longest = Math.max(longest, (w.metrics.distance?.value ?? 0) / 1000)
  }
  return longest >= 15 ? 21.1 : longest >= 7 ? 10 : 5
}

