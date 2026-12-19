/**
 * Matriks cakupan Body: seluruh sistem tubuh × skala, untuk stage Your Body (/tubuh) dan tangga skalanya.
 *
 * Bagian dari ledger cakupan multiskala (universalMultiscaleVerticals.ts). Ledger itu menghitung jembatan teks
 * konseptual; matriks ini menghitung yang benar-benar bisa DILIHAT di viewer: aset yang dikirim, per sistem dan skala.
 *
 * Status per sel, dengan penyebut eksplisit:
 *   teruji        — aset ada dan alurnya lulus uji browser nyata pada SHA yang tercatat
 *   belum-teruji  — aset ada di repo, belum ada uji browser nyata untuk sel ini
 *   belum-ada     — tidak ada aset layak; viewer menampilkan keadaan kosong, bukan bentuk pengganti
 *   lisensi-tertahan — aset ada tetapi lisensinya tidak mengizinkan distribusi publik
 *   belum-diaudit — sel ini belum diperiksa; tidak dihitung sebagai ada maupun tidak ada
 *
 * Aturan: sel 'belum-teruji' harus menunjuk ke berkas di public/ (diuji scripts/uji/body-scale-coverage.mts).
 * Spesimen generik (DNA 1BNA, tabel unsur) tidak dihitung untuk sistem mana pun.
 */
import { BODY_SYSTEM_SOURCE_WAVE, type BodySystemId } from '../data/bodySystems'

export type BodyScaleColumn =
  | 'sistem-organ' | 'suborgan' | 'jaringan' | 'sel' | 'organel' | 'dna-rna' | 'protein' | 'molekul' | 'unsur' | 'kuantum'

export const BODY_SCALE_COLUMNS: readonly { id: BodyScaleColumn; label: string }[] = [
  { id: 'sistem-organ', label: 'Sistem dan organ' },
  { id: 'suborgan', label: 'Suborgan' },
  { id: 'jaringan', label: 'Jaringan' },
  { id: 'sel', label: 'Sel' },
  { id: 'organel', label: 'Organel' },
  { id: 'dna-rna', label: 'DNA/RNA' },
  { id: 'protein', label: 'Protein' },
  { id: 'molekul', label: 'Molekul kecil' },
  { id: 'unsur', label: 'Unsur' },
  { id: 'kuantum', label: 'Kuantum' },
]

export type CoverageStatus = 'teruji' | 'belum-teruji' | 'belum-ada' | 'lisensi-tertahan' | 'belum-diaudit'

export interface CoverageCell {
  system: BodySystemId
  column: BodyScaleColumn
  status: CoverageStatus
  /** Berkas di public/ yang membuktikan aset ada (wajib untuk 'teruji' dan 'belum-teruji'). */
  assets: readonly string[]
  /** Usia/jenis kelamin sumber, bila diketahui; 'tidak dinyatakan' bila sumber tidak menyebutnya. */
  reference: string
  note: string
}

type Override = Omit<CoverageCell, 'system' | 'column'>

const ZANATOMY_REF = 'dewasa; jenis kelamin tidak dinyatakan di public/anatomy/CREDITS.txt'
const MOUSE_KIDNEY_REF = 'tikus C57BL/6 umur 8 minggu; jenis kelamin tidak dinyatakan sumber'

/** Sel yang diperiksa satu per satu; sisanya mengikuti aturan umum di bawah. */
const CHECKED: Partial<Record<BodySystemId, Partial<Record<BodyScaleColumn, Override>>>> = {
  urinary: {
    suborgan: { status: 'belum-ada', assets: [], reference: ZANATOMY_REF, note: 'visceral.glb hanya memuat permukaan ginjal, sinus dan pelvis; tidak ada korteks, medula atau nefron.' },
    jaringan: { status: 'belum-ada', assets: [], reference: '-', note: 'Tidak ada mesh jaringan ginjal dengan asal terverifikasi; viewer menampilkan keadaan kosong.' },
    sel: { status: 'belum-ada', assets: [], reference: '-', note: 'Potongan anotasi jrc_mus-kidney sekitar 2 µm, lebih kecil dari satu sel utuh.' },
    organel: { status: 'belum-teruji', assets: ['public/scale/organelle-kidney-cortex.glb'], reference: MOUSE_KIDNEY_REF, note: 'Korteks ginjal tikus, anotasi manual crop156, CC BY 4.0.' },
    molekul: { status: 'belum-teruji', assets: ['public/scale/atp-5957.json'], reference: 'tidak berlaku', note: 'ATP, konformer hitung PubChem CID 5957.' },
  },
  digestive: {
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-liver.glb'], reference: 'tikus; umur dan jenis kelamin tidak dinyatakan di scaleLadder.ts', note: 'Jaringan hati (jrc_mus-liver).' },
  },
  'lymphatic-immune': {
    sel: { status: 'belum-teruji', assets: ['public/scale/cell-macrophage.glb'], reference: 'makrofag kultur; spesies tidak dinyatakan sumber', note: 'jrc_macrophage-2.' },
    organel: { status: 'belum-teruji', assets: ['public/scale/mitochondrion.glb'], reference: 'makrofag kultur; spesies tidak dinyatakan sumber', note: 'Mitokondria dari makrofag yang sama.' },
  },
  cardiovascular: {
    protein: { status: 'belum-teruji', assets: ['public/scale/hemoglobin-4hhb.json'], reference: 'manusia', note: 'Hemoglobin, PDB 4HHB.' },
  },
  musculoskeletal: {
    protein: { status: 'belum-teruji', assets: ['public/scale/actin-1atn.json'], reference: 'aktin kelinci', note: 'Aktin, PDB 1ATN.' },
  },
  endocrine: {
    protein: { status: 'belum-teruji', assets: ['public/scale/insulin-3i40.json'], reference: 'manusia', note: 'Insulin, PDB 3I40.' },
  },
}

