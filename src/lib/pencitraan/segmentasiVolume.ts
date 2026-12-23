// Deterministic 3D volumetric region-growing segmentation & calibrated physical geometry.
// Operates strictly on actual Float32 voxel values and physical voxel spacing (mm).
// Distinguishes calibrated physical measurements (mmSah === true) from uncalibrated voxel counts.
import type { VolumeMpr } from '../dicomMpr'
import type { KursorVoksel } from '../sinkronMpr3d'
import type { BidangMpr } from '../dicomMpr'
import { balikanRuang, buatRuangPasien, indeksKePasien, pasienKeIndeks, type RuangPasien, type V3 } from './ruangPasien'
import { titikPadaBidang, type BidangIris } from './bidangIris'
import type { HasilIris } from './irisMiring'

export interface HasilSegmentasi3D {
  readonly ok: true
  readonly labelNama: string
  readonly seed: KursorVoksel
  readonly ambangBawah: number
  readonly ambangAtas: number
  readonly jumlahVoksel: number
  readonly vokselVolumeMm3: number
  /** Physical volume in cm³ (mL). Null if physical spacing was assumed rather than declared. */
  readonly volumeCm3: number | null
  /** Cross-sectional area on seed axial slice (mm²). Null if spacing not calibrated. */
  readonly luasIrisanSeedMm2: number | null
  /** Exposed 6-neighbor boundary surface area (mm²). Null if spacing not calibrated. */
  readonly luasPermukaanMm2: number | null
  readonly rataIntensitas: number
  readonly minIntensitas: number
  readonly maksIntensitas: number
  readonly batasVoksel: {
    readonly minX: number; readonly maxX: number
    readonly minY: number; readonly maxY: number
    readonly minZ: number; readonly maxZ: number
  }
  readonly terpotongBatas: boolean
  readonly mmSah: boolean
  readonly provenance: 'COMPUTED_FROM_VOLUME_VOXELS'
  readonly mask: Uint8Array
}

export type SegmentasiHasil =
  | HasilSegmentasi3D
  | { readonly ok: false; readonly alasan: string }

const DEFAULT_MAX_VOXELS = 500_000

/**
 * 6-connected breadth-first 3D region growing from a voxel seed within [bawah, atas].
 */
