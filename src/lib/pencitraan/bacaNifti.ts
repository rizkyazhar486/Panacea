// True NIfTI-1 (.nii / .nii.gz) 3D & 4D time-resolved V(x,y,z,t) volumetric decoder.
// Decodes uncompressed 348-byte NIfTI-1 headers (little- or big-endian), validates dimensions,
// voxel/temporal spacing, datatype, and byte length fail-closed, and applies scl_slope/scl_inter.
// Never invents missing slices or claims clinical diagnostic clearance.
import type { Citra } from '../dicom'
import type { HasilVolumeMpr, VolumeMpr } from '../dicomMpr'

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

export type HasilVolumeNifti4D =
  | {
      readonly ok: true
      readonly bingkaiWaktu: readonly VolumeMpr[]
      readonly jumlahWaktu: number
      readonly terpotongWaktu: boolean
      readonly selangWaktuDetik: number | null
    }
  | { readonly ok: false; readonly alasan: string }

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
  const jarakKolomMm = spacingValid ? dx : 1
  const jarakBarisMm = spacingValid ? dy : 1
  const jarakIrisMm = spacingValid ? dz : 1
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
      irisan.push({
        baris: ny, kolom: nx, bingkai: 1, modalitas, nilai, minimum: sMin, maksimum: sMax, terbalik: false,
        jarakPiksel: [jarakBarisMm, jarakKolomMm], tebalIrisMm: jarakIrisMm, nomorIris: z + 1,
        posisiPasien: [0, 0, z * jarakIrisMm], orientasiPasien: [1, 0, 0, 0, 1, 0],
        deskripsiSeri: opsi?.namaBerkas ? `NIfTI · ${opsi.namaBerkas}${loadFrames > 1 ? ` [t=${t + 1}/${loadFrames}]` : ''}` : 'NIfTI-1 Volume',
      })
    }

    bingkaiWaktu.push({
      irisan, baris: ny, kolom: nx, kedalaman: nz, jarakBarisMm, jarakKolomMm, jarakIrisMm,
      minimum: volMin, maksimum: volMax, terbalik: false, orientasiPasien: [1, 0, 0, 0, 1, 0],
      asalSpasi: spacingValid
        ? { baris: 'dicom', kolom: 'dicom', iris: 'posisi' }
        : { baris: 'asumsi', kolom: 'asumsi', iris: 'asumsi' },
    })
  }

  return { ok: true, bingkaiWaktu, jumlahWaktu: loadFrames, terpotongWaktu, selangWaktuDetik }
}

export function bacaNifti(buf: ArrayBuffer, opsi?: { modalitas?: string; namaBerkas?: string }): HasilVolumeMpr {
  const res = bacaNifti4D(buf, opsi)
  if (!res.ok) return res
  return { ok: true, volume: res.bingkaiWaktu[0] }
}
