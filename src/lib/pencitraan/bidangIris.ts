// Bidang iris dengan enam derajat kebebasan, dalam mm ruang pasien (LPS).
//
// Pose disimpan sebagai angka mutlak — bidang dasar, tiga sudut, tiga geseran —
// bukan sebagai akumulasi langkah, supaya penggeser di layar, papan ketik, dan
// resep yang disimpan selalu menghasilkan bidang yang sama persis.
//
//   u = arah ke kanan layar, v = arah ke bawah layar, n = u × v (normal bidang).
//   Bidang dasar mengikuti konvensi tampilan radiologi: aksial dilihat dari
//   kaki (kiri pasien di kanan layar), koronal dilihat dari depan, sagital
//   dengan anterior di kiri layar.
//
// Putaran terjadi di sekitar pusat volume; geser n mendorong bidang menembus
// volume; geser u/v hanya menggeser bingkai pandang di dalam bidang yang sama.
import { indeksKePasien, kali, kurang, pusatVolume, satuan, silang, tambah, titik, type RuangPasien, type V3 } from './ruangPasien'

export type BidangDasar = 'aksial' | 'koronal' | 'sagital'

export interface PoseIris {
  dasar: BidangDasar
  /** Miring (sekitar u), putar (sekitar v), guling (sekitar n), derajat. */
  sudut: V3
  /** Geser sepanjang u, v, n dalam mm, dari pusat volume. */
  geserMm: V3
}

export interface BidangIris {
  pusat: V3
  u: V3
  v: V3
  n: V3
}

export const POSE_AWAL: PoseIris = { dasar: 'aksial', sudut: [0, 0, 0], geserMm: [0, 0, 0] }

const DASAR: Record<BidangDasar, { u: V3; v: V3 }> = {
  aksial: { u: [1, 0, 0], v: [0, 1, 0] },
  koronal: { u: [1, 0, 0], v: [0, 0, -1] },
  sagital: { u: [0, 1, 0], v: [0, 0, -1] },
}

/** Rumus Rodrigues: putar x mengelilingi sumbu satuan k sebesar sudut (radian). */
export function putarSekitar(x: V3, k: V3, rad: number): V3 {
  const c = Math.cos(rad), s = Math.sin(rad)
  return tambah(tambah(kali(x, c), kali(silang(k, x), s)), kali(k, titik(k, x) * (1 - c)))
}

const rad = (d: number) => (d * Math.PI) / 180

/** Bidang dari pose: putaran intrinsik u → v → n, lalu geseran dalam bingkai akhir. */
export function bidangDariPose(p: PoseIris, pusatVolume: V3): BidangIris {
  let { u, v } = DASAR[p.dasar]
  const [miring, putar, guling] = p.sudut
  v = putarSekitar(v, u, rad(miring))
  u = putarSekitar(u, v, rad(putar))
  const n0 = satuan(silang(u, v))
  u = putarSekitar(u, n0, rad(guling))
  v = putarSekitar(v, n0, rad(guling))
  // Ortonormalkan ulang supaya galat pembulatan tidak menumpuk.
  u = satuan(u)
  const n = satuan(silang(u, v))
  v = satuan(silang(n, u))
  const [gu, gv, gn] = p.geserMm
  const pusat = tambah(tambah(tambah(pusatVolume, kali(u, gu)), kali(v, gv)), kali(n, gn))
  return { pusat, u, v, n }
}

/** Titik di bidang pada koordinat bidang (s ke kanan, t ke bawah), mm. */
export function titikPadaBidang(b: BidangIris, s: number, t: number, kedalamanMm = 0): V3 {
  return tambah(tambah(tambah(b.pusat, kali(b.u, s)), kali(b.v, t)), kali(b.n, kedalamanMm))
}

/** Koordinat bidang (s, t) dan jarak tegak lurus d sebuah titik mm. */
export function proyeksiKeBidang(b: BidangIris, p: V3): { s: number; t: number; d: number } {
  const r: V3 = [p[0] - b.pusat[0], p[1] - b.pusat[1], p[2] - b.pusat[2]]
  return { s: titik(r, b.u), t: titik(r, b.v), d: titik(r, b.n) }
}