export function tumbuhWilayah3D(
  volume: VolumeMpr,
  seed: KursorVoksel,
  opsi: { bawah: number; atas: number; labelNama?: string; maksVoksel?: number },
): SegmentasiHasil {
  const { kolom: nx, baris: ny, kedalaman: nz } = volume
  const sx = Math.round(seed.x), sy = Math.round(seed.y), sz = Math.round(seed.z)
  if (sx < 0 || sx >= nx || sy < 0 || sy >= ny || sz < 0 || sz >= nz) {
    return { ok: false, alasan: 'Seed voxel lies outside the loaded volume bounds.' }
  }
  if (!Number.isFinite(opsi.bawah) || !Number.isFinite(opsi.atas) || opsi.atas < opsi.bawah) {
    return { ok: false, alasan: 'Invalid intensity threshold range.' }
  }

  const sliceSize = nx * ny
  const seedVal = volume.irisan[sz].nilai[sy * nx + sx]
  if (!Number.isFinite(seedVal) || seedVal < opsi.bawah || seedVal > opsi.atas) {
    return {
      ok: false,
      alasan: `Seed voxel intensity (${Number.isFinite(seedVal) ? seedVal.toFixed(1) : 'NaN'}) lies outside [${opsi.bawah.toFixed(1)}, ${opsi.atas.toFixed(1)}].`,
    }
  }

  const cap = Math.max(1, Math.min(opsi.maksVoksel ?? DEFAULT_MAX_VOXELS, nx * ny * nz))
  const total = sliceSize * nz
  const mask = new Uint8Array(total)
  const queue = new Int32Array(Math.min(total, cap + 6))
  let head = 0
  let tail = 0

  const startIdx = sz * sliceSize + sy * nx + sx
  mask[startIdx] = 1
  queue[tail++] = startIdx

  let count = 0
  let seedSliceCount = 0
  let sumVal = 0
  let minVal = Infinity
  let maxVal = -Infinity
  let minX = sx, maxX = sx, minY = sy, maxY = sy, minZ = sz, maxZ = sz
  let terpotongBatas = false

  while (head < tail) {
    const idx = queue[head++]
    const z = Math.floor(idx / sliceSize)
    const rem = idx - z * sliceSize
    const y = Math.floor(rem / nx)
    const x = rem - y * nx

    const v = volume.irisan[z].nilai[rem]
    count++
    if (z === sz) seedSliceCount++
    sumVal += v
    if (v < minVal) minVal = v
    if (v > maxVal) maxVal = v
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z

    if (count >= cap) {
      terpotongBatas = head < tail
      break
    }

    const tryPush = (nx2: number, ny2: number, nz2: number) => {
      if (nx2 < 0 || nx2 >= nx || ny2 < 0 || ny2 >= ny || nz2 < 0 || nz2 >= nz) return
      const nIdx = nz2 * sliceSize + ny2 * nx + nx2
      if (mask[nIdx]) return
      const nv = volume.irisan[nz2].nilai[ny2 * nx + nx2]
      if (!Number.isFinite(nv) || nv < opsi.bawah || nv > opsi.atas) return
      if (tail >= cap) {
        terpotongBatas = true
        return
      }
      mask[nIdx] = 1
      queue[tail++] = nIdx
    }

    tryPush(x + 1, y, z)
    tryPush(x - 1, y, z)
    tryPush(x, y + 1, z)
    tryPush(x, y - 1, z)
    tryPush(x, y, z + 1)
    tryPush(x, y, z - 1)
  }

  const dx = volume.jarakKolomMm
  const dy = volume.jarakBarisMm
  const dz = volume.jarakIrisMm
  const mmSah = buatRuangPasien(volume).mmSah

  // Compute exact 6-neighbor exposed face surface area across bounding box
  let faceXY = 0
  let faceXZ = 0
  let faceYZ = 0
  for (let z = minZ; z <= maxZ; z++) {
    for (let y = minY; y <= maxY; y++) {
      const base = z * sliceSize + y * nx
      for (let x = minX; x <= maxX; x++) {
        const i = base + x
        if (!mask[i]) continue
        if (x === 0 || !mask[i - 1]) faceYZ++
        if (x === nx - 1 || !mask[i + 1]) faceYZ++
        if (y === 0 || !mask[i - nx]) faceXZ++
        if (y === ny - 1 || !mask[i + nx]) faceXZ++
        if (z === 0 || !mask[i - sliceSize]) faceXY++
        if (z === nz - 1 || !mask[i + sliceSize]) faceXY++
      }
    }
  }

  const vokselVolumeMm3 = dx * dy * dz
  const volumeCm3 = mmSah ? (count * vokselVolumeMm3) / 1000 : null
  const luasIrisanSeedMm2 = mmSah ? seedSliceCount * dx * dy : null
  const luasPermukaanMm2 = mmSah ? faceXY * (dx * dy) + faceXZ * (dx * dz) + faceYZ * (dy * dz) : null

  return {
    ok: true,
    labelNama: opsi.labelNama?.trim() || 'Threshold Region',
    seed: { x: sx, y: sy, z: sz },
    ambangBawah: opsi.bawah,
    ambangAtas: opsi.atas,
    jumlahVoksel: count,
    vokselVolumeMm3,
    volumeCm3,
    luasIrisanSeedMm2,
    luasPermukaanMm2,
    rataIntensitas: sumVal / count,
    minIntensitas: minVal,
    maksIntensitas: maxVal,
    batasVoksel: { minX, maxX, minY, maxY, minZ, maxZ },
    terpotongBatas,
    mmSah,
    provenance: 'COMPUTED_FROM_VOLUME_VOXELS',
    mask,
  }
}

export interface RiwayatSegmentasi {
  readonly masaLalu: readonly HasilSegmentasi3D[]
  readonly aktif: HasilSegmentasi3D | null
  readonly masaDepan: readonly HasilSegmentasi3D[]
}

export const RIWAYAT_SEGMENTASI_AWAL: RiwayatSegmentasi = { masaLalu: [], aktif: null, masaDepan: [] }

export function catatSegmentasi(r: RiwayatSegmentasi, baru: HasilSegmentasi3D, maks = 12): RiwayatSegmentasi {
  const masaLalu = r.aktif ? [...r.masaLalu.slice(-(maks - 1)), r.aktif] : r.masaLalu
  return { masaLalu, aktif: baru, masaDepan: [] }
}

