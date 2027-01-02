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
import { SYSTEM_ATOMIC_CONTEXTS, SYSTEM_PHYSICAL_MODELS } from './systemScaleRepresentations'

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

export type RepresentationModality =
  | 'source-geometry'
  | 'microscopy-volume'
  | 'molecular-structure'
  | 'sequence-driven'
  | 'parameterized-atomic'
  | 'biophysical-quantum'

export type EvidenceClass =
  | 'experimentally-observed'
  | 'source-derived'
  | 'scientifically-reconstructed'
  | 'computationally-predicted'
  | 'mixed-experimental-and-predicted'
  | 'mathematically-modeled'
  | 'educational-illustration'

export type AvailabilityStatus = 'AVAILABLE' | 'MISSING' | 'IN_DEVELOPMENT' | 'BLOCKED_SCIENTIFIC' | 'BLOCKED_LICENSING' | 'QUARANTINED'
export type VerificationStatus = 'VERIFIED' | 'NOT_STARTED' | 'IN_PROGRESS' | 'FAILED' | 'STALE'
export type ScientificReviewStatus = 'NOT_REVIEWED' | 'REVIEW_PENDING' | 'REVIEWED' | 'REQUIRES_CORRECTION'
export type ClinicalValidationStatus = 'NOT_VALIDATED' | 'VALIDATION_PENDING' | 'VALIDATED_FOR_DEFINED_USE' | 'NOT_APPLICABLE'
export type ContractVersion = 'v1-mesh-only' | 'v2-feasibilitas-proposed'

export type D8CounselStatus = 'CLEAR_NON_Z_ANATOMY' | 'PENDING_COUNSEL_SHAREALIKE' | 'PENDING_COUNSEL_Z_LICENSE_NC_SUBMODELS'

export interface CoverageCell {
  system: BodySystemId
  column: BodyScaleColumn
  status: CoverageStatus
  /** Berkas di public/ yang membuktikan aset ada (wajib untuk 'teruji' dan 'belum-teruji'). */
  assets: readonly string[]
  /** Usia/jenis kelamin sumber, bila diketahui; 'tidak dinyatakan' bila sumber tidak menyebutnya. */
  reference: string
  note: string
  /** Dimensi independen GENESIS FEASIBILITAS / DUALIS (tidak pernah menyatukan ketersediaan, verifikasi, lisensi, dan validasi klinis). */
  modality?: RepresentationModality
  evidenceClass?: EvidenceClass
  availabilityStatus?: AvailabilityStatus
  licenseCleared?: boolean
  d8CounselStatus?: D8CounselStatus
  verificationStatus?: VerificationStatus
  scientificReviewStatus?: ScientificReviewStatus
  clinicalValidationStatus?: ClinicalValidationStatus
  contractVersion?: ContractVersion
}

type Override = Omit<CoverageCell, 'system' | 'column'>

const ZANATOMY_REF = 'Z-Anatomy dewasa laki-laki (turunan BodyParts3D; catatan hulu NC berlaku pada ginjal/telinga untuk tinjauan D8)'
const HRA_KIDNEY_REF = 'HuBMAP HRA v1.2, dewasa perempuan & laki-laki (CC BY 4.0); ruang koordinat terpisah dari visceral.glb'
const HRA_FEMALE_REF = 'HuBMAP HRA VH_Female v1.2 (CC BY 4.0); ruang koordinat terpisah dari /tubuh'
const HRA_MALE_REF = 'HuBMAP HRA VH_Male v1.2 (CC BY 4.0); ruang koordinat terpisah dari /tubuh'
const BODYPARTS3D_REF = 'BodyParts3D 4.0 (DBCLS, CC BY 4.0), dewasa laki-laki; ruang koordinat terpisah dari /tubuh'
const MOUSE_KIDNEY_REF = 'tikus C57BL/6 umur 8 minggu; jenis kelamin tidak dinyatakan sumber'
const PUBCHEM_REF = 'PubChem PUG REST (PD), konformer 3D terhitung dalam vakum (sebagian SDF terionisasi: piruvat −1, NAD⁺ +1, ACh +1); spesiasi pH 7,4 via EBI ChEBI 2.0 (CC BY 4.0) ditampilkan di UI'
const PDB_CC0_REF = 'RCSB PDB (CC0 1.0), struktur kristal sinar-X'
const ALPHAFOLD_REF = 'AlphaFold DB v6 (EMBL-EBI / DeepMind, CC BY 4.0); struktur terprediksi (lihat pLDDT di manifest.json)'