function defaultCell(system: (typeof BODY_SYSTEM_SOURCE_WAVE)[number], column: BodyScaleColumn): Override {
  switch (column) {
    case 'sistem-organ': {
      const files = [...new Set(system.targets.map((t) => `public/anatomy/${t.file}`))]
      return files.length > 0
        ? { status: 'belum-teruji', assets: files, reference: ZANATOMY_REF, note: `${system.targets.length} target struktur di atlas.` }
        : { status: 'belum-ada', assets: [], reference: '-', note: 'Tidak ada target atlas.' }
    }
    case 'suborgan':
      return { status: 'belum-diaudit', assets: [], reference: '-', note: 'Mesh suborgan sistem ini belum diperiksa satu per satu.' }
    case 'dna-rna':
      return { status: 'belum-ada', assets: [], reference: '-', note: 'Hanya DNA generik 1BNA (sintetis), tidak spesifik sistem.' }
    case 'unsur':
      return { status: 'belum-ada', assets: [], reference: '-', note: 'Hanya tabel warna unsur generik.' }
    case 'kuantum':
      return { status: 'belum-ada', assets: [], reference: '-', note: 'Tidak ada representasi kuantum yang bisa dilihat; hanya teks konseptual di ledger multiskala.' }
    default:
      return { status: 'belum-ada', assets: [], reference: '-', note: 'Tidak ada spesimen untuk sistem ini di tangga skala.' }
  }
}

export function buildBodyScaleCoverageMatrix(): readonly CoverageCell[] {
  const cells: CoverageCell[] = []
  for (const system of BODY_SYSTEM_SOURCE_WAVE) {
    for (const { id: column } of BODY_SCALE_COLUMNS) {
      const override = CHECKED[system.id]?.[column]
      cells.push({ system: system.id, column, ...(override ?? defaultCell(system, column)) })
    }
  }
  return cells
}

export interface BodyScaleCoverageSummary {
  systems: number
  columns: number
  denominator: number
  counts: Readonly<Record<CoverageStatus, number>>
  /** Varian usia/jenis kelamin: stage /tubuh memakai satu tubuh acuan; varian ada di viewer kanonik terpisah. */
  variants: readonly { variant: string; status: CoverageStatus | 'tidak-di-stage-ini'; note: string }[]
}

export function summarizeBodyScaleCoverage(cells: readonly CoverageCell[] = buildBodyScaleCoverageMatrix()): BodyScaleCoverageSummary {
  const counts: Record<CoverageStatus, number> = { teruji: 0, 'belum-teruji': 0, 'belum-ada': 0, 'lisensi-tertahan': 0, 'belum-diaudit': 0 }
  for (const cell of cells) counts[cell.status] += 1
  return {
    systems: BODY_SYSTEM_SOURCE_WAVE.length,
    columns: BODY_SCALE_COLUMNS.length,
    denominator: cells.length,
    counts,
    variants: [
      { variant: 'Dewasa (Z-Anatomy, stage /tubuh)', status: 'belum-teruji', note: ZANATOMY_REF },
      { variant: 'Perempuan, lansia, remaja, anak, bayi (/body-exposure/canonical)', status: 'tidak-di-stage-ini', note: 'Tidak disubstitusi dengan tubuh dewasa di jalur ini; jalur ginjal belum dibuat untuk varian.' },
      { variant: 'Mesh anak ICRP di public/bodyexposure', status: 'lisensi-tertahan', note: 'Ada di main sejak #3275; perbaikan penahanannya hanya di cabang #3353.' },
    ],
  }
}
