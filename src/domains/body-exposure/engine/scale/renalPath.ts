// Jalur ginjal Your Body: satu jalur utuh di viewer yang sama, dari seluruh tubuh sampai molekul, lalu kembali.
// Murni dan deterministik: tanpa React/DOM/fetch/waktu.
//
// Tiap langkah membawa ID ontologi, hubungan dengan langkah sebelumnya, status aset dan kelas kebenarannya.
// Langkah tanpa aset layak berstatus 'kosong' dengan alasan tercatat; tidak pernah diisi geometri karangan atau
// spesimen dari organ lain (sebelumnya tingkat Jaringan dan Sel menampilkan hati dan makrofag untuk ginjal).
//
// Sumber paragraf (semua dibaca dari abstrak PubMed pada 2026-12-17):
//   Garza dan Leslie, StatPearls "Anatomy, Abdomen and Pelvis: Kidneys" (PMID 29494007)
//   Ogobuiro dan Tuma, StatPearls "Physiology, Renal" (PMID 30855923)
//   Bhargava dan Schnellmann, "Mitochondrial energetics in the kidney", Nat Rev Nephrol 2017 (PMID 28804120)

import type { ScaleLevelId } from './scaleLadder.ts'

export type RenalStepId =
  | 'tubuh' | 'sistem-urinaria' | 'ginjal' | 'korteks-nefron' | 'jaringan' | 'sel' | 'organel' | 'molekul'

/** Kelas kebenaran yang terpisah: atlas acuan, pengukuran orang ini, atau simulasi. */
export type RenalTruth = 'referensi' | 'pengukuran' | 'simulasi'

export interface OntologyRef {
  id: string
  label: string
  /** 'web-2026-12-17': label dicek di halaman ontologi publik hari itu. 'data-repo': diambil dari data repo, belum dicek ulang. */
  checked: 'web-2026-12-17' | 'data-repo'
}

export type RenalStepAction =
  | { kind: 'tubuh' }
  | { kind: 'wilayah'; region: 'abdomen'; layer: 'visceral' }
  | { kind: 'atlas'; mesh: string; layer: 'visceral' }
  | { kind: 'skala'; level: ScaleLevelId }

export interface RenalStep {
  id: RenalStepId
  label: string
  ontology: readonly OntologyRef[]
  /** Hubungan dengan langkah sebelumnya, dalam kata-kata. */
  relation: string | null
  status: 'tersedia' | 'kosong'
  truth: RenalTruth
  action: RenalStepAction
  /** Untuk 'tersedia': apa yang tampil. Untuk 'kosong': mengapa kosong. */
  note: string
}

const KIDNEY: OntologyRef = { id: 'UBERON:0002113', label: 'kidney', checked: 'data-repo' }

export const RENAL_PATH: readonly RenalStep[] = [
  {
    id: 'tubuh', label: 'Seluruh tubuh', ontology: [], relation: null, status: 'tersedia', truth: 'referensi',
    action: { kind: 'tubuh' },
    note: 'Atlas acuan Z-Anatomy (CC BY-SA 4.0), bukan pindaian tubuh Anda.',
  },
  {
    id: 'sistem-urinaria', label: 'Sistem urinaria',
    ontology: [{ id: 'UBERON:0001008', label: 'renal system', checked: 'web-2026-12-17' }],
    relation: 'bagian dari tubuh', status: 'tersedia', truth: 'referensi',
    action: { kind: 'wilayah', region: 'abdomen', layer: 'visceral' },
    note: 'Lapisan visceral dibuka dan kamera ke perut: ginjal, pelvis ginjal, ureter dan kandung kemih ada di lapisan itu.',
  },
  {
    id: 'ginjal', label: 'Ginjal',
    ontology: [KIDNEY, { id: 'FMA:7203', label: 'Kidney', checked: 'data-repo' }],
    relation: 'bagian dari sistem urinaria', status: 'tersedia', truth: 'referensi',
    action: { kind: 'atlas', mesh: 'Kidney.l', layer: 'visceral' },
    note: 'Mesh "Kidney.l" dan "Kidney.r" di visceral.glb; mesh terpilih disorot.',
  },
  {
    id: 'korteks-nefron', label: 'Korteks dan nefron',
    ontology: [
      { id: 'UBERON:0001225', label: 'cortex of kidney', checked: 'web-2026-12-17' },
      { id: 'UBERON:0001285', label: 'nephron', checked: 'web-2026-12-17' },
    ],
    relation: 'bagian dari ginjal', status: 'kosong', truth: 'referensi',
    action: { kind: 'atlas', mesh: 'Kidney.l', layer: 'visceral' },
    note: 'Atlas hanya memuat permukaan ginjal (kutub, tepi, hilum, sinus, pelvis). Tidak ada mesh korteks, medula atau nefron berlisensi di repo, jadi tidak digambar.',
  },
  {
    id: 'jaringan', label: 'Jaringan ginjal', ontology: [], relation: 'menyusun korteks', status: 'kosong', truth: 'referensi',
    action: { kind: 'skala', level: 'tissue' },
    note: 'Belum ada volume jaringan ginjal dengan asal dan lisensi terverifikasi dalam bentuk mesh. Prediksi organel jrc_mus-kidney hanya tersedia sebagai volume; meshing-nya ditahan pada siklus ini.',
  },
  {
    id: 'sel', label: 'Sel ginjal', ontology: [], relation: 'menyusun jaringan', status: 'kosong', truth: 'referensi',
    action: { kind: 'skala', level: 'cell' },
    note: 'Anotasi manual korteks ginjal yang tersedia adalah potongan sekitar 2 µm, lebih kecil dari satu sel utuh, dan jenis selnya tidak dinyatakan sumber.',
  },
  {
    id: 'organel', label: 'Organel',
    ontology: [{ id: 'GO:0005739', label: 'mitochondrion', checked: 'data-repo' }],
    relation: 'berada di dalam sel', status: 'tersedia', truth: 'referensi',
    action: { kind: 'skala', level: 'organelle' },
    note: 'Mitokondria, lisosom, peroksisom, endosom, nukleus dan membran basal dari korteks ginjal tikus (OpenOrganelle jrc_mus-kidney, anotasi manual, CC BY 4.0).',
  },
  {
    id: 'molekul', label: 'Molekul: ATP',
    ontology: [{ id: 'CHEBI:15422', label: 'ATP', checked: 'data-repo' }, { id: 'PubChem CID 5957', label: 'ATP', checked: 'data-repo' }],
    relation: 'dibuat di mitokondria', status: 'tersedia', truth: 'referensi',
    action: { kind: 'skala', level: 'molecule' },
    note: 'Konformer 3D hasil hitung PubChem (domain publik), bukan struktur eksperimen.',
  },
]

