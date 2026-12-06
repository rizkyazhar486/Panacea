// Deterministic 3D volumetric region-growing segmentation & calibrated physical geometry.
// Operates strictly on actual Float32 voxel values and physical voxel spacing (mm).
// Distinguishes calibrated physical measurements (mmSah === true) from uncalibrated voxel counts.
import type { VolumeMpr } from '../dicomMpr'
import type { KursorVoksel } from '../sinkronMpr3d'
import { buatRuangPasien } from './ruangPasien'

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
