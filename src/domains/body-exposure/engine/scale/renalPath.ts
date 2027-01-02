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
  | 'tubuh' | 'sistem-urinaria' | 'ginjal' | 'korteks' | 'nefron' | 'jaringan' | 'sel' | 'organel' | 'molekul'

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
  /** Wilayah di dalam organ: model acuan tersendiri dari regionSpecimens.ts. */
  | { kind: 'spesimen'; specimen: string }
  /** Unit jaringan fungsional 2D teranotasi (mis. HuBMAP HRA 2D Nephron FTU, bukan mesh 3D). */
  | { kind: 'ftu'; specimen: string }
  /** Celah yang dinyatakan: viewer menampilkan alasannya, bukan bentuk pengganti. */
  | { kind: 'celah' }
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
    id: 'korteks', label: 'Korteks ginjal',
    ontology: [{ id: 'UBERON:0001225', label: 'cortex of kidney', checked: 'web-2026-12-17' }],
    relation: 'bagian dari ginjal', status: 'tersedia', truth: 'referensi',
    action: { kind: 'spesimen', specimen: 'region-kidney-cortex' },
    note: 'Korteks luar dan kolumna renalis mengelilingi piramida medula, dari model acuan ginjal kiri Human Reference Atlas (Visible Human laki-laki dewasa, CC BY 4.0). Model ini terpisah dari atlas tubuh di langkah sebelumnya dan bukan ginjal Anda.',
  },
  {
    id: 'nefron', label: 'Nefron',
    ontology: [{ id: 'UBERON:0001285', label: 'nephron', checked: 'web-2026-12-17' }],
    relation: 'berada di korteks dan medula', status: 'tersedia', truth: 'referensi',
    action: { kind: 'ftu', specimen: 'ftu-kidney-nephron' },
    note: 'Ilustrasi acuan 2D Functional Tissue Unit nefron Human Reference Atlas v1.3 (CC BY 4.0): korpuskulus renalis, tubulus proksimal (S1–S3), lengkung Henle, tubulus distal dan konektor. Duktus kolektivus ditampilkan terpisah sebagai konteks sistem pengumpul hilir (bukan segmen intrinsik nefron). Ini ilustrasi acuan 2D, bukan mesh 3D atau pindaian pasien.',
  },
  {
    id: 'jaringan', label: 'Jaringan ginjal', ontology: [], relation: 'menyusun korteks', status: 'tersedia', truth: 'referensi',
    action: { kind: 'skala', level: 'tissue' },
    note: '20 nukleus tersegmentasi dari jaringan ginjal tikus (OpenOrganelle jrc_mus-kidney-3, segmentasi machine-learning FIB-SEM, CC BY 4.0, bukan jaringan manusia).',
  },
  {
    id: 'sel', label: 'Sel ginjal',
    ontology: [{ id: 'CL:0000653', label: 'podocyte', checked: 'data-repo' }],
    relation: 'menyusun korpuskulus ginjal', status: 'tersedia', truth: 'referensi',
    action: { kind: 'skala', level: 'cell' },
    note: 'Model acuan 3D podosit glomerulus manusia (podocyte_12) dari HuBMAP HRA 3D Glomerulus FTU v1.0 (DOI 10.48539/HBM926.ZRGW.252, ditinjau S. Jain, CC BY 4.0). Ini model anatomi referensi 3D, bukan pindaian FIB-SEM (potongan FIB-SEM ginjal terbuka yang tersedia < 3 µm) dan bukan biopsi pasien.',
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

/** Struktur atlas yang membuka jalur ginjal: ginjal itu sendiri, sinus dan pelvisnya. Ureter, kelenjar adrenal, dan pembuluh atau saraf di dalam ginjal tidak. */
export function isRenalStructure(name: string | null | undefined): boolean {
  if (!name) return false
  return /\bkidney\b|\brenal (pelvis|sinus)\b/i.test(name) && !/suprarenal|impression|\b(arter(y|ies)|veins?|nerves?|plexus)\b/i.test(name)
}

/** Langkah yang tampil di tempat tubuh tanpa menjadi tingkat skala: wilayah di dalam ginjal, FTU 2D, atau celahnya. */
export function isRenalRegionStep(id: RenalStepId | null): boolean {
  const kind = RENAL_PATH.find((s) => s.id === id)?.action.kind
  return kind === 'spesimen' || kind === 'ftu' || kind === 'celah'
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
    case 'body': return null
    case 'tissue': return 'tissue-kidney'
    case 'cell': return 'cell-podocyte-hra'
    case 'organelle': return 'organelle-kidney-cortex'
    case 'molecule': case 'atom': return moleculeChoice ?? 'atp'
  }
}

export function renalPathCounts(): { total: number; tersedia: number; kosong: number } {
  const tersedia = RENAL_PATH.filter((s) => s.status === 'tersedia').length
  return { total: RENAL_PATH.length, tersedia, kosong: RENAL_PATH.length - tersedia }
}