/** Sel yang diperiksa satu per satu; sisanya mengikuti aturan umum di bawah. */
const CHECKED: Partial<Record<BodySystemId, Partial<Record<BodyScaleColumn, Override>>>> = {
  urinary: {
    suborgan: {
      status: 'teruji',
      assets: [
        'public/atlas/renal-cortex-left-female.glb',
        'public/atlas/renal-cortex-left-male.glb',
        'public/organs-atlas/bladder.glb',
        'public/atlas/nefrologi.glb',
      ],
      reference: `${HRA_KIDNEY_REF} & BodyParts3D 4.0 (dewasa laki-laki)`,
      note: 'Korteks ginjal kiri HRA v1.2 (perempuan & laki-laki, CC BY 4.0) plus kandung kemih & modul nefrologi BodyParts3D 4.0; belum terregistrasi ke visceral.glb. Uji browser 54dc8553 (1440x900 dan 390x844), modul utama nefrologi.glb.',
    },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-kidney.glb'], reference: 'tikus (jrc_mus-kidney-3); umur dan jenis kelamin tidak dinyatakan sumber', note: '20 nukleus tersegmentasi FIB-SEM jaringan ginjal tikus (OpenOrganelle, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-podocyte-hra.glb'],
      reference: 'manusia; HuBMAP HRA 3D Glomerulus FTU v1.0 (DOI 10.48539/HBM926.ZRGW.252, ditinjau S. Jain, CC BY 4.0); bukan FIB-SEM',
      note: 'Model ilustrasi referensi Maya 3D podosit glomerulus (podocyte_12, CC BY 4.0; dimensi mentah 0,0133 × 0,0246 × 0,0196 m, tanpa unit terkalibrasi µm); bukan biopsi pasien atau pindaian FIB-SEM. Uji browser 3c92348f (1440x900 dan 390x844), WebGL + no-WebGL, jalur ginjal 9/9.',
    },
    organel: { status: 'teruji', assets: ['public/scale/organelle-kidney-cortex.glb'], reference: MOUSE_KIDNEY_REF, note: 'Korteks ginjal tikus, anotasi manual crop156, CC BY 4.0. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-wt1-6b0o.json'], reference: 'manusia; wwPDB (CC0 1.0), PMID 29294058', note: 'Kompleks domain zinc-finger WT1(-KTS) manusia dengan DNA target (PDB 6B0O, sinar-X 1,55 Å, wwPDB CC0 1.0); bukan 1BNA generik. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: { status: 'teruji', assets: ['public/scale/renin-3k1w.json', 'public/scale/renin-2v0z.json'], reference: PDB_CC0_REF, note: 'Renin manusia WT (PDB 3K1W rantai B, sinar-X 1,50 Å, ekspresi sel Homo sapiens, 0 mutasi, 0 UNK, tag HIS B 341, 4 residu hilang GLU167–GLN170, mean B CA 25,55 Å², ligan BFX/CL/FMT/HSQ, wwPDB CC0 1.0; Remen et al., PMID 19853442). Arsip pembanding renin-2v0z.json (2,20 Å, ekspresi CHO) dipertahankan terpisah. Uji browser 06e34740 (1440x900 dan 390x844).' },
    molekul: { status: 'teruji', assets: ['public/scale/atp-5957.json'], reference: PUBCHEM_REF, note: 'ATP, konformer 3D netral terhitung PubChem CID 5957 (vakum; spesies pH 7,4 adalah Mg·ATP²⁻/ATP⁴⁻); MolecularChemistryStage menampilkan spesiasi dinamis Henderson–Hasselbalch pH 7,4 (physiologicalSpeciation.ts) + EBI ChEBI 2.0. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
  },
  digestive: {
    suborgan: {
      status: 'teruji',
      assets: ['public/organs-atlas/stomach.glb', 'public/organs-atlas/gallbladder.glb', 'public/atlas/gastro.glb', 'public/atlas/bilier.glb'],
      reference: `${BODYPARTS3D_REF} & ${HRA_FEMALE_REF} (bilier.glb)`,
      note: 'Model rinci lambung, kandung empedu, modul gastro (BodyParts3D 4.0, CC BY 4.0), dan bilier (HuBMAP HRA VH_Female v1.2, CC BY 4.0; ruang koordinat terpisah). Uji browser 54dc8553 (1440x900 dan 390x844), modul utama gastro.glb.',
    },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-liver.glb'], reference: 'tikus (jrc_mus-liver); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Jaringan hati tikus (jrc_mus-liver; bukan jaringan manusia). Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-hepatocyte-lean-6461.glb', 'public/scale/cell-hepatocyte.glb'],
      reference: 'tikus sehat lean fed wild-type (Mus musculus, EBI EMPIAR-10791, 6461 Lean Plasma Membrane label #66, CC0 1.0; Parlakgül G et al., Nature 2022, PMID 35264794); arsip ob/ob jrc_mus-liver-6 terpisah',
      note: 'Hepatosit tikus sehat lean fed WT utuh label #66 (FIB-SEM 8 nm isotropik, 47.232 segitiga, 2-manifold kedap air, 0 pemotongan tepi pada seluruh 6 sisi, 26,10 × 26,16 × 16,47 µm; volume mesh 1,1989 pL vs sumber 1,2128 pL, −1,15%; CC0 1.0). Bukan jaringan manusia; arsip cell-hepatocyte.glb (ob/ob steatosis) dipertahankan terpisah. Uji browser 3ab814ee (1440x900 dan 390x844).',
    },
    organel: { status: 'teruji', assets: ['public/scale/organelle-liver-crop267.glb'], reference: 'tikus zona 1 periportal (jrc_mus-liver-zon-1, crop267); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Mitokondria (3), lisosom (4), dan peroksisom (4) hasil anotasi manual FIB-SEM hati tikus zona 1 periportal (OpenOrganelle, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-hnf4a-3cbb.json'], reference: 'manusia; wwPDB (CC0 1.0), Lu et al., HNF4alpha promoter recognition (PMID 18829458)', note: 'Kompleks domain pengikat DNA HNF4α manusia dengan DNA promoter (PDB 3CBB, sinar-X 2 Å, wwPDB CC0 1.0); bukan 1BNA generik. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: { status: 'teruji', assets: ['public/scale/amylase-1hny.json', 'public/struktur/9spa.pdb', 'public/scale/ace2-1r42.json'], reference: PDB_CC0_REF, note: 'Alfa-amilase pankreas manusia (PDB 1HNY, 1,80 Å) dan ektodomain ACE2 apo manusia 19–615/805 (PDB 9SPA, sinar-X 1,79 Å, UNP Q9BYF1, 0 UNK, E. coli BL21(DE3) tak terglikosilasi, Zn²⁺ + bufer MLA, 13 hilang termasuk tag Gly0 & Ser598–His608 [8×His], mean B CA 40,2 Å²; Romanyuk et al., PMID 41875055). Arsip 1R42 (58 UNK, Sf9) dipertahankan terpisah. wwPDB CC0 1.0. Uji browser 9dce7da7 (1440x900 dan 390x844).' },
    molekul: {
      status: 'teruji',
      assets: ['public/molecules/glucose.sdf', 'public/molecules/pyruvate.sdf', 'public/molecules/citrate.sdf'],
      reference: PUBCHEM_REF,
      note: 'Metabolit glikolisis & siklus sitrat (β-D-glukopiranosa netral, piruvat SDF −1, sitrat netral; spesiasi dinamis Henderson–Hasselbalch pH 7,4 physiologicalSpeciation.ts + EBI ChEBI 2.0 ditampilkan di UI). Uji browser 54dc8553 (1440x900 dan 390x844), konformer utama glucose.sdf.',
    },
  },
  'lymphatic-immune': {
    suborgan: {
      status: 'teruji',
      assets: [
        'public/atlas/lymph-node-male.glb',
        'public/atlas/lymph-node-hra-female.glb',
        'public/atlas/thymus-hra-female.glb',
        'public/atlas/spleen-hra-female.glb',
        'public/atlas/tonsil-left-male.glb',
        'public/atlas/sternum-female.glb',
        'public/organs-atlas/spleen.glb',
        'public/atlas/imunologi.glb',
      ],
      reference: `${BODYPARTS3D_REF} & HuBMAP HRA CC BY 4.0 (lymph-node male/female v1.4, tonsil-left-male v1.2, sternum-female v1.0, thymus/spleen female v1.3; ruang koordinat terpisah)`,
      note: 'Model limpa & timus (BodyParts3D 4.0, CC BY 4.0; imunologi.glb 7 simpul) dilengkapi organ referensi manusia dewasa HuBMAP HRA CC BY 4.0: kelenjar getah bening pria (unmodified, 8 simpul glTF, anomali hulu Yao_blood_vasculature berlabel "Lymph vasculature" & 76 normal panjang-nol dicatat di public/atlas/CREDITS.txt), kelenjar getah bening perempuan (39.995 tris), timus & limpa perempuan (v1.3), tonsil palatina kiri pria (v1.2), dan sternum hematopoietik perempuan (v1.0). Uji browser cf3d9aa0 (1440x900 dan 390x844), organ pria 9dce7da7.',
    },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-thymus.glb'], reference: 'tikus (jrc_mus-thymus-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan timus tikus (20 segmen FIB-SEM, 113,6 × 106,6 × 111,0 µm, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-ctl-mouse.glb', 'public/scale/cell-macrophage.glb'],
      reference: 'tikus WT (Mus musculus, limfosit T sitotoksik CD8+ OT-I primer; OpenOrganelle jrc_ctl-id8-2 cell_seg #2, CC BY 4.0; Ritter et al., Science 2022, PMID 35446649); arsip THP-1 cell-macrophage.glb terpisah',
      note: 'Limfosit T sitotoksik CD8+ OT-I primer tikus WT utuh (cell_seg #2, FIB-SEM 8 nm isotropik, 106.676 segitiga, nm=0, 1,93 MB, 0 pemotongan tepi pada seluruh 6 sisi, 13,87 × 7,49 × 18,59 µm; sel target kanker ID8 #1 dikeluarkan ketat, 0 voksel target tersimpan): pm_seg (593,11 vs 601,96 µm³, −1,5%), selubung nukleus s3 tanpa pengisian buatan (14,34 vs 12,70 µm³, +12,9%), mitokondria (12,87 vs 13,50 µm³, −4,6%), Golgi s3 (1,17 vs 1,54 µm³, −23,7%), lisosom/granula litik (26,64 vs 26,66 µm³, −0,1%). Bukan jaringan manusia dan keadaan efektor; arsip THP-1 dipertahankan terpisah. Uji browser 7a84c1be (1440x900 dan 390x844); .panacea/scientia-terminus-verify/results.json 8/8 PASS.',
    },
    organel: {
      status: 'belum-teruji',
      assets: ['public/scale/organelle-macrophage-human.glb', 'public/scale/mitochondrion.glb'],
      reference: 'manusia primer kontrol (makrofag turunan monosit primer, EBI EMPIAR-13420, 240801_HumanMP_Control, CC0 1.0; Szkalisity Á et al., EMBO J 2025, PMID 40195500); arsip THP-1 mitochondrion.glb terpisah',
      note: 'Organel makrofag primer manusia media kontrol: nukleus (1/1, 284,29 vs 275,71 µm³), Golgi (8/10, 11,64 vs 11,97 µm³), mitokondria (63/136, 22,72 vs 33,47 µm³), dan lipid droplet (138/166, 5,48 vs 8,08 µm³); FIB-SEM 6×6×12 nm → 144 nm iso, 134.126 segitiga, nm=0, 2,42 MB, CC0 1.0. Kelas 6 ER2 sel lain dikecualikan; ER (kelas 3) dihilangkan demi anggaran render. Filter fragmen kecil menurunkan volume mito/LD ~32%. Tanpa membran plasma sel utuh (lymphatic-immune/sel tetap ditahan); arsip THP-1 dipertahankan terpisah. Uji browser 3ab814ee (1440x900 dan 390x844).',
    },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-nfkb-1svc.json', 'public/scale/dna-nfkb-1vkx.json'], reference: 'manusia (Homo sapiens); wwPDB (CC0 1.0), Müller et al., Nature 1995 (PMID 7830764)', note: 'Subunit p50 NF-κB manusia dengan utas tunggal 19-nt dupleks κB (PDB 1SVC, sinar-X 2,60 Å, monomer ASU + simetri kristalografi membentuk dimer, C62A, 54/365 residu hilang [Ala2–Pro42, Asp354–Lys366], mean B CA 71,7 Å², wwPDB CC0 1.0). Ortolog tikus 1VKX dipertahankan sebagai arsip pembanding. Uji browser 9dce7da7 (1440x900 dan 390x844).' },
    protein: { status: 'teruji', assets: ['public/struktur/1rex.pdb'], reference: PDB_CC0_REF, note: 'Lisozim manusia (PDB 1REX). Uji browser 54dc8553 (1440x900 dan 390x844).' },
    molekul: { status: 'teruji', assets: ['public/molecules/histamine.sdf'], reference: PUBCHEM_REF, note: 'Histamin (PubChem CID 774). Uji browser 54dc8553 (1440x900 dan 390x844).' },
  },
  cardiovascular: {
    suborgan: { status: 'teruji', assets: ['public/atlas/jantung-ruang.glb'], reference: HRA_FEMALE_REF, note: 'Modul ruang jantung HuBMAP HRA VH_Female v1.2 (CC BY 4.0; ruang koordinat terpisah dari /tubuh). Uji browser 54dc8553 (1440x900 dan 390x844).' },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-heart.glb'], reference: 'tikus neonatal P7 C57BL/6 (jrc_mus-heart-1)', note: 'Nukleus jaringan jantung tikus neonatal P7 (20 segmen FIB-SEM, 136,5 × 138,0 × 130,2 µm, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/ventricular-315.glb'],
      reference: 'manusia sehat (Homo sapiens, miokardium ventrikel; Zenodo 10.5281/zenodo.16362349 v3, CC BY-SA 4.0; Greiner et al., J Physiol 2026, PMID 41031902)',
      note: 'Kardiomiosit ventrikel manusia utuh label #315 (confocal 200 nm isotropik, 47.776 segitiga, 2-manifold kedap air, 0 pemotongan tepi, 47,04 × 100,07 × 36,48 µm; volume mesh 35,648 pL vs sumber 35,898 pL, −0,70%; adaptasi ShareAlike di bawah CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/; metadata penulis dikoreksi ke PMID 41031902). Hanya dirutekan ke miokardium ventrikel (bukan atrium/katup/epikardium/endokardium); sisi ventrikel & identitas donor tidak dinyatakan; bukan dari pasien pengguna. Uji browser 08aac735 (1440x900 dan 390x844).',
      d8CounselStatus: 'PENDING_COUNSEL_SHAREALIKE',
    },
    organel: { status: 'teruji', assets: ['public/scale/organelle-heart-crop423.glb'], reference: 'tikus neonatal P7 C57BL/6 (jrc_mus-heart-1, crop423)', note: '3 nukleus hasil anotasi manual FIB-SEM jantung tikus P7 (OpenOrganelle, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-nkx25-3rkq.json'], reference: 'manusia; wwPDB (CC0 1.0), PMID 22849347', note: 'Dimer homeodomain NKX2.5 manusia dengan DNA ANF-242 jantung (PDB 3RKQ, sinar-X 1,7 Å, wwPDB CC0 1.0; ion Mg2+ adalah ion bufer kristalisasi, bukan terkoordinasi DNA); bukan 1BNA generik. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: {
      status: 'teruji',
      assets: ['public/scale/hemoglobin-4hhb.json', 'public/struktur/9spa.pdb', 'public/struktur/9p24.pdb', 'public/struktur/1r42.pdb', 'public/struktur/scn5a.pdb'],
      reference: `manusia; wwPDB (CC0 1.0) & ${ALPHAFOLD_REF}`,
      note: 'Hemoglobin (PDB 4HHB), ektodomain ACE2 apo manusia 19–615/805 (PDB 9SPA, 1,79 Å, 0 UNK, E. coli tak terglikosilasi, bufer MLA; Romanyuk et al., PMID 41875055), dan subunit α kanal natrium jantung WT Nav1.5/SCN5A (tanpa subunit β, 9Z9/NAG/NA, PDB 9P24 cryo-EM 3,48 Å, UNP Q14524, 0 SEQADV, 0 UNK, ekspresi sel manusia, 758/2.016 residu hilang, mean B CA 68,9 Å²; Biswas et al., PMID 41698958). Arsip pembanding 1R42 (58 UNK) dan AlphaFold scn5a.pdb dipertahankan terpisah. Uji browser 9dce7da7 (1440x900 dan 390x844).',
    },
    molekul: {
      status: 'teruji',
      assets: [
        'public/molecules/cholesterol.sdf',
        'public/molecules/atp.sdf',
        'public/molecules/adp.sdf',
        'public/molecules/nad-plus.sdf',
        'public/molecules/nadh.sdf',
      ],
      reference: PUBCHEM_REF,
      note: 'Kolesterol (CID 5997), ATP (CID 5957), ADP (CID 6022), NAD+ (CID 5893), dan NADH (CID 439153). Uji browser 54dc8553 (1440x900 dan 390x844), konformer utama cholesterol.sdf.',
    },
  },
  respiratory: {
    suborgan: {
      status: 'teruji',
      assets: [
        'public/atlas/paru-hra-female.glb',
        'public/atlas/trakea-hra-female.glb',
        'public/atlas/laring-hra-female.glb',
        'public/atlas/paru.glb',
        'public/atlas/respirasi.glb',
      ],
      reference: `${HRA_FEMALE_REF} (paru/trakea/laring HRA v1.1–v1.4, CC BY 4.0), BodyParts3D 4.0 respirasi (CC BY 4.0), & Z-Anatomy dewasa paru.glb (CC BY-SA 4.0, dipertahankan untuk simpul Pleura); ruang koordinat terpisah`,
      note: 'HuBMAP HRA CC BY 4.0 VH_F_respiratory_system (paru-hra-female.glb, 75 simpul, 59.969 tris — tepi terbuka pada kartilago hasil penyederhanaan diungkapkan), trakea, dan laring di samping pohon bronkus/diafragma BodyParts3D 4.0. Arsip Z-Anatomy paru.glb tetap aktif di organModels.ts & lifeOrganizationContinuum.ts karena memuat simpul Pleura bernama yang tidak ada pada paru-hra-female.glb; oleh karena itu status D8 Z-Anatomy pada respirasi tetap PENDING_COUNSEL_Z_LICENSE_NC_SUBMODELS / CC BY-SA 4.0. Uji browser cf3d9aa0 (1440x900 dan 390x844).',
    },
    jaringan: {
      status: 'teruji',
      assets: ['public/scale/tissue-alveolar-human-hpcls.glb', 'public/scale/tissue-airway.glb'],
      reference: 'manusia primer kontrol hPCLS kultur 5 hari (Homo sapiens, NCBITaxon_9606; BioImage Archive S-BIAD3785, DOI 10.6019/S-BIAD3785, CC BY 4.0; Isabel Uwagboe, King\'s College London); arsip BCi-NS1.1 ALI tissue-airway.glb dipertahankan terpisah untuk trakea/saluran napas konduktif',
      note: 'Percabangan septum alveolar manusia primer (Nikon W1 SoRA 20× Air, 0,650 × 0,650 × 0,900 µm/voksel; potongan interior 110,52 × 110,51 × 64,82 µm, 3 lapisan: Alveolar_Wall_HT1_56 [CH2 AF647], AT2_Cells_HT2_280 [CH1 AF488], Alveolar_Nuclei_DAPI [CH0], 133.904 tris, nm=0, tepi batas potongan diungkapkan, elongasi PSF aksial 20× Air & kultur eks vivo 5 hari; usia/jenis kelamin donor tidak dinyatakan). Arsip kultur BCi-NS1.1 ALI tissue-airway.glb tetap tersedia untuk trakea. Uji browser ae1df528 (1440x900 dan 390x844).',
    },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-at2-pneumocyte-human.glb'],
      reference: 'manusia primer kontrol hPCLS kultur 5 hari (Homo sapiens, pneumosit AT2 CL:0002063; BioImage Archive S-BIAD3785, DOI 10.6019/S-BIAD3785, CC BY 4.0; Isabel Uwagboe, King\'s College London); usia/jenis kelamin/lobus donor tidak dinyatakan',
      note: 'Pneumosit AT2 manusia primer tunggal terisolasi & tidak terpotong (Nikon W1 SoRA 20× Air, 0,650 × 0,650 × 0,900 µm/voksel): AT2_Pneumocyte_HT2_280 (CH1 AF488, 1.363 voksel, 2.540 tris, iso=0,4594, 518,28 vs 518,28 µm³, 0,00%, 2-manifold tertutup nm=0 bnd=0, clippedFaces=0, 9,00 × 9,76 × 21,33 µm) + 1 nukleus terasosiasi AT2_Nucleus_DAPI (CH0, 427 voksel, 988 tris, iso=0,4409, 162,37 vs 162,37 µm³, 0,00%, tumpang tindih 115,60 µm³ / 71,2%, nm=0 bnd=0). Keterbatasan: antibodi permukaan apikal HT2-280 (kutub basal nukleus menonjol melewati tepi apikal), elongasi PSF aksial 20× Air dalam irisan 400 µm (21,33 µm), kultur eks vivo 5 hari; uji sensitivitas ambang ±20% (1.600=903,09 / 2.000=518,28 / 2.400=298,12 µm³). Uji browser ae1df528 (1440x900 dan 390x844).',
    },
    organel: {
      status: 'teruji',
      assets: ['public/scale/organelle-airway-nuclei.glb'],
      reference: 'manusia kultur ALI 28 hari (lini sel BCi-NS1.1, jrc_hum-airway-14953vc; bukan biopsi natif)',
      note: '3 nukleus interior kultur ALI 28 hari BCi-NS1.1 manusia (21,78 × 21,26 × 22,03 µm, s1 256 nm, OpenOrganelle CC BY 4.0); bukan satu sel utuh. Uji browser fda02695 (1440x900 dan 390x844).',
    },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-nkx21-36nb.json'], reference: 'manusia; wwPDB (CC0 1.0), PMID 42565819', note: 'Homeodomain NKX2-1/TTF-1 manusia dengan DNA palindromik (PDB 36NB, sinar-X 3,26 Å, wwPDB CC0 1.0); faktor utama epitel paru (juga tiroid). Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: {
      status: 'teruji',
      assets: ['public/struktur/9spa.pdb', 'public/struktur/7svd.pdb', 'public/scale/ace2-1r42.json', 'public/struktur/cftr.pdb'],
      reference: `${PDB_CC0_REF} (wwPDB CC0 1.0, cryo-EM & sinar-X manusia) & ${ALPHAFOLD_REF}`,
      note: 'Ektodomain ACE2 apo manusia (PDB 9SPA, sinar-X 1,79 Å, 0 UNK, bufer MLA; Romanyuk et al., PMID 41875055) dan CFTR manusia terfosforilasi + ATP/Mg + Lumacaftor (PDB 7SVD cryo-EM 2,70 Å, UNP P13569, sel manusia, E1371Q, 307/1.480 residu hilang di rantai A, rantai B berisi 17 UNK domain-R + 1 UNX + D12/D10/CLR, mean B CA 56,3 Å²; Fiedorczuk & Chen, PMID 34995514). Arsip 1R42 (58 UNK) dan AlphaFold cftr.pdb dipertahankan terpisah. Uji browser 9dce7da7 (1440x900 dan 390x844).',
    },
    molekul: { status: 'teruji', assets: ['public/molecules/oxygen.sdf', 'public/molecules/co2.sdf'], reference: PUBCHEM_REF, note: 'Oksigen O2 (CID 977) dan CO2 (CID 280). Uji browser 54dc8553 (1440x900 dan 390x844), konformer utama oxygen.sdf.' },
  },
  nervous: {
    suborgan: {
      status: 'teruji',
      assets: ['public/atlas/medula-spinalis.glb', 'public/atlas/neurologi.glb'],
      reference: `${HRA_FEMALE_REF} (medula-spinalis.glb) & ${BODYPARTS3D_REF} (neurologi.glb)`,
      note: 'Modul medula spinalis (HuBMAP HRA VH_Female v1.2, 29/31 segmen — S5 & Co1 tidak tersedia) dan neurologi (BodyParts3D 4.0; ruang koordinat terpisah). Uji browser 54dc8553 (1440x900 dan 390x844), modul utama neurologi.glb.',
    },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-hippocampus.glb'], reference: 'tikus (jrc_mus-hippocampus-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan hipokampus tikus (20 segmen FIB-SEM, 132,6 × 122,7 × 146,2 µm, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-pyramidal-neuron-human.glb', 'public/scale/cell-neuron-h01-human.glb', 'public/scale/cell-choroid-plexus.glb'],
      reference: 'manusia dewasa (Homo sapiens): (1) NMO_107146 neokorteks L2/3 (Molnár et al., eLife 2016, PMID 27536876, dual CC BY 4.0); (2) H01 lobus temporal L2 #955432427 (Shapson-Coe et al., Science 2024, PMID 38723085, CC BY 4.0)',
      note: 'Dua rekonstruksi neuron kortikal manusia dewasa koeksisten (keduanya CC BY 4.0): (1) Neuron piramidal neokorteks L2/3 NMO_107146 (1.285,6 × 1.237,9 × 276,2 µm, radius soma 9,342 µm, panjang total 40.154 µm, 157.876 tris, 0 degenerat; rekonstruksi tubular SWC biocytin dengan batas radius tampilan akson ≥0,85 µm & dendrit ≥1,2 µm, proksi kortikal lintas-wilayah bukan lobus piramidalis tiroid, jaringan akses bedah tumor dalam, penyusutan tak dikoreksi, ketebalan 70 vs 60 µm); (2) Neuron piramidal korteks temporal L2 H01 segmen #955432427 (EM 3D proofread_104, 94.168 tris, terbuka/tidak kedap air nm=0 dengan tepi batas ROI pada prosesus distal, extras.unit=micrometre; volume voksel terpublikasi H01 NVx=2.042,51 µm³, volume bertanda mesh terbuka tidak dilaporkan karena bukan permukaan tertutup). cell-choroid-plexus.glb (tikus embrio) diarsipkan khusus untuk pleksus koroid. Uji browser ae1df528 (1440x900 dan 390x844).',
    },
    organel: {
      status: 'teruji',
      assets: ['public/scale/organelle-human-pyramidal-mito.glb', 'public/scale/organelle-cortex-mito.glb'],
      reference: 'manusia dewasa (Homo sapiens, serebrum, neuron piramidal jaringan asli non-penyakit; umur/kelamin tak dinyatakan); BioImage Archive S-BIAD2808 MitoEM 2.0 Dataset006_ME2-Pyra (DOI 10.6019/S-BIAD2808, CC0 1.0)',
      note: '16 mitokondria neuron piramidal manusia dewasa tak terpotong hasil proofreading ahli (level keyakinan 5, ssSEM 8×8×30 nm; quirk header NIfTI xyzt_units=\'mm\' dicatat, jarak fisik diverifikasi via file_list_images6.tsv & dataset.json; 4,04 × 3,81 × 11,46 µm, 121.154 tris, 2-manifold tertutup nm=0 bnd=0, 0 pemotongan tepi, 2,7918 vs 2,7944 µm³, −0,09%, CC0 1.0). Arsip mitokondria tikus organelle-cortex-mito.glb dipertahankan terpisah. Uji browser 1a57b1f3 (1440x900 dan 390x844).',
    },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-foxp2-2a07.json', 'public/scale/dna-neurod1-2ql2.json'], reference: 'manusia (Homo sapiens); wwPDB (CC0 1.0), Stroud et al., Structure 2006 (PMID 16407075)', note: 'Domain forkhead FOXP2 manusia dengan DNA target (PDB 2A07, sinar-X 1,90 Å, subset rantai A,B,F,G dari ASU dekamer, E. coli/DNA sintetis, 2 MG, mutasi D502I tak termodelkan [F mulai Val503, G Pro506], ekor hilang F:11/G:14 aa, mean B CA 39,1 Å², wwPDB CC0 1.0). Ortolog tikus NeuroD1 2QL2 dipertahankan sebagai arsip pembanding. Uji browser 9dce7da7 (1440x900 dan 390x844).' },
    protein: {
      status: 'teruji',
      assets: ['public/struktur/9pmw.pdb', 'public/struktur/2l7b.pdb', 'public/struktur/6x9o.pdb', 'public/struktur/htt.pdb', 'public/struktur/apoe.pdb'],
      reference: `wwPDB cryo-EM & NMR (CC0 1.0); arsip AlphaFold ${ALPHAFOLD_REF}`,
      note: 'Dua struktur eksperimental utama (wwPDB CC0 1.0): (1) Huntingtin HTTQ23–HAP40 + makrosiklus sintetis HHL1/HD4/HL2 (PDB 9PMW cryo-EM 2,10 Å, UNP P42858/P23610, bakulovirus, 0 UNK, konflik VAL1049PRO/PRO1051LEU, varian TYR2309HIS/VAL2786ILE, 30 residu tag, 867 residu polimer hilang [A:728, B:139] + 3 tutup terminal makrosiklus, mean B CA 46,6 Å²; Fanti et al., PMID 41838909); (2) Apolipoprotein E3 manusia penuh (PDB 2L7B NMR larutan model 1/20, UNP P02649, E. coli, 299/307 aa [97,4%], tag 8×His −7..0, 5 mutasi solubilisasi F257A/W264R/V269A/L279Q/V287E; kolom 60–66 PDB bukan B-faktor kristalografi; Chen et al., PMID 21873229). Arsip pembanding 6X9O (2,60 Å), 6EZ8 (4,0 Å), dan AlphaFold apoe.pdb (pLDDT 75,5) dipertahankan terpisah. Uji browser 9dce7da7 (1440x900 dan 390x844).',
    },
    molekul: {
      status: 'teruji',
      assets: [
        'public/molecules/acetylcholine.sdf',
        'public/molecules/dopamine.sdf',
        'public/molecules/norepinephrine.sdf',
        'public/molecules/serotonin.sdf',
        'public/molecules/gaba.sdf',
        'public/molecules/glutamate.sdf',
      ],
      reference: PUBCHEM_REF,
      note: 'Neurotransmiter utama: asetilkolin, dopamin, norepinefrin (CID 439260), serotonin, GABA, glutamat. Uji browser 54dc8553 (1440x900 dan 390x844), konformer utama dopamine.sdf.',
    },
  },
  musculoskeletal: {
    suborgan: {
      status: 'teruji',
      assets: ['public/atlas/lutut.glb', 'public/atlas/ortopedi.glb'],
      reference: `${HRA_FEMALE_REF} (lutut.glb) & ${BODYPARTS3D_REF} (ortopedi.glb)`,
      note: 'Modul lutut (HuBMAP HRA VH_Female v1.2, CC BY 4.0) dan ortopedi (BodyParts3D 4.0; ruang koordinat terpisah). Uji browser 54dc8553 (1440x900 dan 390x844), modul utama ortopedi.glb.',
    },
    jaringan: {
      status: 'teruji',
      assets: ['public/scale/tissue-trabecular-bone.glb', 'public/scale/tissue-skeletal-muscle.glb'],
      reference: 'Zenodo 10.5281/zenodo.11061947 (CC BY 4.0; spesies/situs tulang tidak dinyatakan) & EBI EMPIAR-10070 (CC0 1.0; tikus Mus musculus otot rangka paravaskular, Glancy et al., Nature 2015, DOI 10.1038/nature14614)',
      note: 'Dua spesimen koeksisten (dihitung 1 sel matriks): (1) tulang trabekular micro-CT (BV/TV mentah 29,29% — pasca-desimasi belum terverifikasi, 17,41 µm NIfTI vs 17,59 µm ringkasan deposit, 1.742 µm, spesies tidak dinyatakan; Uji browser d4ec83d4 (1440x900 dan 390x844)); (2) otot rangka paravaskular tikus EMPIAR-10070 CC0 1.0 (11,47 × 16,78 × 3,19 µm, 15 nm isotropik header MRC vs 50 nm XML 3,33×; extras.unit=micrometre ditambahkan; bukan jaringan manusia; rbc_seg.1 kemungkinan RBC tergabung; Uji browser 748133b9 (1440x900 dan 390x844)).',
    },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-chondrocyte-sibole.glb'],
      reference: 'kondrosit kartilago artikular hidup + matriks periselular (Zenodo 10.5281/zenodo.5874143, Sibole SC et al., Ann Biomed Eng 2022, PMID 34993700, CC BY 4.0); spesies/jenis kelamin/sendi donor tidak dinyatakan dalam metadata terbuka',
      note: 'Kondrosit artikular hidup utuh (two-photon XYZ 0,159 × 0,159 × 1,000 µm/voksel): badan sel Chondrocyte_Calcein_C001 (19.220 segitiga, 2-manifold tertutup nm=0 bnd=0, 0 pemotongan tepi pada seluruh 6 sisi, 8,19 × 13,72 × 13,00 µm; 599,50 vs 602,85 µm³, −0,56%) + halo PericellularMatrix_DTAF_C002 (pengayaan 1,87×, 75.716 segitiga, nm=0 bnd=0). Spesies/jenis kelamin/sendi donor tidak dinyatakan pada metadata Zenodo maupun abstrak studi terkait, dan bukan osteosit, serabut otot rangka, maupun sel kartilago elastik. Uji browser cf3d9aa0 (1440x900 dan 390x844).',
    },
    organel: {
      status: 'teruji',
      assets: ['public/scale/organelle-muscle-human.glb'],
      reference: 'manusia (Homo sapiens, laki-laki dewasa 22 tahun, biopsi otot rangka vastus lateralis GT_073/A3); Zenodo 10.5281/zenodo.5873883 (CC BY 4.0), Caffrey et al., J Struct Biol 2019 (PMID 30914296)',
      note: 'Retikulum mitokondria (16 klaster) dan Z-disk sarkomer (12 segmen) otot rangka manusia FIB-SEM 30 nm (13,56 × 11,76 × 4,68 µm, 28 mesh, CC BY 4.0); volume subseluler, bukan serabut otot utuh. Uji browser de5f6458 (1440x900 dan 390x844), legenda Mitochondria & Sarcomere Z-disks teruji.',
    },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-mef2a-1egw.json', 'public/scale/dna-myod-1mdy.json'], reference: 'manusia (Homo sapiens); wwPDB (CC0 1.0), Santelli & Richmond, J Mol Biol 2000 (PMID 10715212)', note: 'Homodimer inti MEF2A manusia WT (2–78/507 aa) dengan DNA target otot rangka (PDB 1EGW, sinar-X 1,50 Å, rantai A,B,E,F, 0 SEQADV, E. coli/DNA sintetis, 11 residu ujung-C hilang, altloc A, mean B CA 21,2 Å², wwPDB CC0 1.0). Ortolog tikus MyoD 1MDY dipertahankan sebagai arsip pembanding. Uji browser 9dce7da7 (1440x900 dan 390x844).' },
    protein: { status: 'teruji', assets: ['public/struktur/9duu.pdb', 'public/scale/actin-1atn.json', 'public/scale/myoglobin-3rgk.json'], reference: 'aktin rangka manusia WT F-actin (9DUU, P68133, 0 SEQADV, Sf9; wwPDB CC0 1.0), arsip aktin kelinci + DNase I sapi Bos taurus 40,6% (1ATN), & mioglobin manusia mutan ganda K45R/C110A 1–149 Fe³⁺ aquomet (3RGK)', note: 'F-aktin otot rangka manusia WT ACTA1 trimer rantai A–C dari A–F (PDB 9DUU, cryo-EM 3,4 Å, UNP P68133, TaxID 9606, 0 SEQADV, 371/375 aa/protomer termasuk residu termodifikasi HIC 73 N3-metilhistidin sebagai HETATM, ekspresi Sf9, ADP+MG, phalloidin dilepas, HELIX/SHEET dipertahankan, 0 CONECT, wwPDB CC0 1.0); 1ATN dipertahankan sebagai arsip pembanding; 3RGK adalah satu-satunya struktur mioglobin Homo sapiens P02144 di seluruh wwPDB (K45R/C110A, 1–149/153, Fe³⁺ aquomet). Uji browser 08aac735 (1440x900 dan 390x844).' },
    molekul: { status: 'teruji', assets: ['public/molecules/lactate.sdf', 'public/molecules/atp.sdf'], reference: PUBCHEM_REF, note: 'L-laktat (CID 107689) dan ATP (CID 5957). Uji browser 54dc8553 (1440x900 dan 390x844), konformer utama lactate.sdf.' },
  },
  endocrine: {
    suborgan: {
      status: 'teruji',
      assets: ['public/organs-atlas/adrenal.glb', 'public/organs-atlas/pituitary.glb', 'public/atlas/tiroid.glb', 'public/atlas/endokrin.glb'],
      reference: 'BodyParts3D 4.0 (CC BY 4.0) & Z-Anatomy tiroid (CC BY-SA 4.0)',
      note: 'Adrenal, hipofisis, modul endokrin, dan tiroid/paratiroid sebagai rujukan mandiri. Uji browser 54dc8553 (1440x900 dan 390x844), modul utama tiroid.glb.',
    },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-pancreas.glb'], reference: 'tikus (jrc_mus-pancreas-4); umur dan jenis kelamin tidak dinyatakan sumber', note: '20 nukleus tersegmentasi FIB-SEM jaringan pankreas tikus (OpenOrganelle, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-beta-pancreas.glb'],
      reference: 'tikus (sel beta pankreas primer, high_c1); Zenodo 10.5281/zenodo.8114392 (CC BY 4.0), Müller et al., J Cell Biol 2021 (PMID 33326005); Nat Protoc 2024 (PMID 38424188)',
      note: 'Sel beta pankreas primer tikus utuh (11,78 × 11,04 × 17,14 µm; membran plasma, nukleus, Golgi, 12 klaster mitokondria, 20 granul insulin interior; 38 mesh dari masker koreksi manual FIB-SEM 16 nm). Bukan jaringan manusia. Uji browser 180f09de (1440x900 dan 390x844).',
    },
    organel: { status: 'teruji', assets: ['public/scale/organelle-beta-granules.glb'], reference: 'tikus (sel beta pankreas primer terstimulasi glukosa tinggi, high_c1); Zenodo 10.5281/zenodo.8114392 (CC BY 4.0), Müller et al., J Cell Biol 2021 (PMID 33326005); Nat Protoc 2024 (PMID 38424188)', note: '18 granul sekretori insulin interior hasil koreksi manual FIB-SEM 16 nm (2,52 × 2,26 × 2,66 µm; median diameter ~449 nm); bukan jaringan manusia dan bukan satu sel utuh. Uji browser 54dc8553 (1440x900 dan 390x844).' },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-hnf1a-8pi8.json', 'public/scale/dna-pdx1-2h1k.json'], reference: 'manusia (Homo sapiens); wwPDB (CC0 1.0), Kind et al., JCI Insight 2024 (PMID 38855865)', note: 'Domain pengikat DNA HNF-1A manusia dengan DNA promoter P2-HNF4A (PDB 8PI8, sinar-X 2,30 Å, E. coli BL21(DE3) Rosetta, tag Gly82 tak termodelkan, 58/396 residu hilang termasuk linker A:182–199 & B:180–200, 2 GOL, mean B CA 64,8 Å², wwPDB CC0 1.0). Ortolog hamster PDX1 2H1K dipertahankan sebagai arsip pembanding. Uji browser 9dce7da7 (1440x900 dan 390x844).' },
    protein: { status: 'teruji', assets: ['public/struktur/1mso.pdb', 'public/scale/insulin-3i40.json', 'public/struktur/4ins.pdb'], reference: 'manusia WT T6 (1MSO, P01308, THR-B30, 0 SEQADV, 2 Zn2+ occ 0.33; wwPDB CC0 1.0) & monomer B30=ALA (3I40) & arsip babi Sus scrofa (4INS)', note: 'Insulin manusia WT T6 (PDB 1MSO, sinar-X 1,00 Å, UNP P01308, THR-B30, 0 SEQADV; sintesis kimia SOURCE: SYNTHETIC: YES; ASU berisi 2 dimer AB saja — bukan heksamer T6 penuh — + 2 ion Zn²⁺ occ 0,33 membentuk heksamer melalui simetri kristalografi 3-lipat; 9 residu altloc A occ 0,50–0,60 dengan konformer B dibuang; dipangkas ke N/CA/C/O/CB, wwPDB CC0 1.0); PDB 3I40 (monomer B30=ALA) dan PDB 4INS (babi Sus scrofa TaxID 9823) dipertahankan sebagai arsip pembanding. Uji browser 08aac735 (1440x900 dan 390x844).' },
    molekul: {
      status: 'teruji',
      assets: ['public/molecules/cortisol.sdf', 'public/molecules/epinephrine.sdf', 'public/molecules/melatonin.sdf'],
      reference: PUBCHEM_REF,
      note: 'Kortisol (CID 5754), epinefrin (CID 5816), dan melatonin (CID 896). Uji browser 54dc8553 (1440x900 dan 390x844), konformer utama cortisol.sdf.',
    },
  },
  reproductive: {
    'sistem-organ': {
      status: 'teruji',
      assets: [
        'public/anatomy/visceral.glb',
        'public/atlas/uterus-hra-female.glb',
        'public/atlas/ovary-hra-female-left.glb',
        'public/atlas/ovary-hra-female-right.glb',
        'public/atlas/fallopian-tube-hra-female-left.glb',
      ],
      reference: `${ZANATOMY_REF} (visceral.glb) & ${HRA_FEMALE_REF} (uterus/ovarium/tuba fallopii HRA v1.2–v1.3, CC BY 4.0)`,
      note: 'visceral.glb memiliki 0 mesh perempuan; dipasangkan dengan model referensi perempuan dewasa HuBMAP HRA CC BY 4.0 untuk uterus (v1.2), ovarium kiri/kanan (v1.3), dan tuba fallopii kiri (v1.2) pada ruang koordinat terpisah (D8 NC counsel pada visceral.glb masih tertunda). Uji browser cf3d9aa0 (1440x900 dan 390x844).',
    },
    suborgan: {
      status: 'teruji',
      assets: [
        'public/atlas/obgin.glb',
        'public/atlas/obstetri.glb',
        'public/atlas/prostat.glb',
        'public/atlas/urogenital.glb',
        'public/atlas/uterus-hra-female.glb',
        'public/atlas/ovary-hra-female-left.glb',
        'public/atlas/ovary-hra-female-right.glb',
        'public/atlas/fallopian-tube-hra-female-left.glb',
        'public/organs-atlas/prostate.glb',
        'public/organs-atlas/testis.glb',
      ],
      reference: `${HRA_FEMALE_REF} (obgin/uterus/ovary/fallopian HRA) & ${HRA_MALE_REF} (prostat.glb) & ${BODYPARTS3D_REF} (urogenital/testis)`,
      note: 'Pelvis/organ reproduksi perempuan (HRA VH_Female v1.2/v1.3 termasuk uterus, ovarium kiri/kanan, tuba fallopii kiri) serta prostat (HRA VH_Male v1.2, hak cipta GLB dikoreksi Female→Male), urogenital, testis & pelvis laki-laki (BodyParts3D 4.0). Uji browser cf3d9aa0 (1440x900 dan 390x844).',
    },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-epididymis.glb'], reference: 'tikus jantan (jrc_mus-epididymis-1); umur tidak dinyatakan sumber (khusus organ laki-laki)', note: 'Nukleus jaringan epididimis tikus jantan (20 segmen FIB-SEM, 7,0 × 20,1 × 20,0 µm, desimasi kasar 12–28 vert/nukleus, CC BY 4.0); bukan jaringan manusia dan bukan organ perempuan. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'belum-teruji',
      assets: ['public/scale/cell-cytotrophoblast-human.glb'],
      reference: 'manusia sehat cukup bulan genotipe janin (Homo sapiens, sitotrofoblas plasenta normal; BioImage Archive S-BIAD3408, CC BY 4.0; Acharya et al., Nat Commun 2026, PMID 42420306)',
      note: 'Sitotrofoblas villous plasenta manusia normal genotipe janin (array tomography 24 × 24 × 80 nm; 12,44 × 12,52 × 6,56 µm; extras.unit=micrometre ditambahkan; pemotongan Z datar pada ketiga lapisan di maxZ=+3,28 µm, z=187,5/189; khusus plasenta — tidak lagi dirutekan ke organ laki-laki atau uterus/ovarium non-hamil; cell-hela.glb diarsipkan terpisah sebagai referensi karsinoma serviks). Uji browser 748133b9 (1440x900 dan 390x844), koeksisten dengan FTU prostat HRA 2D ftu-prostate-glandular-acinus.png.',
    },
    organel: { status: 'teruji', assets: ['public/scale/organelle-epididymis-nuclei.glb'], reference: 'tikus jantan C57BL/6 6 bulan (jrc_mus-epididymis-2, DOI 10.25378/janelia.23407907, CC BY 4.0); bukan jaringan manusia & khusus laki-laki', note: '3 nukleus kecil epididimis tikus jantan (3,33 × 16,46 × 15,72 µm; volume 4,47–4,99 µm³ konsisten dengan kepala sperma/fragmen; tidak lagi dirutekan ke organ perempuan). Uji browser 502a6570 (1440x900 dan 390x844).' },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-esr1-1hcq.json'], reference: 'manusia; wwPDB (CC0 1.0), PMID 8221895', note: 'Domain pengikat DNA reseptor estrogen alfa (ERα) manusia dengan DNA ERE (PDB 1HCQ, sinar-X 2,4 Å, wwPDB CC0 1.0); bukan 1BNA generik. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: {
      status: 'teruji',
      assets: ['public/struktur/1gwr.pdb', 'public/struktur/8rs8.pdb', 'public/struktur/brca1.pdb'],
      reference: `${PDB_CC0_REF} (1GWR ESR1_HUMAN & 8RS8 BRCA1_HUMAN) & ${ALPHAFOLD_REF} (BRCA1 arsip)`,
      note: 'Reseptor estrogen alfa manusia fragmen LBD 305–549/595 aa (41%) homodimer + 17β-estradiol + TIF2 (PDB 1GWR, 2,40 Å; Wärnmark et al., PMID 11937504) serta fragmen domain BRCT tandem BRCA1 manusia (210/1.863 aa, 11,3%; domain perbaikan DNA ubikuitus) + fosfopeptida sintetis RIF1 SEP2265 (PDB 8RS8, rantai A+E, sinar-X 1,31 Å, 8 residu hilang, mean B CA A+E 23,0 Å²; Dong et al., PMID 40595496). Arsip AlphaFold brca1.pdb (80,4% pLDDT <50) dipertahankan terpisah. Uji browser 9dce7da7 (1440x900 dan 390x844).',
    },
    molekul: { status: 'teruji', assets: ['public/molecules/estradiol.sdf'], reference: PUBCHEM_REF, note: 'Estradiol (CID 5757). Uji browser 54dc8553 (1440x900 dan 390x844).' },
  },
  'sensory-ent': {
    suborgan: {
      status: 'teruji',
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
      note: 'Mata (4 segitiga liar x>0 pada Right choroid & 14 segitiga liar x>0 pada Right cornea eye.glb telah dibersihkan; seluruh 26 simpul memiliki 0 simpul X salah tanda), jalur optik, laring, faring, septum nasi, modul mata/THT (BodyParts3D 4.0), dan telinga tengah/dalam (Z-Anatomy). Uji browser 9dce7da7 (1440x900 dan 390x844).',
    },
    jaringan: {
      status: 'teruji',
      assets: ['public/scale/tissue-cochlea-ihc-sgn-mouse.glb', 'public/scale/tissue-meissner.glb'],
      reference: 'tikus WT 52 hari koklea kanan M_02R (Mus musculus, NCBITaxon_10090, UBERON:0001844, kelamin tak dinyatakan; BioImage Archive S-BIAD4285, DOI 10.6019/S-BIAD4285, CochleaNet CC BY 4.0)',
      note: 'Segmen koklea ko-teregistrasi (326,91 × 174,84 × 272,05 µm, s1 isotropik 0,76 µm): 2 sel rambut dalam Vglut3+ (3.678 tris) + 40 neuron ganglion spiral PV+ terpisah secara spasial di kanal Rosenthal (30.964 tris, minDistToIHC=214,1 µm, 0 tumpang-tindih IHC; seluruhnya 2-manifold tertutup nm=0 bnd=0, clippedFaces=0; segmentasi otomatis 3D U-Net tanpa proofreading manual, M_02R bukan data latih). Spesimen tikus non-manusia. tissue-meissner.glb dipertahankan khusus untuk kulit glabrosa. Uji browser 1a57b1f3 (1440x900 dan 390x844).',
    },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-cochlear-ihc-mouse.glb', 'public/scale/cell-lamellar.glb'],
      reference: 'tikus WT 52 hari koklea kanan M_02R (Mus musculus, NCBITaxon_10090, UBERON:0001844, kelamin tak dinyatakan; BioImage Archive S-BIAD4285, DOI 10.6019/S-BIAD4285, Roos L et al., CochleaNet DOI 10.1101/2025.11.16.688700, CC BY 4.0)',
      note: 'Sel rambut dalam (IHC) koklea Vglut3+ #137 (12,97 × 22,83 × 20,16 µm, 5.220 tris, 2-manifold tertutup nm=0 bnd=0, 0 pemotongan tepi, 1.893,93 vs 1.894,73 µm³, −0,04%; light-sheet isotropik 0,38 µm, segmentasi otomatis 3D U-Net tanpa proofreading manual, M_02R bukan data latih). Spesimen tikus non-manusia. cell-lamellar.glb (korpuskel Meissner cakar depan tikus) dipertahankan khusus untuk reseptor taktil kulit glabrosa. Uji browser fda02695 (1440x900 dan 390x844).',
    },
    organel: {
      status: 'teruji',
      assets: ['public/scale/organelle-meissner-nuclei.glb'],
      reference: 'tikus P21 C57BL/6J (jrc_mus-meissner-corpuscle-2, CC BY 4.0); bukan jaringan manusia',
      note: '3 nukleus interior korpuskel Meissner tikus P21 (20,55 × 16,12 × 18,76 µm, s1 192 nm, segmentasi instance FIB-SEM, CC BY 4.0). Uji browser 502a6570 (1440x900 dan 390x844).',
    },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-pax6-6pax.json'], reference: 'manusia; wwPDB (CC0 1.0), PMID 10346815', note: 'Domain paired PAX6 manusia dengan DNA target perkembangan mata/lensa (PDB 6PAX, sinar-X 2,5 Å, wwPDB CC0 1.0); bukan 1BNA generik. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: {
      status: 'teruji',
      assets: ['public/scale/crystallin-2wj7.json', 'public/scale/lysozyme-1rex.json'],
      reference: PDB_CC0_REF,
      note: 'AlfaB-kristalin lensa manusia (PDB 2WJ7, 2,63 Å, domain inti saja 85/175 aa) dan lisozim air mata/mukosa (PDB 1REX, 1,50 Å), dibuka dari lensa dan kelenjar lakrimal. Uji browser 06e34740 (1440x900 dan 390x844).',
    },
    molekul: {
      status: 'teruji',
      assets: ['public/molecules/retinal-11-cis.sdf', 'public/molecules/retinal.sdf'],
      reference: PUBCHEM_REF,
      note: '11-cis-Retinal (PubChem CID 5280490, kromofor keadaan gelap, konformer vakum MMFF94 aldehida netral bebas — bukan basa Schiff Lys296 terprotonasi; IUPAC C11=C12 / SDF 16=17 = 0,0°, puntiran 12-s = −40,0°, 6-s = 40,0°) dan all-trans-Retinal (PubChem CID 638015, fotoproduk, C11=C12 / SDF 16=17 = 179,9°, 12-s = −180,0°). Uji browser 08aac735 (1440x900 dan 390x844).',
    },
  },
  'integumentary-surface': {
    'sistem-organ': {
      status: 'teruji',
      assets: ['public/atlas/kulit.glb', 'public/atlas/kulit-hra-vh-female.glb', 'src/domains/body-exposure/engine/integumentarySurfaceRegions.ts'],
      reference: `${BODYPARTS3D_REF} (kulit.glb, 5 mesh bersih) + HuBMAP HRA 3D Reference Organ for Skin, Female v1.5 (VH_F_skin, UBERON:0002097, DOI 10.48539/hbm453.mvpl.398, CC BY 4.0) + klasifier semantik TA2 antropometrik independen (induk UBERON:0002097, tanpa Z-Anatomy)`,
      note: 'Pasangan referensi laki-laki & perempuan berlisensi CC BY 4.0 (CLEAR_NON_Z_ANATOMY): (1) BodyParts3D 4.0 kulit.glb (60.362 segitiga, 5 simpul: Skin, Eyebrow, Hair of head, Lip, Pubic hair — 0 simpul UI Blender, 0 duplikasi garis tengah .l/.r) dipasangkan dengan klasifier proporsional TA2/UBERON 41 zona (integumentarySurfaceRegions.ts, nol koordinat Z-Anatomy disalin; uji browser 54dc8553); (2) HuBMAP HRA VH_F_skin perempuan dewasa v1.5 (22.502 simpul, 45.000 segitiga, 0,961 × 1,658 × 0,327 m, galat rasio aspek <0,07%, 1,08 MB, 1 simpul bersih). Batas fungsional diungkapkan: cangkang tunggal/zona proporsional bukan 256 mesh potongan tangan Z-Anatomy; arsip surface.glb (Z-LICENSE review EXT-D8-E tertunda) dipertahankan terpisah di repo. Uji browser 7a84c1be (1440x900 dan 390x844); .panacea/scientia-terminus-verify/results.json 8/8 PASS.',
      licenseCleared: true,
      d8CounselStatus: 'CLEAR_NON_Z_ANATOMY',
    },
    suborgan: { status: 'teruji', assets: ['public/atlas/kulit.glb'], reference: BODYPARTS3D_REF, note: 'Modul kulit BodyParts3D 4.0 (CC BY 4.0). Uji browser 54dc8553 (1440x900 dan 390x844).' },
    jaringan: { status: 'teruji', assets: ['public/scale/tissue-skin.glb'], reference: 'tikus (jrc_mus-skin-1); umur dan jenis kelamin tidak dinyatakan sumber', note: 'Nukleus jaringan kulit tikus (20 segmen FIB-SEM, 121,8 × 92,6 × 117,6 µm, CC BY 4.0); bukan jaringan manusia. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    sel: {
      status: 'teruji',
      assets: ['public/scale/cell-csc.glb'],
      reference: 'tikus P21 C57BL/6J (jrc_mus-guard-hair-follicle)',
      note: 'Sel Schwann terminal folikel rambut tikus P21 (CSC.2, 57,6 × 54,8 × 19,0 µm, OpenOrganelle CC BY 4.0); sel glial kutaneus, bukan keratinosit dan bukan jaringan manusia. Uji browser fda02695 (1440x900 dan 390x844).',
    },
    organel: {
      status: 'teruji',
      assets: ['public/scale/organelle-skin-nuclei.glb'],
      reference: 'tikus P21 C57BL/6J (jrc_mus-guard-hair-follicle)',
      note: '2 nukleus interior folikel rambut kulit tikus P21 (15,50 × 9,94 × 8,59 µm, s1 192 nm, OpenOrganelle CC BY 4.0); bukan jaringan manusia dan bukan satu sel utuh. Uji browser fda02695 (1440x900 dan 390x844).',
    },
    'dna-rna': { status: 'teruji', assets: ['public/scale/dna-p63-3qyn.json'], reference: 'manusia; wwPDB (CC0 1.0), Chen et al., p63 DNA binding domain response elements (PMID 21464285)', note: 'Domain pengikat DNA p63 manusia dengan elemen respons DNA 22 bp (PDB 3QYN, sinar-X 2,5 Å, wwPDB CC0 1.0); bukan 1BNA generik. Uji browser 1a57b1f3 (1440x900 dan 390x844).' },
    protein: {
      status: 'teruji',
      assets: ['public/struktur/6uui.pdb', 'public/struktur/4zry.pdb'],
      reference: PDB_CC0_REF,
      note: 'Heterodimer fragmen domain 2B keratin-1 WT / keratin-10(C401A) manusia (~107/108 aa, PDB 6UUI, rantai C+X, sinar-X 2,07 Å, UNP P04264/P13645, E. coli BL21(DE3), tag Gly335/Ser336, BOG/GOL, mutasi KRT10 C401A, 27 residu hilang, mean B CA 110,0 Å² / all-atom 124,4 Å², wwPDB CC0 1.0; Lomakin et al., PMID 32226330). Arsip 4ZRY (3,30 Å, CA 253 / all-atom 285 Å²) dipertahankan terpisah. Uji browser 9dce7da7 (1440x900 dan 390x844).',
    },
    molekul: {
      status: 'teruji',
      assets: ['public/molecules/cholecalciferol.sdf'],
      reference: PUBCHEM_REF,
      note: 'Kolekalsiferol / Vitamin D3 (PubChem CID 5280795, fotobiologi kulit). Uji browser 54dc8553 (1440x900 dan 390x844).',
    },
  },
}

