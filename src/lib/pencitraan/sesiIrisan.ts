// Sesi & pengukuran irisan Slice-AR murni untuk kesinambungan lintas muat ulang.
// Mengikat pose 6-DoF, slab, kursor, jendela, mode render, dan pengukuran milimeter
// secara deterministik ke sidik SHA-256 berkas volume — tanpa piksel mentah atau PHI.
import type { KursorVoksel } from '../sinkronMpr3d'
import { poseDariJson, type BidangIris, type PoseIris } from './bidangIris'
import { pikselKePasien, type HasilIris, type ModeSlab } from './irisMiring'
import { kurang, panjang, type RuangPasien, type V3 } from './ruangPasien'

export const SCHEMA_SESI_VOLUMETRIK = 'panacea-slice-session/v1'
export const KUNCI_PENYIMPANAN_SESI = 'panacea.slice_ar_sessions.v1'

export type ModeVolumeSesi = 'volume' | 'permukaan' | 'keduanya' | 'radiograf' | 'lapisan'
const MODES_SAH: readonly ModeVolumeSesi[] = ['volume', 'permukaan', 'keduanya', 'radiograf', 'lapisan']
const SLAB_SAH: readonly ModeSlab[] = ['tunggal', 'mip', 'minip', 'rata']

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export interface PengukuranIrisan {
  readonly id: string
  readonly label: string
  readonly titikAMm: V3
  readonly titikBMm: V3
  readonly jarakMm: number
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly pose: PoseIris
  readonly slab: { readonly mode: ModeSlab; readonly tebalMm: number }
  readonly createdAt: string
  readonly provenance: 'COMPUTED_FROM_VOLUME_VOXELS'
  readonly clinicallyReviewed: false
}

export interface SesiVolumetrikTersimpan {
  readonly schema: typeof SCHEMA_SESI_VOLUMETRIK
  readonly volumeKey: string
  readonly jumlahBerkas: number
  readonly modalitas: string
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly pose: PoseIris
  readonly slab: { readonly mode: ModeSlab; readonly tebalMm: number }
  readonly potongPose: { readonly aktif: boolean; readonly balik: boolean }
  readonly irisTampil: boolean
  readonly kursor: KursorVoksel
  readonly jendela: { readonly pusat: number; readonly lebar: number }
  readonly mode: ModeVolumeSesi
  readonly waktuIdx: number
  readonly pengukuran: readonly PengukuranIrisan[]
  readonly disimpanPada: string
}

export type HasilBuatPengukuran =
  | { readonly ok: true; readonly pengukuran: PengukuranIrisan }
  | { readonly ok: false; readonly alasan: string }

function hashFnv64Hex(text: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

/** Kunci volume deterministik dan netral urutan dari daftar SHA-256 berkas masukan. */
export function kunciVolumeDariSha(sha256: readonly string[]): string {
  const bersih = sha256
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[0-9a-f]{64}$/.test(h))
    .sort()
  if (bersih.length === 0) return 'v1:0:empty'
  return `v1:${bersih.length}:${hashFnv64Hex(bersih.join('|'))}`
}

/** Bangun pengukuran jarak 3D dalam mm di ruang pasien langsung dari dua piksel irisan miring. */
export function buatPengukuranIrisan(
  ruang: RuangPasien,
  bidang: BidangIris,
  hasil: Pick<HasilIris, 'lebar' | 'tinggi' | 'mmPerPiksel'>,
  aPx: readonly [number, number],
  bPx: readonly [number, number],
  pose: PoseIris,
  slab: { readonly mode: ModeSlab; readonly tebalMm: number },
  opsi: { readonly id: string; readonly label?: string; readonly createdAt: string },
): HasilBuatPengukuran {
  if (!ruang.mmSah) {
    return { ok: false, alasan: 'Voxel spacing is uncalibrated; millimetre distance cannot be recorded.' }
  }
  if (
    !Number.isFinite(aPx[0]) || !Number.isFinite(aPx[1]) ||
    !Number.isFinite(bPx[0]) || !Number.isFinite(bPx[1])
  ) {
    return { ok: false, alasan: 'Measurement endpoints must be finite pixel coordinates.' }
  }
  const titikAMm = pikselKePasien(bidang, hasil, aPx[0], aPx[1])
  const titikBMm = pikselKePasien(bidang, hasil, bPx[0], bPx[1])
  const jarakMm = panjang(kurang(titikBMm, titikAMm))
  if (!Number.isFinite(jarakMm) || jarakMm <= 1e-4) {
    return { ok: false, alasan: 'Select two distinct points on the slice plane.' }
  }
  const cleanLabel = (opsi.label ?? '').trim().slice(0, 64)
  return {
    ok: true,
    pengukuran: {
      id: opsi.id.slice(0, 64),
      label: cleanLabel || `${pose.dasar} measurement`,
      titikAMm: [Number(titikAMm[0].toFixed(2)), Number(titikAMm[1].toFixed(2)), Number(titikAMm[2].toFixed(2))],
      titikBMm: [Number(titikBMm[0].toFixed(2)), Number(titikBMm[1].toFixed(2)), Number(titikBMm[2].toFixed(2))],
      jarakMm: Number(jarakMm.toFixed(2)),
      coordinateFrame: ruang.orientasi === 'dicom' ? 'dicom_lps' : 'voxel_local',
      pose: {
        dasar: pose.dasar,
        sudut: [pose.sudut[0], pose.sudut[1], pose.sudut[2]],
        geserMm: [pose.geserMm[0], pose.geserMm[1], pose.geserMm[2]],
      },
      slab: { mode: slab.mode, tebalMm: slab.tebalMm },
      createdAt: opsi.createdAt,
      provenance: 'COMPUTED_FROM_VOLUME_VOXELS',
      clinicallyReviewed: false,
    },
  }
}