export interface RenalCitation { pmid: string; work: string }

/** Satu paragraf: nama, letak, fungsi dan mekanisme, dengan rujukan per kalimat. */
export const RENAL_PARAGRAPH: readonly { text: string; cite: RenalCitation }[] = [
  {
    text: 'Ginjal adalah sepasang organ di belakang peritoneum, di samping tulang belakang setinggi vertebra T12 sampai L3. Jaringannya terbagi menjadi korteks dan medula yang berisi nefron, unit kerjanya, serta sistem pengumpul yang mengalirkan urine ke ureter.',
    cite: { pmid: '29494007', work: 'Garza dan Leslie, StatPearls: Kidneys' },
  },
  {
    text: 'Ginjal membuang sisa bernitrogen, menjaga keseimbangan elektrolit dan asam-basa, ikut mengatur tekanan darah, menyerap kembali zat yang masih dibutuhkan, serta membuat eritropoietin dan kalsitriol.',
    cite: { pmid: '29494007', work: 'Garza dan Leslie, StatPearls: Kidneys' },
  },
  {
    text: 'Sistem ini menyaring sekitar 200 L cairan sehari dari sirkulasi ginjal; racun, sisa metabolisme dan ion berlebih dibuang, sementara zat penting dipertahankan di darah.',
    cite: { pmid: '30855923', work: 'Ogobuiro dan Tuma, StatPearls: Physiology, Renal' },
  },
  {
    text: 'Kerja itu butuh banyak energi: ginjal memerlukan mitokondria dalam jumlah besar yang menyediakan ATP untuk menjalankannya, dan bila mitokondria terganggu produksi ATP turun dan fungsi ginjal hilang.',
    cite: { pmid: '28804120', work: 'Bhargava dan Schnellmann, Mitochondrial energetics in the kidney' },
  },
]

/** Tiga kelas kebenaran yang dipisah di panel; jalur ini hanya berisi referensi. */
export const RENAL_TRUTH_SPLIT: Readonly<Record<RenalTruth, string>> = {
  referensi: 'Atlas acuan dan spesimen nyata dari sumber terbuka. Bukan dari tubuh Anda.',
  pengukuran: 'Tidak ada. Jalur ini tidak membaca data pasien atau data Anda.',
  simulasi: 'Belum diteruskan. Fisiologi (#3354) baru masuk setelah anatomi dan hubungannya dikunci, sebagai simulasi edukasi.',
}

/** Struktur atlas yang membuka jalur ginjal: ginjal itu sendiri, sinus dan pelvisnya. Ureter dan kelenjar adrenal tidak. */
export function isRenalStructure(name: string | null | undefined): boolean {
  if (!name) return false
  return /\bkidney\b|\brenal (pelvis|sinus)\b/i.test(name) && !/suprarenal|impression/i.test(name)
}

/** Langkah jalur ginjal yang dicapai sebuah tingkat skala di bawah tubuh, atau null untuk 'body'. */
export function renalStepForLevel(level: ScaleLevelId): RenalStep | null {
  const id: RenalStepId | null = level === 'tissue' ? 'jaringan' : level === 'cell' ? 'sel' : level === 'organelle' ? 'organel'
    : level === 'molecule' || level === 'atom' ? 'molekul' : null
  return id ? RENAL_PATH.find((s) => s.id === id) ?? null : null
}

/** Spesimen tingkat di jalur ginjal: id spesimen, atau null untuk tingkat yang sengaja kosong. */
export function renalSpecimenId(level: ScaleLevelId, moleculeChoice: string | null): string | null {
  switch (level) {
    case 'body': case 'tissue': case 'cell': return null
    case 'organelle': return 'organelle-kidney-cortex'
    case 'molecule': case 'atom': return moleculeChoice ?? 'atp'
  }
}

export function renalPathCounts(): { total: number; tersedia: number; kosong: number } {
  const tersedia = RENAL_PATH.filter((s) => s.status === 'tersedia').length
  return { total: RENAL_PATH.length, tersedia, kosong: RENAL_PATH.length - tersedia }
}
