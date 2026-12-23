// True NIfTI-1.1 (.nii / .nii.gz) 3D & 4D time-resolved V(x,y,z,t) volumetric decoder.
// Decodes 348-byte NIfTI-1 headers (little- or big-endian), validates dimensions,
// voxel/temporal spacing, datatype, and byte length fail-closed, applies scl_slope/scl_inter,
// and parses NIfTI sform (method 3) or qform (method 2) RAS affines into canonical DICOM LPS.
// When neither affine is present, orientation stays 'lokal' fail-closed (no L/R/A/P guessing).
import type { Citra } from '../dicom'
import type { HasilVolumeMpr, VolumeMpr } from '../dicomMpr'
import { kali, panjang, rasKeLps, satuan, silang, tambah, titik, type V3 } from './ruangPasien'

const NIFTI1_HEADER_BYTES = 348
const MAX_AXIS_DIM = 1024
const MAX_TOTAL_VOXELS = 512 * 512 * 512
const MAX_TIME_FRAMES = 32

const SUPPORTED_DATATYPES: Readonly<Record<number, { bytes: number; label: string }>> = {
  2: { bytes: 1, label: 'UINT8' },
  4: { bytes: 2, label: 'INT16' },
  8: { bytes: 4, label: 'INT32' },
  16: { bytes: 4, label: 'FLOAT32' },
  64: { bytes: 8, label: 'FLOAT64' },
  512: { bytes: 2, label: 'UINT16' },
}

export type SumberKoordinatNifti = 'nifti_sform_ras_to_lps' | 'nifti_qform_ras_to_lps' | 'nifti_voxel_local'

export type HasilVolumeNifti4D =
  | {
      readonly ok: true
      readonly bingkaiWaktu: readonly VolumeMpr[]
      readonly jumlahWaktu: number
      readonly terpotongWaktu: boolean
      readonly selangWaktuDetik: number | null
      readonly sumberKoordinat: SumberKoordinatNifti
      readonly rasToLpsApplied: boolean
    }
  | { readonly ok: false; readonly alasan: string }

interface AfineNiftiLps {
  readonly sumber: SumberKoordinatNifti
  readonly asalLps: V3 | null
  readonly langkahILps: V3 | null
  readonly langkahJLps: V3 | null
  readonly langkahKLps: V3 | null
  readonly jarakKolomMm: number
  readonly jarakBarisMm: number
  readonly jarakIrisMm: number
  readonly mmSah: boolean
}

function ekstrakAfineNiftiLps(
  view: DataView,
  littleEndian: boolean,
  dx: number,
  dy: number,
  dz: number,
  spacingValid: boolean,
): AfineNiftiLps {
  const qfac = view.getFloat32(76, littleEndian) < 0 ? -1 : 1
  const qformCode = view.getInt16(252, littleEndian)
  const sformCode = view.getInt16(254, littleEndian)

  if (sformCode > 0) {
    const sx = [view.getFloat32(280, littleEndian), view.getFloat32(284, littleEndian), view.getFloat32(288, littleEndian), view.getFloat32(292, littleEndian)]
    const sy = [view.getFloat32(296, littleEndian), view.getFloat32(300, littleEndian), view.getFloat32(304, littleEndian), view.getFloat32(308, littleEndian)]
    const sz = [view.getFloat32(312, littleEndian), view.getFloat32(316, littleEndian), view.getFloat32(320, littleEndian), view.getFloat32(324, littleEndian)]
    if ([...sx, ...sy, ...sz].every(Number.isFinite)) {
      const iRas: V3 = [sx[0], sy[0], sz[0]]
      const jRas: V3 = [sx[1], sy[1], sz[1]]
      const kRas: V3 = [sx[2], sy[2], sz[2]]
      const oRas: V3 = [sx[3], sy[3], sz[3]]
      const det = titik(iRas, silang(jRas, kRas))
      if (Math.abs(det) > 1e-12 && panjang(iRas) > 0 && panjang(jRas) > 0 && panjang(kRas) > 0) {
        const iLps = rasKeLps(iRas)
        const jLps = rasKeLps(jRas)
        const kLps = rasKeLps(kRas)
        return {
          sumber: 'nifti_sform_ras_to_lps',
          asalLps: rasKeLps(oRas),
          langkahILps: iLps,
          langkahJLps: jLps,
          langkahKLps: kLps,
          jarakKolomMm: panjang(iLps),
          jarakBarisMm: panjang(jLps),
          jarakIrisMm: panjang(kLps),
          mmSah: true,
        }
      }
    }
  }

  if (qformCode > 0 && spacingValid) {
    let b = view.getFloat32(256, littleEndian)
    let c = view.getFloat32(260, littleEndian)
    let d = view.getFloat32(264, littleEndian)
    const qx = view.getFloat32(268, littleEndian)
    const qy = view.getFloat32(272, littleEndian)
    const qz = view.getFloat32(276, littleEndian)
    if ([b, c, d, qx, qy, qz].every(Number.isFinite)) {
      const b2 = b * b + c * c + d * d
      let a = 0
      if (1 - b2 >= 1e-7) {
        a = Math.sqrt(1 - b2)
      } else {
        const norm = Math.hypot(b, c, d)
        if (norm > 1e-12) {
          b /= norm; c /= norm; d /= norm
        } else {
          a = 1; b = 0; c = 0; d = 0
        }
      }
      const r0: V3 = [a * a + b * b - c * c - d * d, 2 * (b * c + a * d), 2 * (b * d - a * c)]
      const r1: V3 = [2 * (b * c - a * d), a * a + c * c - b * b - d * d, 2 * (c * d + a * b)]
      const r2: V3 = [2 * (b * d + a * c), 2 * (c * d - a * b), a * a + d * d - b * b - c * c]
      const iLps = rasKeLps(kali(r0, dx))
      const jLps = rasKeLps(kali(r1, dy))
      const kLps = rasKeLps(kali(r2, dz * qfac))
      return {
        sumber: 'nifti_qform_ras_to_lps',
        asalLps: rasKeLps([qx, qy, qz]),
        langkahILps: iLps,
        langkahJLps: jLps,
        langkahKLps: kLps,
        jarakKolomMm: dx,
        jarakBarisMm: dy,
        jarakIrisMm: dz,
        mmSah: true,
      }
    }
  }

  return {
    sumber: 'nifti_voxel_local',
    asalLps: null,
    langkahILps: null,
    langkahJLps: null,
    langkahKLps: null,
    jarakKolomMm: spacingValid ? dx : 1,
    jarakBarisMm: spacingValid ? dy : 1,
    jarakIrisMm: spacingValid ? dz : 1,
    mmSah: spacingValid,
  }
}