function defaultCell(system: (typeof BODY_SYSTEM_SOURCE_WAVE)[number], column: BodyScaleColumn): Override {
  switch (column) {
    case 'sistem-organ': {
      const files = [...new Set(system.targets.map((t) => `public/anatomy/${t.file}`))]
      return files.length > 0
        ? { status: 'teruji', assets: files, reference: ZANATOMY_REF, note: `${system.targets.length} target struktur di atlas. Uji browser 54dc8553 (1440x900 dan 390x844), semua 7 lapisan DepthRail (surface, muscular, cardiovascular, nervous, lymphoid, visceral, skeletal).` }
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

/** Proposed V2 reference microanatomy / HuBMAP HRA 2D FTU files complementing the 80 disk 3D assets (never counted in V1). */
const V2_MICRO_REFS: Readonly<Record<string, { readonly file: string; readonly ftu?: string; readonly kind: 'ftu-2d' | 'ontology-morphometry' }>> = {
  'cardiovascular/sel': { file: 'public/scale/micro-cell-cardiovascular.json', kind: 'ontology-morphometry' },
  'respiratory/sel': { file: 'public/scale/micro-cell-respiratory.json', ftu: 'public/scale/ftu-lung-pulmonary-alveolus.png', kind: 'ftu-2d' },
  'digestive/sel': { file: 'public/scale/micro-cell-digestive.json', ftu: 'public/scale/ftu-liver-lobule.png', kind: 'ftu-2d' },
  'urinary/sel': { file: 'public/scale/micro-cell-urinary.json', ftu: 'public/scale/ftu-kidney-renal-corpuscle.png', kind: 'ftu-2d' },
  'endocrine/sel': { file: 'public/scale/micro-cell-endocrine.json', ftu: 'public/scale/ftu-pancreas-endocrine.png', kind: 'ftu-2d' },
  'reproductive/sel': { file: 'public/scale/micro-cell-reproductive.json', ftu: 'public/scale/ftu-prostate-glandular-acinus.png', kind: 'ftu-2d' },
  'musculoskeletal/jaringan': { file: 'public/scale/micro-tissue-musculoskeletal.json', kind: 'ontology-morphometry' },
  'musculoskeletal/sel': { file: 'public/scale/micro-cell-musculoskeletal.json', kind: 'ontology-morphometry' },
  'musculoskeletal/organel': { file: 'public/scale/micro-organelle-musculoskeletal.json', kind: 'ontology-morphometry' },
  'sensory-ent/organel': { file: 'public/scale/micro-organelle-sensory-ent.json', kind: 'ontology-morphometry' },
}

/**
 * Proposed-V2 multimodal cells verified in real Chrome on both desktop (1440x900) and mobile (390x844)
 * at canonical commit de5f6458e (evidence: .panacea/v2-27-cells-canonical-evidence.json; 0 console/page errors,
 * 0 failed /scale requests, 0 mobile overflow, SI-2019 sliders exercised, classical-vs-quantum disclaimers checked).
 * Strictly tracked separately from V1 (`v1Verified` remains strictly `contractVersion === 'v1-mesh-only'`).
 */
const V2_BROWSER_VERIFIED_DE5F6458: ReadonlySet<string> = new Set([
  'cardiovascular/unsur', 'cardiovascular/kuantum', 'cardiovascular/sel',
  'nervous/unsur', 'nervous/kuantum',
  'respiratory/unsur', 'respiratory/kuantum',
  'digestive/unsur', 'digestive/kuantum',
  'urinary/unsur', 'urinary/kuantum',
  'endocrine/unsur', 'endocrine/kuantum',
  'reproductive/unsur', 'reproductive/kuantum',
  'lymphatic-immune/unsur', 'lymphatic-immune/kuantum',
  'musculoskeletal/unsur', 'musculoskeletal/kuantum',
  'sensory-ent/unsur', 'sensory-ent/kuantum',
  'integumentary-surface/unsur', 'integumentary-surface/kuantum',
])

/**
 * Cells where V1 retains a non-normal hold (e.g. HeLa cervical carcinoma line), while V2 supplies a
 * normal healthy human reference (HuBMAP HRA 2D FTU) verified in real Chrome on both desktop (1440x900)
 * and mobile (390x844) at commit d4ec83d4c (evidence: .panacea/residual-verify-d4ec83d4c/evidence.json).
 * V1 status stays 'belum-teruji' and v1Verified never counts these cells.
 */
const V2_NORMAL_REPLACEMENT_VERIFIED: ReadonlySet<string> = new Set()

function enrichDualis(cell: Omit<CoverageCell, 'modality' | 'evidenceClass' | 'availabilityStatus' | 'verificationStatus' | 'scientificReviewStatus' | 'clinicalValidationStatus' | 'contractVersion'>): CoverageCell {
  const atomic = cell.column === 'unsur' ? SYSTEM_ATOMIC_CONTEXTS.find((a) => a.system === cell.system) : undefined
  const phys = cell.column === 'kuantum' ? SYSTEM_PHYSICAL_MODELS.find((m) => m.system === cell.system) : undefined
  const micro = cell.status === 'belum-ada' ? V2_MICRO_REFS[`${cell.system}/${cell.column}`] : undefined
  const v2Proposed = cell.status === 'belum-ada' && Boolean(atomic || phys || micro)
  const v2NormalRef = cell.status === 'belum-teruji' && Boolean(V2_MICRO_REFS[`${cell.system}/${cell.column}`])
  const modality: RepresentationModality =
    cell.column === 'sistem-organ' || cell.column === 'suborgan' ? 'source-geometry'
      : cell.assets.includes('public/scale/cell-podocyte-hra.glb') ? 'source-geometry'
        : cell.column === 'jaringan' || cell.column === 'sel' || cell.column === 'organel' ? 'microscopy-volume'
          : cell.column === 'dna-rna' || cell.column === 'protein' || cell.column === 'molekul' ? 'molecular-structure'
            : cell.column === 'unsur' ? 'parameterized-atomic'
              : 'biophysical-quantum'
  const evidenceClass: EvidenceClass =
    cell.column === 'sistem-organ' || cell.column === 'suborgan' ? 'source-derived'
      : cell.assets.includes('public/scale/cell-podocyte-hra.glb') ? 'educational-illustration'
        : micro ? (micro.kind === 'ftu-2d' ? 'educational-illustration' : 'source-derived')
          : cell.column === 'jaringan' || cell.column === 'sel' || cell.column === 'organel' ? 'source-derived'
            : cell.column === 'dna-rna' ? 'experimentally-observed'
              : cell.column === 'protein' ? (
                /AlphaFold/i.test(cell.reference)
                  ? (/wwPDB|RCSB PDB/i.test(cell.reference) ? 'mixed-experimental-and-predicted' : 'computationally-predicted')
                  : 'experimentally-observed'
              )
                : cell.column === 'molekul' ? 'computationally-predicted'
                  : cell.column === 'unsur' ? 'source-derived'
                    : 'mathematically-modeled'
  const availabilityStatus: AvailabilityStatus =
    cell.status === 'lisensi-tertahan' ? 'BLOCKED_LICENSING'
      : cell.status === 'teruji' || cell.status === 'belum-teruji' || v2Proposed ? 'AVAILABLE'
        : 'MISSING'
  const licenseCleared = cell.licenseCleared ?? (availabilityStatus === 'AVAILABLE' && cell.status !== 'lisensi-tertahan')
  const hasNcFlagAsset = cell.assets.some((a) => /public\/anatomy\/(visceral|sensory|nervous)\.glb$/.test(a))
  const hasZAnatomyAsset = cell.assets.some((a) => /public\/anatomy\/|public\/atlas\/(paru|telinga|tiroid)\.glb$/.test(a))
  const d8CounselStatus: D8CounselStatus = cell.d8CounselStatus ?? (hasNcFlagAsset
    ? 'PENDING_COUNSEL_Z_LICENSE_NC_SUBMODELS'
    : hasZAnatomyAsset
      ? 'PENDING_COUNSEL_SHAREALIKE'
      : 'CLEAR_NON_Z_ANATOMY')
  const cellKey = `${cell.system}/${cell.column}`
  const v2BrowserVerified = v2Proposed && licenseCleared && V2_BROWSER_VERIFIED_DE5F6458.has(cellKey)
  const v2NormalVerified = v2NormalRef && licenseCleared && V2_NORMAL_REPLACEMENT_VERIFIED.has(cellKey)
  const verificationStatus: VerificationStatus = ((cell.status === 'teruji' && licenseCleared) || v2BrowserVerified || v2NormalVerified) ? 'VERIFIED' : 'NOT_STARTED'
  return {
    ...cell,
    note: v2BrowserVerified
      ? `${cell.note} [V2 proposed dual-viewport Chrome verified de5f6458 (1440x900 dan 390x844); V1 stays belum-ada]`
      : v2NormalVerified
        ? `${cell.note} [V2 normal healthy human HRA 2D FTU ftu-prostate-glandular-acinus.png dual-viewport Chrome verified d4ec83d4 (1440x900 dan 390x844); V1 cell-hela.glb stays belum-teruji carcinoma hold]`
        : cell.note,
    modality,
    evidenceClass,
    availabilityStatus,
    licenseCleared,
    d8CounselStatus,
    verificationStatus,
    scientificReviewStatus: 'NOT_REVIEWED',
    clinicalValidationStatus: 'NOT_VALIDATED',
    contractVersion: v2Proposed ? 'v2-feasibilitas-proposed' : 'v1-mesh-only',
  }
}

export function buildBodyScaleCoverageMatrix(): readonly CoverageCell[] {
  const cells: CoverageCell[] = []
  for (const system of BODY_SYSTEM_SOURCE_WAVE) {
    for (const { id: column } of BODY_SCALE_COLUMNS) {
      const override = CHECKED[system.id]?.[column]
      cells.push(enrichDualis({ system: system.id, column, ...(override ?? defaultCell(system, column)) }))
    }
  }
  return cells
}

export interface DualisCoverageMetrics {
  /** Legacy v1-mesh-only disk-asset availability (strictly backed by shipped files in public/). */
  legacyV1Available: number
  /** Strictly V1 engineering-verified coverage (status === 'teruji' && licenseCleared; never inflated by V2 multimodal cells). */
  v1Verified: number
  /** Proposed v2-feasibilitas multi-modal technical availability (Modalities A-F; requires owner approval for v2 amendment). */
  v2FeasibilitasAvailable: number
  /** Licensing-cleared technical availability (sum of a_i * l_i; excludes surface.glb until D8 legal review clears). */
  v2LicensingCleared: number
  /** Verified engineering coverage across proposed V2 multimodal matrix (v1Verified + dual-viewport browser-verified V2 cells; 0 <= v_i <= a_i * l_i <= a_i <= 1). */
  verified: number
  /** Available under v2 but not yet engineering-verified (U = A - V). */
  availableUnverifiedV2: number
  /** Missing under v2 (M = 110 - A_v2). */
  missingV2: number
  /** Total unverified (T = 110 - V). */
  totalUnverified: number
  /** Verification rate among v2-available cells (never reported as overall coverage). */
  verificationRateAmongAvailableV2Pct: number
  /** Separate non-engineering statuses. */
  scientificReviewPendingOrNotReviewed: number
  clinicalValidationNotValidated: number
}

export interface BodyScaleCoverageSummary {
  systems: number
  columns: number
  denominator: number
  counts: Readonly<Record<CoverageStatus, number>>
  dualis: DualisCoverageMetrics
  /** Varian usia/jenis kelamin: stage /tubuh memakai satu tubuh acuan; varian ada di viewer kanonik terpisah. */
  variants: readonly { variant: string; status: CoverageStatus | 'tidak-di-stage-ini'; note: string }[]
}

export function summarizeBodyScaleCoverage(cells: readonly CoverageCell[] = buildBodyScaleCoverageMatrix()): BodyScaleCoverageSummary {
  const counts: Record<CoverageStatus, number> = { teruji: 0, 'belum-teruji': 0, 'belum-ada': 0, 'lisensi-tertahan': 0, 'belum-diaudit': 0 }
  let v2Available = 0
  let v2LicensingCleared = 0
  let verified = 0
  let sciNotReviewed = 0
  let clinNotValidated = 0
  for (const cell of cells) {
    counts[cell.status] += 1
    if (cell.availabilityStatus === 'AVAILABLE') {
      v2Available += 1
      if (cell.licenseCleared) v2LicensingCleared += 1
    }
    if (cell.verificationStatus === 'VERIFIED') verified += 1
    if (cell.scientificReviewStatus !== 'REVIEWED') sciNotReviewed += 1
    if (cell.clinicalValidationStatus !== 'VALIDATED_FOR_DEFINED_USE') clinNotValidated += 1
  }
  const legacyV1Available = counts.teruji + counts['belum-teruji']
  const v1Verified = cells.filter((c) => c.contractVersion === 'v1-mesh-only' && c.status === 'teruji' && c.licenseCleared).length
  const availableUnverifiedV2 = v2Available - verified
  return {
    systems: BODY_SYSTEM_SOURCE_WAVE.length,
    columns: BODY_SCALE_COLUMNS.length,
    denominator: cells.length,
    counts,
    dualis: {
      legacyV1Available,
      v1Verified,
      v2FeasibilitasAvailable: v2Available,
      v2LicensingCleared,
      verified,
      availableUnverifiedV2,
      missingV2: cells.length - v2Available,
      totalUnverified: cells.length - verified,
      verificationRateAmongAvailableV2Pct: v2Available > 0 ? Number(((verified / v2Available) * 100).toFixed(2)) : 0,
      scientificReviewPendingOrNotReviewed: sciNotReviewed,
      clinicalValidationNotValidated: clinNotValidated,
    },
    variants: [
      { variant: 'Dewasa (Z-Anatomy, stage /tubuh)', status: 'belum-teruji', note: ZANATOMY_REF },
      { variant: 'Perempuan, lansia, remaja, anak, bayi (/body-exposure/canonical)', status: 'tidak-di-stage-ini', note: 'Tidak disubstitusi dengan tubuh dewasa di jalur ini; jalur ginjal belum dibuat untuk varian.' },
      { variant: 'Mesh anak ICRP di public/bodyexposure', status: 'lisensi-tertahan', note: 'Ada di main sejak #3275; perbaikan penahanannya hanya di cabang #3353.' },
    ],
  }
}