function v3DariJson(x: unknown): V3 | null {
  if (!Array.isArray(x) || x.length !== 3) return null
  if (!x.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  return [x[0], x[1], x[2]]
}

function slabDariJson(x: unknown): { mode: ModeSlab; tebalMm: number } | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  if (!SLAB_SAH.includes(o.mode as ModeSlab)) return null
  if (typeof o.tebalMm !== 'number' || !Number.isFinite(o.tebalMm) || o.tebalMm < 0 || o.tebalMm > 200) return null
  return { mode: o.mode as ModeSlab, tebalMm: o.tebalMm }
}

/** Validasi objek pengukuran tunggal (fail-closed). */
export function pengukuranDariJson(raw: unknown): PengukuranIrisan | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const a = v3DariJson(o.titikAMm)
  const b = v3DariJson(o.titikBMm)
  const pose = poseDariJson(o.pose)
  const slab = slabDariJson(o.slab)
  if (!a || !b || !pose || !slab) return null
  if (typeof o.id !== 'string' || !o.id || o.id.length > 64) return null
  if (typeof o.label !== 'string' || !o.label || o.label.length > 64) return null
  if (typeof o.jarakMm !== 'number' || !Number.isFinite(o.jarakMm) || o.jarakMm <= 0 || o.jarakMm > 5000) return null
  if (o.coordinateFrame !== 'dicom_lps' && o.coordinateFrame !== 'voxel_local') return null
  if (typeof o.createdAt !== 'string' || !o.createdAt) return null
  if (o.provenance !== 'COMPUTED_FROM_VOLUME_VOXELS') return null
  if (o.clinicallyReviewed !== false) return null
  return {
    id: o.id,
    label: o.label,
    titikAMm: a,
    titikBMm: b,
    jarakMm: o.jarakMm,
    coordinateFrame: o.coordinateFrame,
    pose,
    slab,
    createdAt: o.createdAt,
    provenance: 'COMPUTED_FROM_VOLUME_VOXELS',
    clinicallyReviewed: false,
  }
}