/** Sisi yang dipertahankan: titik dengan d ≤ 0 (di belakang bidang dilihat dari arah n). */
export function dipertahankanBidang(b: BidangIris, p: V3): boolean {
  return proyeksiKeBidang(b, p).d <= 0
}

/** Batas wajar penggeser: sudut ±90°, geser ±setengah diagonal volume. */
export function jepitPose(p: PoseIris, setengahDiagonalMm: number): PoseIris {
  const j = (x: number, m: number) => (Number.isFinite(x) ? Math.max(-m, Math.min(m, x)) : 0)
  return {
    dasar: p.dasar,
    sudut: [j(p.sudut[0], 90), j(p.sudut[1], 90), j(p.sudut[2], 180)],
    geserMm: [j(p.geserMm[0], setengahDiagonalMm), j(p.geserMm[1], setengahDiagonalMm), j(p.geserMm[2], setengahDiagonalMm)],
  }
}

/** Bidang potong di ruang kotak ternormalisasi [-0.5, 0.5]^3 — siap untuk shader VolumeDicom3D. */
export interface BidangPotongKotak {
  aktif: boolean
  normal: V3
  jarak: number
}

/** Titik di ruang kotak 3D [-0.5, 0.5]^3 → posisi mm ruang pasien (identik dengan sinkronMpr3d). */
export function titikKotakKePasien(r: RuangPasien, p: V3): V3 {
  return indeksKePasien(
    r,
    (p[0] + 0.5) * r.dim[0] - 0.5,
    (p[1] + 0.5) * r.dim[1] - 0.5,
    (p[2] + 0.5) * r.dim[2] - 0.5,
  )
}

/**
 * Proyeksi bidang potong ruang pasien (anisotropik, IOP DICOM, dan gantry miring)
 * ke ruang kotak tekstur [-0.5, 0.5]^3 sehingga dot(p, normal) <= jarak ekuivalen
 * secara aljabar dengan (X(p) - b.pusat) · b.n <= 0 (atau >= 0 bila balik=true).
 */
export function bidangPotongDariBidang(r: RuangPasien, b: BidangIris, balik = false): BidangPotongKotak {
  const pusatVol = pusatVolume(r)
  const mx = r.dim[0] * titik(r.langkahI, b.n)
  const my = r.dim[1] * titik(r.langkahJ, b.n)
  const mz = r.dim[2] * titik(r.langkahK, b.n)
  const len = Math.hypot(mx, my, mz)
  if (!Number.isFinite(len) || !(len > 1e-12)) {
    return { aktif: false, normal: [0, 0, 1], jarak: 0 }
  }
  const s = balik ? -1 : 1
  const normal: V3 = [(s * mx) / len, (s * my) / len, (s * mz) / len]
  const jarak = (s * titik(kurang(b.pusat, pusatVol), b.n)) / len
  if (!Number.isFinite(jarak)) {
    return { aktif: false, normal: [0, 0, 1], jarak: 0 }
  }
  return { aktif: true, normal, jarak }
}

/** Turunkan bidang potong ruang kotak 3D langsung dari pose irisan miring 6-DoF. */
export function bidangPotongDariPose(r: RuangPasien, pose: PoseIris, balik = false): BidangPotongKotak {
  return bidangPotongDariBidang(r, bidangDariPose(pose, pusatVolume(r)), balik)
}

/** Pose dari resep JSON: hanya bentuk yang sah yang diterima, selainnya null. */
export function poseDariJson(x: unknown): PoseIris | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const v3 = (a: unknown): V3 | null =>
    Array.isArray(a) && a.length === 3 && a.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [a[0], a[1], a[2]] : null
  const dasar = o.dasar
  const sudut = v3(o.sudut), geserMm = v3(o.geserMm)
  if ((dasar !== 'aksial' && dasar !== 'koronal' && dasar !== 'sagital') || !sudut || !geserMm) return null
  return { dasar, sudut, geserMm }
}