export function isGzipBuffer(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 2) return false
  const u8 = new Uint8Array(buf, 0, 2)
  return u8[0] === 0x1f && u8[1] === 0x8b
}

export async function gunzipInBrowser(buf: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot inflate gzip-compressed .nii.gz volumes locally; please load an uncompressed .nii file.')
  }
  const ds = new DecompressionStream('gzip')
  const stream = new Response(new Blob([buf]).stream().pipeThrough(ds))
  return stream.arrayBuffer()
}

export function bacaNifti4D(buf: ArrayBuffer, opsi?: { modalitas?: string; namaBerkas?: string }): HasilVolumeNifti4D {
  if (buf.byteLength < NIFTI1_HEADER_BYTES) {
    return { ok: false, alasan: 'File is smaller than a 348-byte NIfTI-1 header.' }
  }
  const view = new DataView(buf)
  const sizeLE = view.getInt32(0, true)
  const sizeBE = view.getInt32(0, false)
  let littleEndian: boolean
  if (sizeLE === NIFTI1_HEADER_BYTES) littleEndian = true
  else if (sizeBE === NIFTI1_HEADER_BYTES) littleEndian = false
  else return { ok: false, alasan: 'Not a valid NIfTI-1 file (sizeof_hdr !== 348).' }

  const magic = String.fromCharCode(view.getUint8(344), view.getUint8(345), view.getUint8(346))
  if (magic !== 'n+1') {
    return { ok: false, alasan: `Unsupported NIfTI magic "${magic}" (single-file NIfTI-1 "n+1" required).` }
  }

  const ndim = view.getInt16(40, littleEndian)
  const nx = view.getInt16(42, littleEndian)
  const ny = view.getInt16(44, littleEndian)
  const nz = view.getInt16(46, littleEndian)
  const rawNt = ndim >= 4 ? view.getInt16(48, littleEndian) : 1
  if (ndim < 3 || ndim > 4 || nx < 3 || ny < 3 || nz < 3) {
    return { ok: false, alasan: `Invalid NIfTI 3D dimensions (${nx}×${ny}×${nz}, ndim=${ndim}); at least 3×3×3 required.` }
  }
  if (nx > MAX_AXIS_DIM || ny > MAX_AXIS_DIM || nz > MAX_AXIS_DIM || nx * ny * nz > MAX_TOTAL_VOXELS) {
    return { ok: false, alasan: `NIfTI volume (${nx}×${ny}×${nz}) exceeds safe browser voxel limits.` }
  }

  const datatype = view.getInt16(70, littleEndian)
  const dtInfo = SUPPORTED_DATATYPES[datatype]
  if (!dtInfo) return { ok: false, alasan: `Unsupported NIfTI datatype code ${datatype}.` }

  const dx = Math.abs(view.getFloat32(80, littleEndian))
  const dy = Math.abs(view.getFloat32(84, littleEndian))
  const dz = Math.abs(view.getFloat32(88, littleEndian))
  const dtRaw = Math.abs(view.getFloat32(92, littleEndian))
  const spacingValid = Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz) && dx > 0 && dy > 0 && dz > 0
  const afine = ekstrakAfineNiftiLps(view, littleEndian, dx, dy, dz, spacingValid)
  const { jarakKolomMm, jarakBarisMm, jarakIrisMm } = afine
  const orientasiPasien: Citra['orientasiPasien'] | undefined =
    afine.langkahILps && afine.langkahJLps
      ? (() => {
          const uI = satuan(afine.langkahILps)
          const uJ = satuan(afine.langkahJLps)
          return [uI[0], uI[1], uI[2], uJ[0], uJ[1], uJ[2]]
        })()
      : undefined
  const selangWaktuDetik = ndim === 4 && Number.isFinite(dtRaw) && dtRaw > 0 ? dtRaw : null

  const voxOffsetRaw = view.getFloat32(108, littleEndian)
  const voxOffset = Number.isFinite(voxOffsetRaw) && voxOffsetRaw >= NIFTI1_HEADER_BYTES ? Math.floor(voxOffsetRaw) : 352
  const sclSlopeRaw = view.getFloat32(112, littleEndian)
  const sclInterRaw = view.getFloat32(116, littleEndian)
  const hasSlope = Number.isFinite(sclSlopeRaw) && sclSlopeRaw !== 0
  const slope = hasSlope ? sclSlopeRaw : 1
  const inter = hasSlope && Number.isFinite(sclInterRaw) ? sclInterRaw : 0

  const declaredFrames = ndim === 4 && rawNt > 1 ? rawNt : 1
  const loadFrames = Math.min(declaredFrames, MAX_TIME_FRAMES)
  const terpotongWaktu = declaredFrames > MAX_TIME_FRAMES

  const sliceVoxels = nx * ny
  const volBytes = sliceVoxels * nz * dtInfo.bytes
  const neededBytes = voxOffset + volBytes * loadFrames
  if (buf.byteLength < neededBytes) {
    return { ok: false, alasan: `Truncated NIfTI voxel payload (expected ${neededBytes} bytes, got ${buf.byteLength}).` }
  }

  const modalitas = opsi?.modalitas ?? 'MR'
  const bingkaiWaktu: VolumeMpr[] = []

  for (let t = 0; t < loadFrames; t++) {
    const frameBase = voxOffset + t * volBytes
    const irisan: Citra[] = []
    let volMin = Infinity
    let volMax = -Infinity

    for (let z = 0; z < nz; z++) {
      const nilai = new Float32Array(sliceVoxels)
      let sMin = Infinity
      let sMax = -Infinity
      let off = frameBase + z * sliceVoxels * dtInfo.bytes
      for (let i = 0; i < sliceVoxels; i++) {
        let raw: number
        switch (datatype) {
          case 2: raw = view.getUint8(off); break
          case 4: raw = view.getInt16(off, littleEndian); break
          case 8: raw = view.getInt32(off, littleEndian); break
          case 16: raw = view.getFloat32(off, littleEndian); break
          case 64: raw = view.getFloat64(off, littleEndian); break
          case 512: raw = view.getUint16(off, littleEndian); break
          default: raw = 0
        }
        off += dtInfo.bytes
        const v = Number.isFinite(raw) ? raw * slope + inter : 0
        nilai[i] = v
        if (v < sMin) sMin = v
        if (v > sMax) sMax = v
      }
      if (sMin < volMin) volMin = sMin
      if (sMax > volMax) volMax = sMax
      const posisiPasien = afine.asalLps && afine.langkahKLps
        ? tambah(afine.asalLps, kali(afine.langkahKLps, z))
        : undefined
      irisan.push({
        baris: ny, kolom: nx, bingkai: 1, modalitas, nilai, minimum: sMin, maksimum: sMax, terbalik: false,
        jarakPiksel: [jarakBarisMm, jarakKolomMm], tebalIrisMm: jarakIrisMm, nomorIris: z + 1,
        ...(posisiPasien ? { posisiPasien } : {}),
        ...(orientasiPasien ? { orientasiPasien } : {}),
        deskripsiSeri: opsi?.namaBerkas ? `NIfTI · ${opsi.namaBerkas}${loadFrames > 1 ? ` [t=${t + 1}/${loadFrames}]` : ''}` : 'NIfTI-1 Volume',
      })
    }

    bingkaiWaktu.push({
      irisan, baris: ny, kolom: nx, kedalaman: nz, jarakBarisMm, jarakKolomMm, jarakIrisMm,
      minimum: volMin, maksimum: volMax, terbalik: false,
      ...(orientasiPasien ? { orientasiPasien } : {}),
      asalSpasi: afine.mmSah
        ? { baris: 'dicom', kolom: 'dicom', iris: 'posisi' }
        : { baris: 'asumsi', kolom: 'asumsi', iris: 'asumsi' },
    })
  }

  return {
    ok: true,
    bingkaiWaktu,
    jumlahWaktu: loadFrames,
    terpotongWaktu,
    selangWaktuDetik,
    sumberKoordinat: afine.sumber,
    rasToLpsApplied: afine.sumber !== 'nifti_voxel_local',
  }
}

export function bacaNifti(buf: ArrayBuffer, opsi?: { modalitas?: string; namaBerkas?: string }): HasilVolumeMpr {
  const res = bacaNifti4D(buf, opsi)
  if (!res.ok) return res
  return { ok: true, volume: res.bingkaiWaktu[0] }
}