/** Validasi sesi volumetrik tersimpan (fail-closed terhadap JSON rusak/tak sah). */
export function validasiSesiVolumetrik(raw: unknown): SesiVolumetrikTersimpan | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.schema !== SCHEMA_SESI_VOLUMETRIK) return null
  if (typeof o.volumeKey !== 'string' || !/^v1:\d+:[0-9a-f]{16}$/.test(o.volumeKey)) return null
  if (typeof o.jumlahBerkas !== 'number' || !Number.isInteger(o.jumlahBerkas) || o.jumlahBerkas < 1 || o.jumlahBerkas > 5000) return null
  if (typeof o.modalitas !== 'string' || !o.modalitas || o.modalitas.length > 16) return null
  if (o.coordinateFrame !== 'dicom_lps' && o.coordinateFrame !== 'voxel_local') return null
  const pose = poseDariJson(o.pose)
  const slab = slabDariJson(o.slab)
  if (!pose || !slab) return null
  if (!o.potongPose || typeof o.potongPose !== 'object') return null
  const pp = o.potongPose as Record<string, unknown>
  if (typeof pp.aktif !== 'boolean' || typeof pp.balik !== 'boolean') return null
  if (typeof o.irisTampil !== 'boolean') return null
  if (!o.kursor || typeof o.kursor !== 'object') return null
  const k = o.kursor as Record<string, unknown>
  if (
    !Number.isInteger(k.x) || (k.x as number) < 0 ||
    !Number.isInteger(k.y) || (k.y as number) < 0 ||
    !Number.isInteger(k.z) || (k.z as number) < 0
  ) return null
  if (!o.jendela || typeof o.jendela !== 'object') return null
  const j = o.jendela as Record<string, unknown>
  if (typeof j.pusat !== 'number' || !Number.isFinite(j.pusat)) return null
  if (typeof j.lebar !== 'number' || !Number.isFinite(j.lebar) || j.lebar <= 0) return null
  if (!MODES_SAH.includes(o.mode as ModeVolumeSesi)) return null
  if (!Number.isInteger(o.waktuIdx) || (o.waktuIdx as number) < 0 || (o.waktuIdx as number) > 128) return null
  if (!Array.isArray(o.pengukuran) || o.pengukuran.length > 32) return null
  const pengukuran: PengukuranIrisan[] = []
  for (const item of o.pengukuran) {
    const valid = pengukuranDariJson(item)
    if (!valid) return null
    pengukuran.push(valid)
  }
  if (typeof o.disimpanPada !== 'string' || !o.disimpanPada) return null
  return {
    schema: SCHEMA_SESI_VOLUMETRIK,
    volumeKey: o.volumeKey,
    jumlahBerkas: o.jumlahBerkas,
    modalitas: o.modalitas,
    coordinateFrame: o.coordinateFrame,
    pose,
    slab,
    potongPose: { aktif: pp.aktif, balik: pp.balik },
    irisTampil: o.irisTampil,
    kursor: { x: k.x as number, y: k.y as number, z: k.z as number },
    jendela: { pusat: j.pusat, lebar: j.lebar },
    mode: o.mode as ModeVolumeSesi,
    waktuIdx: o.waktuIdx as number,
    pengukuran,
    disimpanPada: o.disimpanPada,
  }
}

function bacaPetaSesi(storage: StorageLike | null): Record<string, SesiVolumetrikTersimpan> {
  if (!storage) return {}
  try {
    const raw = storage.getItem(KUNCI_PENYIMPANAN_SESI)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const hasil: Record<string, SesiVolumetrikTersimpan> = {}
    for (const [k, v] of Object.entries(parsed)) {
      const sah = validasiSesiVolumetrik(v)
      if (sah && sah.volumeKey === k) hasil[k] = sah
    }
    return hasil
  } catch {
    return {}
  }
}

/** Simpan sesi volumetrik berindeks SHA-256 (terbatas LRU maksSesi entri, aman bila storage diblokir). */
export function simpanSesiVolumetrik(storage: StorageLike | null, sesi: SesiVolumetrikTersimpan, maksSesi = 12): boolean {
  if (!storage) return false
  const sah = validasiSesiVolumetrik(sesi)
  if (!sah) return false
  try {
    const peta = bacaPetaSesi(storage)
    delete peta[sah.volumeKey]
    const entri = [...Object.entries(peta), [sah.volumeKey, sah] as const].slice(-Math.max(1, maksSesi))
    storage.setItem(KUNCI_PENYIMPANAN_SESI, JSON.stringify(Object.fromEntries(entri)))
    return true
  } catch {
    return false
  }
}

/** Muat sesi volumetrik tersimpan yang cocok persis dengan sidik berkas volume. */
export function muatSesiVolumetrik(storage: StorageLike | null, sha256: readonly string[]): SesiVolumetrikTersimpan | null {
  const key = kunciVolumeDariSha(sha256)
  if (key === 'v1:0:empty') return null
  const peta = bacaPetaSesi(storage)
  return peta[key] ?? null
}

/** Hapus sesi volumetrik tersimpan untuk volume tertentu. */
export function hapusSesiVolumetrik(storage: StorageLike | null, sha256: readonly string[]): boolean {
  if (!storage) return false
  const key = kunciVolumeDariSha(sha256)
  if (key === 'v1:0:empty') return false
  try {
    const peta = bacaPetaSesi(storage)
    if (!(key in peta)) return false
    delete peta[key]
    storage.setItem(KUNCI_PENYIMPANAN_SESI, JSON.stringify(peta))
    return true
  } catch {
    return false
  }
}