export function urungkanSegmentasi(r: RiwayatSegmentasi): RiwayatSegmentasi {
  if (r.masaLalu.length === 0) return r
  const sebelumnya = r.masaLalu[r.masaLalu.length - 1]
  return {
    masaLalu: r.masaLalu.slice(0, -1),
    aktif: sebelumnya,
    masaDepan: r.aktif ? [r.aktif, ...r.masaDepan] : r.masaDepan,
  }
}

export function ulangiSegmentasi(r: RiwayatSegmentasi): RiwayatSegmentasi {
  if (r.masaDepan.length === 0) return r
  const berikutnya = r.masaDepan[0]
  return {
    masaLalu: r.aktif ? [...r.masaLalu, r.aktif] : r.masaLalu,
    aktif: berikutnya,
    masaDepan: r.masaDepan.slice(1),
  }
}
/** Converts hex colour (#rrggbb) to [r, g, b] tuple for canvas labelmap blending. */
export function hexKeRgb(hex: string): readonly [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  if (!m) return [6, 182, 212]
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
}

/** Extracts a 2D binary overlay mask aligned with ambilIrisanMpr(volume, bidang, kursor). */
export function ambilMaskerIrisanMpr(
  mask: Uint8Array,
  volume: VolumeMpr,
  bidang: BidangMpr,
  kursor: KursorVoksel,
): Uint8Array {
  const { kolom: nx, baris: ny, kedalaman: nz } = volume
  const sliceSize = nx * ny
  const cx = Math.max(0, Math.min(nx - 1, Math.round(kursor.x)))
  const cy = Math.max(0, Math.min(ny - 1, Math.round(kursor.y)))
  const cz = Math.max(0, Math.min(nz - 1, Math.round(kursor.z)))
  if (bidang === 'source') {
    const out = new Uint8Array(sliceSize)
    const base = cz * sliceSize
    for (let i = 0; i < sliceSize; i++) out[i] = mask[base + i]
    return out
  }
  if (bidang === 'cross-row') {
    const out = new Uint8Array(nx * nz)
    for (let z = 0; z < nz; z++) {
      const dst = z * nx
      const src = z * sliceSize + cy * nx
      for (let x = 0; x < nx; x++) out[dst + x] = mask[src + x]
    }
    return out
  }
  const out = new Uint8Array(ny * nz)
  for (let z = 0; z < nz; z++) {
    const dst = z * ny
    const base = z * sliceSize
    for (let y = 0; y < ny; y++) out[dst + y] = mask[base + y * nx + cx]
  }
  return out
}

/** Resamples a 3D binary labelmap onto an arbitrary 6-DoF oblique slice plane. */
export function sampelMaskerIrisMiring(
  mask: Uint8Array,
  volume: VolumeMpr,
  ruang: RuangPasien,
  bidang: BidangIris,
  hasil: Pick<HasilIris, 'lebar' | 'tinggi' | 'mmPerPiksel'>,
): Uint8Array {
  const { lebar, tinggi, mmPerPiksel } = hasil
  const out = new Uint8Array(lebar * tinggi)
  const inv = balikanRuang(ruang)
  if (!inv) return out
  const nx = volume.kolom, ny = volume.baris, nz = volume.kedalaman, sliceSize = nx * ny
  const fovMm = lebar * mmPerPiksel
  const awal = pasienKeIndeks(ruang, inv, titikPadaBidang(bidang, -fovMm / 2 + mmPerPiksel / 2, -fovMm / 2 + mmPerPiksel / 2))
  const delta = (arah: V3, s: number): V3 =>
    pasienKeIndeks(ruang, inv, [ruang.asal[0] + arah[0] * s, ruang.asal[1] + arah[1] * s, ruang.asal[2] + arah[2] * s])
  const du = delta(bidang.u, mmPerPiksel), dv = delta(bidang.v, mmPerPiksel)
  for (let y = 0; y < tinggi; y++) {
    const row = y * lebar
    for (let x = 0; x < lebar; x++) {
      const i = Math.round(awal[0] + x * du[0] + y * dv[0])
      const j = Math.round(awal[1] + x * du[1] + y * dv[1])
      const k = Math.round(awal[2] + x * du[2] + y * dv[2])
      if (i < 0 || i >= nx || j < 0 || j >= ny || k < 0 || k >= nz) continue
      if (mask[k * sliceSize + j * nx + i]) out[row + x] = 1
    }
  }
  return out
}

