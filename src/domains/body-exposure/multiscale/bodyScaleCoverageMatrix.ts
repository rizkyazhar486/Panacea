/**
 * Matriks cakupan Body: seluruh sistem tubuh × skala, untuk stage Your Body (/tubuh) dan tangga skalanya.
 *
 * Bagian dari ledger cakupan multiskala (universalMultiscaleVerticals.ts). Ledger itu menghitung jembatan teks
 * konseptual; matriks ini menghitung yang benar-benar bisa DILIHAT di viewer: aset yang dikirim, per sistem dan skala.
 *
 * Status per sel, dengan penyebut eksplisit:
 *   teruji        — aset ada dan alurnya lulus uji browser nyata pada SHA yang tercatat di catatan sel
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
const HRA_KIDNEY_REF = 'HuBMAP HRA v1.2, dewasa perempuan & laki-laki (CC BY 4.0); ruang koordinat terpisah dari visceral.glb'
const BODYPARTS3D_REF = 'BodyParts3D 4.0 (DBCLS, CC BY 4.0), dewasa laki-laki; ruang koordinat terpisah dari /tubuh'
const MOUSE_KIDNEY_REF = 'tikus C57BL/6 umur 8 minggu; jenis kelamin tidak dinyatakan sumber'
const PUBCHEM_REF = 'PubChem PUG REST (PD), konformer 3D terhitung dalam vakum'
const PDB_CC0_REF = 'RCSB PDB (CC0 1.0), struktur kristal sinar-X'
const ALPHAFOLD_REF = 'AlphaFold DB v6 (EMBL-EBI / DeepMind, CC BY 4.0); struktur terprediksi (lihat pLDDT di manifest.json)'

/** Sel yang diperiksa satu per satu; sisanya mengikuti aturan umum di bawah. */
const CHECKED: Partial<Record<BodySystemId, Partial<Record<BodyScaleColumn, Override>>>> = {
  urinary: {
    suborgan: {
      status: 'belum-teruji',
      assets: [
        'public/atlas/renal-cortex-left-female.glb',
        'public/atlas/renal-cortex-left-male.glb',
        'public/organs-atlas/bladder.glb',
        'public/atlas/nefrologi.glb',
      ],
      reference: HRA_KIDNEY_REF,
      note: 'Korteks ginjal kiri HRA v1.2 (perempuan & laki-laki, CC BY 4.0) plus kandung kemih & modul nefrologi BodyParts3D 4.0; belum terregistrasi ke visceral.glb.',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-kidney.glb'], reference: 'tikus (jrc_mus-kidney-3); umur dan jenis kelamin tidak dinyatakan sumber', note: '20 nukleus tersegmentasi FIB-SEM jaringan ginjal tikus (OpenOrganelle, CC BY 4.0); bukan jaringan manusia.' },
    sel: { status: 'belum-ada', assets: [], reference: '-', note: 'Potongan anotasi jrc_mus-kidney sekitar 2 µm, lebih kecil dari satu sel utuh.' },
    organel: { status: 'belum-teruji', assets: ['public/scale/organelle-kidney-cortex.glb'], reference: MOUSE_KIDNEY_REF, note: 'Korteks ginjal tikus, anotasi manual crop156, CC BY 4.0.' },
    protein: { status: 'teruji', assets: ['public/scale/renin-2v0z.json'], reference: PDB_CC0_REF, note: 'Renin manusia kompleks aliskiren (PDB 2V0Z, sinar-X 2,20 Å, wwPDB CC0 1.0), dibuka dari ginjal. Uji browser 06e34740 (1440x900 dan 390x844).' },
    molekul: { status: 'belum-teruji', assets: ['public/scale/atp-5957.json'], reference: 'tidak berlaku', note: 'ATP, konformer hitung PubChem CID 5957.' },
  },
  digestive: {
    suborgan: {
      status: 'belum-teruji',
      assets: ['public/organs-atlas/stomach.glb', 'public/organs-atlas/gallbladder.glb', 'public/atlas/gastro.glb', 'public/atlas/bilier.glb'],
      reference: BODYPARTS3D_REF,
      note: 'Model rinci lambung, kandung empedu, modul gastro, dan bilier BodyParts3D 4.0 (CC BY 4.0).',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-liver.glb'], reference: 'tikus; umur dan jenis kelamin tidak dinyatakan di scaleLadder.ts', note: 'Jaringan hati (jrc_mus-liver).' },
    organel: { status: 'belum-teruji', assets: ['public/scale/organelle-liver-crop267.glb'], reference: 'tikus (jrc_mus-liver-zon-1, crop267); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Mitokondria (3), lisosom (4), dan peroksisom (4) hasil anotasi manual FIB-SEM hati tikus (OpenOrganelle, CC BY 4.0); bukan jaringan manusia.' },
    protein: { status: 'teruji', assets: ['public/scale/amylase-1hny.json', 'public/scale/ace2-1r42.json'], reference: PDB_CC0_REF, note: 'Alfa-amilase pankreas manusia (PDB 1HNY, 1,80 Å), dibuka dari pankreas; ACE2 manusia (PDB 1R42, 2,20 Å), dibuka dari duodenum dan jejunum. wwPDB CC0 1.0. Uji browser 06e34740 (1440x900 dan 390x844), dari pankreas dan duodenum.' },
    molekul: {
      status: 'belum-teruji',
      assets: ['public/molecules/glucose.sdf', 'public/molecules/pyruvate.sdf', 'public/molecules/citrate.sdf'],
      reference: PUBCHEM_REF,
      note: 'Metabolit glikolisis & siklus sitrat (D-glukosa, piruvat, sitrat).',
    },
  },
  'lymphatic-immune': {
    suborgan: {
      status: 'belum-teruji',
      assets: ['public/organs-atlas/spleen.glb', 'public/atlas/imunologi.glb'],
      reference: BODYPARTS3D_REF,
      note: 'Model rinci limpa dan modul imunologi BodyParts3D 4.0 (CC BY 4.0).',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-thymus.glb'], reference: 'tikus (jrc_mus-thymus-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan timus (20 segmen FIB-SEM, 113,6 × 106,6 × 111,0 µm, CC BY 4.0).' },
    sel: { status: 'belum-teruji', assets: ['public/scale/cell-macrophage.glb'], reference: 'makrofag kultur; spesies tidak dinyatakan sumber', note: 'jrc_macrophage-2.' },
    organel: { status: 'belum-teruji', assets: ['public/scale/mitochondrion.glb'], reference: 'makrofag kultur; spesies tidak dinyatakan sumber', note: 'Mitokondria dari makrofag yang sama.' },
    protein: { status: 'belum-teruji', assets: ['public/struktur/1rex.pdb'], reference: PDB_CC0_REF, note: 'Lisozim manusia (PDB 1REX).' },
    molekul: { status: 'belum-teruji', assets: ['public/molecules/histamine.sdf'], reference: PUBCHEM_REF, note: 'Histamin (PubChem CID 774).' },
  },
  cardiovascular: {
    suborgan: { status: 'belum-teruji', assets: ['public/atlas/jantung-ruang.glb'], reference: BODYPARTS3D_REF, note: 'Modul ruang jantung BodyParts3D 4.0 (CC BY 4.0).' },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-heart.glb'], reference: 'tikus (jrc_mus-heart-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan jantung (20 segmen FIB-SEM, 136,5 × 138,0 × 130,2 µm, CC BY 4.0).' },
    organel: { status: 'belum-teruji', assets: ['public/scale/organelle-heart-crop423.glb'], reference: 'tikus (jrc_mus-heart-1, crop423); umur dan jenis kelamin tidak dinyatakan sumber', note: '3 nukleus hasil anotasi manual FIB-SEM jantung tikus (OpenOrganelle, CC BY 4.0); bukan jaringan manusia.' },
    protein: {
      status: 'belum-teruji',
      assets: ['public/scale/hemoglobin-4hhb.json', 'public/struktur/1r42.pdb', 'public/struktur/scn5a.pdb'],
      reference: `manusia; wwPDB (CC0 1.0) & ${ALPHAFOLD_REF}`,
      note: 'Hemoglobin (PDB 4HHB), ACE2 (PDB 1R42), dan kanal natrium jantung SCN5A/Nav1.5 (AlphaFold Q14524, mean pLDDT 67,25).',
    },
    molekul: {
      status: 'belum-teruji',
      assets: [
        'public/molecules/cholesterol.sdf',
        'public/molecules/atp.sdf',
        'public/molecules/adp.sdf',
        'public/molecules/nad-plus.sdf',
        'public/molecules/nadh.sdf',
      ],
      reference: PUBCHEM_REF,
      note: 'Kolesterol (CID 5997), ATP (CID 5957), ADP (CID 6022), NAD+ (CID 5893), dan NADH (CID 439153).',
    },
  },
  respiratory: {
    suborgan: {
      status: 'belum-teruji',
      assets: ['public/atlas/paru.glb', 'public/atlas/respirasi.glb'],
      reference: 'Z-Anatomy dewasa (CC BY-SA 4.0) & BodyParts3D 4.0 respirasi (CC BY 4.0); ruang koordinat terpisah',
      note: 'Paru/pleura Z-Anatomy dan pohon bronkus/diafragma BodyParts3D 4.0.',
    },
    protein: {
      status: 'belum-teruji',
      assets: ['public/scale/ace2-1r42.json', 'public/struktur/cftr.pdb'],
      reference: `${PDB_CC0_REF} & ${ALPHAFOLD_REF}`,
      note: 'ACE2 manusia (PDB 1R42) dan kanal klorida epitel napas CFTR (AlphaFold P13569, mean pLDDT 75,62).',
    },
    molekul: { status: 'belum-teruji', assets: ['public/molecules/oxygen.sdf', 'public/molecules/co2.sdf'], reference: PUBCHEM_REF, note: 'Oksigen O2 (CID 977) dan CO2 (CID 280).' },
  },
  nervous: {
    suborgan: {
      status: 'belum-teruji',
      assets: ['public/atlas/medula-spinalis.glb', 'public/atlas/neurologi.glb'],
      reference: BODYPARTS3D_REF,
      note: 'Modul medula spinalis dan neurologi BodyParts3D 4.0 (CC BY 4.0).',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-hippocampus.glb'], reference: 'tikus (jrc_mus-hippocampus-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan hipokampus (20 segmen FIB-SEM, 132,6 × 122,7 × 146,2 µm, CC BY 4.0).' },
    protein: {
      status: 'belum-teruji',
      assets: ['public/struktur/htt.pdb', 'public/struktur/apoe.pdb'],
      reference: `wwPDB cryo-EM (CC0 1.0) & ${ALPHAFOLD_REF}`,
      note: 'Huntingtin-HAP40 manusia (PDB 6EZ8 cryo-EM 4,0 Å) dan APOE (AlphaFold P02649, mean pLDDT 75,5).',
    },
    molekul: {
      status: 'belum-teruji',
      assets: [
        'public/molecules/acetylcholine.sdf',
        'public/molecules/dopamine.sdf',
        'public/molecules/norepinephrine.sdf',
        'public/molecules/serotonin.sdf',
        'public/molecules/gaba.sdf',
        'public/molecules/glutamate.sdf',
      ],
      reference: PUBCHEM_REF,
      note: 'Neurotransmiter utama: asetilkolin, dopamin, norepinefrin (CID 439260), serotonin, GABA, glutamat.',
    },
  },
  musculoskeletal: {
    suborgan: {
      status: 'belum-teruji',
      assets: ['public/atlas/lutut.glb', 'public/atlas/ortopedi.glb'],
      reference: BODYPARTS3D_REF,
      note: 'Modul lutut dan ortopedi BodyParts3D 4.0 (CC BY 4.0).',
    },
    protein: { status: 'teruji', assets: ['public/scale/actin-1atn.json', 'public/scale/myoglobin-3rgk.json'], reference: 'aktin kelinci (1ATN); mioglobin manusia (3RGK)', note: 'Aktin (PDB 1ATN) dan mioglobin manusia varian laboratorium K45R (PDB 3RGK), dibuka dari otot. Uji browser 06e34740 (1440x900 dan 390x844).' },
    molekul: { status: 'belum-teruji', assets: ['public/molecules/lactate.sdf', 'public/molecules/atp.sdf'], reference: PUBCHEM_REF, note: 'L-laktat (CID 107689) dan ATP (CID 5957).' },
  },
  endocrine: {
    suborgan: {
      status: 'belum-teruji',
      assets: ['public/organs-atlas/adrenal.glb', 'public/organs-atlas/pituitary.glb', 'public/atlas/tiroid.glb', 'public/atlas/endokrin.glb'],
      reference: 'BodyParts3D 4.0 (CC BY 4.0) & Z-Anatomy tiroid (CC BY-SA 4.0)',
      note: 'Adrenal, hipofisis, modul endokrin, dan tiroid/paratiroid sebagai rujukan mandiri.',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-pancreas.glb'], reference: 'tikus (jrc_mus-pancreas-4); umur dan jenis kelamin tidak dinyatakan sumber', note: '20 nukleus tersegmentasi FIB-SEM jaringan pankreas tikus (OpenOrganelle, CC BY 4.0); bukan jaringan manusia.' },
    protein: { status: 'belum-teruji', assets: ['public/scale/insulin-3i40.json', 'public/struktur/4ins.pdb'], reference: 'manusia; wwPDB (CC0 1.0)', note: 'Insulin manusia: PDB 3I40 (monomer/dimer) dan PDB 4INS (heksamer Zn2+, 1,5 Å).' },
    molekul: {
      status: 'belum-teruji',
      assets: ['public/molecules/cortisol.sdf', 'public/molecules/epinephrine.sdf', 'public/molecules/melatonin.sdf'],
      reference: PUBCHEM_REF,
      note: 'Kortisol (CID 5754), epinefrin (CID 5816), dan melatonin (CID 896).',
    },
  },
  reproductive: {
    suborgan: {
      status: 'belum-teruji',
      assets: [
        'public/atlas/obgin.glb',
        'public/atlas/obstetri.glb',
        'public/atlas/prostat.glb',
        'public/atlas/urogenital.glb',
        'public/organs-atlas/prostate.glb',
        'public/organs-atlas/testis.glb',
      ],
      reference: 'HuBMAP HRA VH_Female v1.2 (CC BY 4.0) & BodyParts3D 4.0 laki-laki (CC BY 4.0)',
      note: 'Pelvis/organ reproduksi perempuan (HRA v1.2) serta prostat, urogenital, testis & pelvis laki-laki (BodyParts3D 4.0).',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-epididymis.glb'], reference: 'tikus (jrc_mus-epididymis-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan epididimis (20 segmen FIB-SEM, 7,0 × 20,1 × 20,0 µm, CC BY 4.0).' },
    protein: {
      status: 'belum-teruji',
      assets: ['public/struktur/brca1.pdb'],
      reference: ALPHAFOLD_REF,
      note: 'BRCA1 manusia (AlphaFold P38398, 1.863 residu; mean pLDDT rendah 41,59 karena daerah tak-terstruktur panjang).',
    },
    molekul: { status: 'belum-teruji', assets: ['public/molecules/estradiol.sdf'], reference: PUBCHEM_REF, note: 'Estradiol (CID 5757).' },
  },
  'sensory-ent': {
    suborgan: {
      status: 'belum-teruji',
      assets: [
        'public/organs-atlas/eye.glb',
        'public/organs-atlas/optic-pathway.glb',
        'public/organs-atlas/larynx.glb',
        'public/organs-atlas/pharynx.glb',
        'public/organs-atlas/nasal-septum.glb',
        'public/atlas/mata.glb',
        'public/atlas/telinga.glb',
        'public/atlas/tht.glb',
      ],
      reference: 'BodyParts3D 4.0 (CC BY 4.0) & Z-Anatomy telinga (CC BY-SA 4.0)',
      note: 'Mata, jalur optik, laring, faring, septum nasi, modul mata/THT (BodyParts3D 4.0), dan telinga tengah/dalam (Z-Anatomy).',
    },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-cochlea-ihc-sgn-mouse.glb'], reference: 'tikus; BioImage Archive S-BIAD4285 (CC BY 4.0)', note: '2 sel rambut dalam dan 40 neuron ganglion spiral koklea tikus; segmentasi otomatis, bukan jaringan manusia. Berkas tissue-meissner.glb juga ada dan terkredit, tetapi belum ada struktur tubuh yang membukanya.' },
    sel: { status: 'belum-teruji', assets: ['public/scale/cell-cochlear-ihc-mouse.glb'], reference: 'tikus; BioImage Archive S-BIAD4285 (CC BY 4.0)', note: 'Satu sel rambut dalam koklea tikus; segmentasi otomatis, bukan sel manusia.' },
    protein: {
      status: 'teruji',
      assets: ['public/scale/crystallin-2wj7.json', 'public/scale/lysozyme-1rex.json'],
      reference: PDB_CC0_REF,
      note: 'AlfaB-kristalin lensa manusia (PDB 2WJ7, 2,63 Å) dan lisozim air mata/mukosa (PDB 1REX, 1,50 Å), dibuka dari lensa dan kelenjar lakrimal. Uji browser 06e34740 (1440x900 dan 390x844).',
    },
    molekul: {
      status: 'belum-teruji',
      assets: ['public/molecules/retinal.sdf'],
      reference: PUBCHEM_REF,
      note: 'Retinal (PubChem CID 638015, kromofor visual).',
    },
  },
  'integumentary-surface': {
    suborgan: { status: 'belum-teruji', assets: ['public/atlas/kulit.glb'], reference: BODYPARTS3D_REF, note: 'Modul kulit BodyParts3D 4.0 (CC BY 4.0).' },
    jaringan: { status: 'belum-teruji', assets: ['public/scale/tissue-skin.glb'], reference: 'tikus (jrc_mus-skin-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan kulit (20 segmen FIB-SEM, 121,8 × 92,6 × 117,6 µm, CC BY 4.0).' },
    protein: {
      status: 'belum-teruji',
      assets: ['public/struktur/4zry.pdb'],
      reference: PDB_CC0_REF,
      note: 'Heterodimer keratin-1/keratin-10 manusia domain 2B (PDB 4ZRY, 3,30 Å, wwPDB CC0 1.0).',
    },
    molekul: {
      status: 'belum-teruji',
      assets: ['public/molecules/cholecalciferol.sdf'],
      reference: PUBCHEM_REF,
      note: 'Kolekalsiferol / Vitamin D3 (PubChem CID 5280795, fotobiologi kulit).',
    },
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
