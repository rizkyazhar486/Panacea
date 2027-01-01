// Perbandingan dua lari terakhir (Personal Run Review, 2026-12-18).
//
// Logika murni di balik panel "Perubahan sejak lari sebelumnya" di
// CatatanLatihan. Dipisah dari komponen supaya bisa diuji dengan angka yang
// diketahui. Aturannya sengaja ketat:
//   - tanpa pace, HR rata-rata atau jarak di salah satu sesi: tidak dibandingkan;
//   - lingkungan berbeda (dalam vs luar ruangan) atau selisih jarak > 10%:
//     tidak dibandingkan;
//   - selisih yang keluar hanya selisih antar-sesi, bukan sebab-akibat.
// Murni: tanpa DOM dan tanpa jam sistem.

export type RunDeltaSession = {
  id: string
  /** Detik per km, bilangan bulat. */
  paceSec: number | null
  /** bpm, bilangan bulat. */
  avgHr: number | null
  jarakKm: number | null
  indoor: boolean | null
}

export type RunDeltaResult =
  | { kind: 'insufficient' }
  | { kind: 'not_comparable' }
  | { kind: 'delta'; paceDeltaSec: number; hrDeltaBpm: number }

/** Selisih jarak relatif terbesar yang masih dianggap sebanding. */
export const RUN_DELTA_MAX_DISTANCE_GAP = 0.1

/** Label aktivitas yang dianggap lari (Apple Health dan entri tangan). */
export const RUN_LABEL_PATTERN = /^(?:(?:outdoor|indoor|easy|tempo) )?(?:run|running|lari)(?: (?:outdoor|indoor|treadmill|santai))?$/i

export function isRunLabel(label: string): boolean {
  return RUN_LABEL_PATTERN.test(label)
}

export function compareRunPair(latest: RunDeltaSession, previous: RunDeltaSession): RunDeltaResult {
  const { paceSec: p1, avgHr: h1, jarakKm: d1, indoor: i1 } = latest
  const { paceSec: p0, avgHr: h0, jarakKm: d0, indoor: i0 } = previous
  if (p1 === null || p0 === null || h1 === null || h0 === null ||
      d1 === null || d0 === null || latest.id === previous.id) {
    return { kind: 'insufficient' }
  }
  if ((i1 !== null && i0 !== null && i1 !== i0) ||
      Math.abs(d1 - d0) / Math.max(d1, d0) > RUN_DELTA_MAX_DISTANCE_GAP) {
    return { kind: 'not_comparable' }
  }
  return { kind: 'delta', paceDeltaSec: p1 - p0, hrDeltaBpm: h1 - h0 }
}

export function runDeltaText(paceDeltaSec: number, hrDeltaBpm: number): { pace: string; hr: string } {
  const pace = paceDeltaSec === 0 ? 'pace sama'
    : `pace ${Math.abs(paceDeltaSec)} dtk/km lebih ${paceDeltaSec < 0 ? 'cepat' : 'lambat'}`
  const hr = hrDeltaBpm === 0 ? 'HR rata-rata sama'
    : `HR rata-rata ${Math.abs(hrDeltaBpm)} bpm lebih ${hrDeltaBpm < 0 ? 'rendah' : 'tinggi'}`
  return { pace, hr }
}

/** Bagian ImportedWorkout yang dibaca di sini (Apple Health via Health Auto Export). */
export type RunDeltaSource = {
  id: string
  nama: string
  mulai: string
  jarakKm?: number
  paceSec?: number
  avgHr?: number
  diDalamRuangan?: boolean
}

const namaRapi = (v: unknown) => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''
const positif = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null

export function toRunDeltaSession(x: RunDeltaSource): RunDeltaSession {
  const pace = positif(x.paceSec)
  const hr = positif(x.avgHr)
  return {
    id: x.id,
    paceSec: pace === null ? null : Math.round(pace),
    avgHr: hr === null ? null : Math.round(hr),
    jarakKm: positif(x.jarakKm),
    indoor: typeof x.diDalamRuangan === 'boolean' ? x.diDalamRuangan : null,
  }
}

/**
 * Dua lari impor terbaru dengan nama aktivitas yang sama, terbaru dulu.
 * Sesi yang dimulai setelah `nowMs` diabaikan. null bila belum ada dua.
 */
export function latestRunPair(list: readonly RunDeltaSource[], nowMs: number): [RunDeltaSession, RunDeltaSession] | null {
  const runs = list
    .filter((x) => { const t = Date.parse(x.mulai); return Number.isFinite(t) && t <= nowMs && isRunLabel(namaRapi(x.nama)) })
    .sort((a, b) => Date.parse(b.mulai) - Date.parse(a.mulai))
  if (!runs.length) return null
  const kunci = namaRapi(runs[0].nama).toLocaleLowerCase()
  const sama = runs.filter((x) => namaRapi(x.nama).toLocaleLowerCase() === kunci)
  return sama.length >= 2 ? [toRunDeltaSession(sama[0]), toRunDeltaSession(sama[1])] : null
}