export interface HasilEksporStl {
  readonly stlText: string
  readonly jumlahSegitiga: number
  readonly terpotongSegitiga: boolean
  readonly mmSah: boolean
}

const MAX_STL_TRIANGLES = 120_000

/**
 * Extracts a watertight ASCII STL triangle mesh from exposed 6-neighbor voxel faces
 * in patient-space millimetres (educational / CAD-CAE research export; not for clinical implants).
 */
export function eksporStlDariMasker(hasil: HasilSegmentasi3D, volume: VolumeMpr): HasilEksporStl {
  const ruang = buatRuangPasien(volume)
  const { kolom: nx, baris: ny, kedalaman: nz } = volume
  const sliceSize = nx * ny
  const safeName = hasil.labelNama.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) || 'panacea_segment'
  const lines: string[] = [`solid ${safeName}`]
  let triCount = 0
  let truncated = false

  const pt = (i: number, j: number, k: number): V3 => indeksKePasien(ruang, i - 0.5, j - 0.5, k - 0.5)
  const emitQuad = (n: V3, a: V3, b: V3, c: V3, d: V3) => {
    if (triCount + 2 > MAX_STL_TRIANGLES) { truncated = true; return }
    const f = (v: V3) => `${v[0].toFixed(3)} ${v[1].toFixed(3)} ${v[2].toFixed(3)}`
    lines.push(
      `facet normal ${n[0]} ${n[1]} ${n[2]}`,
      'outer loop', `vertex ${f(a)}`, `vertex ${f(b)}`, `vertex ${f(c)}`, 'endloop', 'endfacet',
      `facet normal ${n[0]} ${n[1]} ${n[2]}`,
      'outer loop', `vertex ${f(a)}`, `vertex ${f(c)}`, `vertex ${f(d)}`, 'endloop', 'endfacet',
    )
    triCount += 2
  }

  const { minX, maxX, minY, maxY, minZ, maxZ } = hasil.batasVoksel
  for (let z = minZ; z <= maxZ && !truncated; z++) {
    for (let y = minY; y <= maxY && !truncated; y++) {
      const base = z * sliceSize + y * nx
      for (let x = minX; x <= maxX && !truncated; x++) {
        const idx = base + x
        if (!hasil.mask[idx]) continue
        if (x === 0 || !hasil.mask[idx - 1]) emitQuad([-1, 0, 0], pt(x, y, z), pt(x, y, z + 1), pt(x, y + 1, z + 1), pt(x, y + 1, z))
        if (x === nx - 1 || !hasil.mask[idx + 1]) emitQuad([1, 0, 0], pt(x + 1, y, z), pt(x + 1, y + 1, z), pt(x + 1, y + 1, z + 1), pt(x + 1, y, z + 1))
        if (y === 0 || !hasil.mask[idx - nx]) emitQuad([0, -1, 0], pt(x, y, z), pt(x + 1, y, z), pt(x + 1, y, z + 1), pt(x, y, z + 1))
        if (y === ny - 1 || !hasil.mask[idx + nx]) emitQuad([0, 1, 0], pt(x, y + 1, z), pt(x, y + 1, z + 1), pt(x + 1, y + 1, z + 1), pt(x + 1, y + 1, z))
        if (z === 0 || !hasil.mask[idx - sliceSize]) emitQuad([0, 0, -1], pt(x, y, z), pt(x, y + 1, z), pt(x + 1, y + 1, z), pt(x + 1, y, z))
        if (z === nz - 1 || !hasil.mask[idx + sliceSize]) emitQuad([0, 0, 1], pt(x, y, z + 1), pt(x + 1, y, z + 1), pt(x + 1, y + 1, z + 1), pt(x, y + 1, z + 1))
      }
    }
  }
  lines.push(`endsolid ${safeName}`)
  return { stlText: lines.join('\n'), jumlahSegitiga: triCount, terpotongSegitiga: truncated, mmSah: hasil.mmSah }
}
