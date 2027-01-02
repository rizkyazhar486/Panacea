// The levels of organisation the Body stage can show, smallest last, and the real specimen behind each one.
// Pure data and pure choice; no rendering. Every specimen names its source, licence and what kind of evidence it is.
//
// Moving down a level is a semantic link, not a continuous spatial zoom: the liver sample is a real piece of mouse
// liver, not a region cut from the reference body above it. Each specimen says so in `relation`.

import { isRenalStructure, renalSpecimenId } from './renalPath.ts'

export type ScaleLevelId = 'body' | 'tissue' | 'cell' | 'organelle' | 'molecule' | 'atom'

export type SpecimenKind = 'mesh' | 'atoms'

export interface ScaleSpecimen {
  id: string
  /** One or two words, for the phone's one-line title and the molecule chips. */
  name: string
  label: string
  kind: SpecimenKind
  /** Served from public/. */
  url: string
  organism: string
  /** How the geometry was obtained, in words a reader can check against the source. */
  evidence: string
  source: string
  licence: string
  /** Physical size of what is on screen. */
  extent: string
  relation: string
  /** The publication that places this molecule in the organ that opens it. */
  reference?: string
  /** Segmentation classes in a mesh specimen, in the order the legend lists them. */
  classes?: readonly string[]
  /** Classes that start switched off because they would hide the rest (the ER wraps the whole cell). */
  startHidden?: readonly string[]
  /** Set when the file is in metres (the glTF convention); the viewer then measures in millimetres. */
  fileUnit?: 'metre'
}

export interface ScaleLevel {
  id: ScaleLevelId
  label: string
  /** Typical size at this level, for the ladder's scale bar. */
  typicalSize: string
}

export const SCALE_LEVELS: readonly ScaleLevel[] = [
  { id: 'body', label: 'Body', typicalSize: '≈1.7 m' },
  { id: 'tissue', label: 'Tissue', typicalSize: '≈100 µm' },
  { id: 'cell', label: 'Cell', typicalSize: '≈20 µm' },
  { id: 'organelle', label: 'Organelle', typicalSize: '≈1 µm' },
  { id: 'molecule', label: 'Molecule', typicalSize: '≈5 nm' },
  { id: 'atom', label: 'Atom', typicalSize: '≈0.1 nm' },
]

const OPEN_ORGANELLE = 'OpenOrganelle, Janelia COSEM (registry.opendata.aws/janelia-cosem)'
// Voxel size differs per dataset, so each entry states its own. Read from the OME-Zarr .zattrs of
// recon-1/em/fibsem-uint8 (s0 scale) in the public janelia-cosem-datasets bucket, 2026-12-23.
const FIB_SEM = (voxel: string) => `FIB-SEM volume electron microscopy at ${voxel} voxels; organelles are machine-learning segmentations`
const NOT_THIS_BODY = 'A real sample shown for its level; it is not taken from the reference body or from you.'
const KIDNEY_CORTEX = 'OpenOrganelle, Janelia COSEM / CellMap, dataset jrc_mus-kidney (renal cortex, EM DOI 10.25378/janelia.16913035)'
const COCHLEANET = 'BioImage Archive S-BIAD4285, CochleaNet, Roos et al. (DOI 10.1101/2025.11.16.688700)'

export const SPECIMENS: Readonly<Record<string, ScaleSpecimen>> = {
  'tissue-liver': {
    id: 'tissue-liver', name: 'Liver tissue', label: 'Liver tissue: nuclei and mitochondria', kind: 'mesh', url: '/scale/tissue-liver.glb',
    organism: 'Mouse', evidence: FIB_SEM('8 nm'), source: `${OPEN_ORGANELLE}, dataset jrc_mus-liver`, licence: 'CC BY 4.0',
    extent: '≈100 × 100 × 70 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg', 'mito_seg'],
  },
  'tissue-heart': {
    id: 'tissue-heart', name: 'Heart tissue', label: 'Heart tissue: segmented nuclei', kind: 'mesh', url: '/scale/tissue-heart.glb',
    organism: 'Mouse (P7 neonatal C57BL/6)', evidence: FIB_SEM('8 nm'), source: `${OPEN_ORGANELLE}, dataset jrc_mus-heart-1`, licence: 'CC BY 4.0',
    extent: '136.5 × 138.0 × 130.2 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'tissue-hippocampus': {
    id: 'tissue-hippocampus', name: 'Hippocampus tissue', label: 'Hippocampus tissue: segmented nuclei', kind: 'mesh', url: '/scale/tissue-hippocampus.glb',
    organism: 'Mouse', evidence: FIB_SEM('8 nm'), source: `${OPEN_ORGANELLE}, dataset jrc_mus-hippocampus-1`, licence: 'CC BY 4.0',
    extent: '132.6 × 122.7 × 146.2 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'tissue-skin': {
    id: 'tissue-skin', name: 'Skin tissue', label: 'Skin tissue: segmented nuclei', kind: 'mesh', url: '/scale/tissue-skin.glb',
    organism: 'Mouse', evidence: FIB_SEM('8 nm'), source: `${OPEN_ORGANELLE}, dataset jrc_mus-skin-1`, licence: 'CC BY 4.0',
    extent: '121.8 × 92.6 × 117.6 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'tissue-epididymis': {
    id: 'tissue-epididymis', name: 'Epididymis tissue', label: 'Epididymis tissue: segmented nuclei (male-only)', kind: 'mesh', url: '/scale/tissue-epididymis.glb',
    organism: 'Mouse (male)', evidence: `${FIB_SEM('4 nm')}; coarse decimation (12–28 verts/nucleus)`, source: `${OPEN_ORGANELLE}, dataset jrc_mus-epididymis-1`, licence: 'CC BY 4.0',
    extent: '7.0 × 20.1 × 20.0 µm', relation: 'A real male mouse epididymis tissue slab (not female reproductive anatomy, not human, and not taken from the reference body or from you).', classes: ['nucleus_seg'],
  },
  'tissue-thymus': {
    id: 'tissue-thymus', name: 'Thymus tissue', label: 'Thymus tissue: segmented nuclei', kind: 'mesh', url: '/scale/tissue-thymus.glb',
    organism: 'Mouse', evidence: FIB_SEM('8 nm'), source: `${OPEN_ORGANELLE}, dataset jrc_mus-thymus-1`, licence: 'CC BY 4.0',
    extent: '113.6 × 106.6 × 111.0 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'cell-ctl-mouse': {
    id: 'cell-ctl-mouse', name: 'CD8+ CTL (mouse)', label: 'Primary WT OT-I mouse CD8+ cytotoxic T lymphocyte: membrane, nuclear envelope, mitochondria, Golgi, lytic granules (FIB-SEM)', kind: 'mesh', url: '/scale/cell-ctl-mouse.glb',
    organism: 'Mouse (Mus musculus, primary wild-type OT-I TCR transgenic CD8+ cytotoxic T lymphocyte, jrc_ctl-id8-2)',
    evidence: `FIB-SEM 8 nm isotropic Ariadne segmentations (cell_seg #2; ID8 ovarian cancer target cell #1 strictly excluded, 0 target voxels); pm_seg s4 2x (593.11 vs 601.96 µm³, −1.5%), nucleus_seg s3 2x nuclear envelope sheet unfilled (14.34 vs 12.70 µm³, +12.9%), mito_seg s4 (12.87 vs 13.50 µm³, −4.6%), golgi_seg s3 2x (1.17 vs 1.54 µm³, −23.7%), lyso_seg s4 (26.64 vs 26.66 µm³, −0.1%); 106,676 tris, nm=0`,
    source: `${OPEN_ORGANELLE}, dataset jrc_ctl-id8-2 (cell_seg #2; ID8 target cell #1 excluded)`, licence: 'CC BY 4.0',
    extent: '13.87 × 7.49 × 18.59 µm (complete unclipped cell)',
    relation: 'A real primary wild-type OT-I mouse CD8+ cytotoxic T lymphocyte in effector state (not human tissue, not THP-1 leukemia, target cancer cell #1 excluded, and not taken from the reference body or from you). THP-1 cell-macrophage.glb remains archived separately.',
    reference: 'Ritter AT et al., Science 2022 (PMID 35446649)',
    classes: ['pm_seg', 'nucleus_seg', 'mito_seg', 'golgi_seg', 'lyso_seg'],
  },
  'cell-macrophage': {
    id: 'cell-macrophage', name: 'THP-1 macrophage', label: 'THP-1 macrophage-like leukemia cell: membrane, nucleus, mitochondria, ER, Golgi', kind: 'mesh', url: '/scale/cell-macrophage.glb',
    organism: 'Human (THP-1 acute monocytic leukemia cell line)', evidence: `${FIB_SEM('3.36 × 4 × 4 nm (X×Y×Z)')}; immortalized THP-1 cancer line (not primary normal macrophage)`,
    source: `${OPEN_ORGANELLE}, dataset jrc_macrophage-2`, licence: 'CC BY 4.0',
    extent: '25.9 × 7.0 × 26.0 µm (window around the nucleus)', relation: 'A cultured human THP-1 acute monocytic leukemia cell line (pathology hold — not normal primary tissue and not taken from the reference body or from you).',
    classes: ['pm_seg', 'nucleus_seg', 'mito_seg', 'er_seg', 'golgi_seg'], startHidden: ['er_seg'],
  },
  'cell-hepatocyte-lean-6461': {
    id: 'cell-hepatocyte-lean-6461', name: 'Hepatocyte (lean WT)', label: 'Healthy lean fed mouse hepatocyte #66 (EMPIAR-10791): plasma membrane', kind: 'mesh', url: '/scale/cell-hepatocyte-lean-6461.glb',
    organism: 'Mouse (wild-type lean fed C57BL/6, Mus musculus, 6461 Lean Liver)', evidence: 'FIB-SEM volume electron microscopy at 8 nm isotropic voxels; deep-learning plasma membrane segmentation (label #66, 128 nm crop -> 256 nm block avg, Gaussian sigma 0.7, Lewiner 0.5; 47,232 tris, closed 2-manifold, 0 boundary clipping on all 6 faces, mesh 1.1989 pL vs source 1.2128 pL, −1.15%)',
    source: 'Parlakgül G et al., EBI EMPIAR-10791 (6461 Lean Plasma Membrane.zip #66)', licence: 'CC0 1.0',
    extent: '26.10 × 26.16 × 16.47 µm', relation: 'A real healthy lean fed wild-type mouse hepatocyte (not human tissue, not ob/ob steatotic model, and not taken from the reference body or from you).',
    reference: 'Parlakgül G et al., Nature 2022 (PMID 35264794)', classes: ['pm_seg'],
  },
  'organelle-macrophage-human': {
    id: 'organelle-macrophage-human', name: 'Macrophage organelles', label: 'Primary human macrophage (control): nucleus, Golgi, mitochondria, lipid droplets', kind: 'mesh', url: '/scale/organelle-macrophage-human.glb',
    organism: 'Human (primary monocyte-derived macrophage, control differentiation medium)', evidence: 'FIB-SEM volume electron microscopy at 6 × 6 × 12 nm voxels (EMPIAR-13420, 240801_HumanMP_Control; block-avg 144 nm iso, 134,126 tris, nm=0 across all 4 classes; class 6 ER2 of other cells excluded; class 3 ER omitted for compact rendering; small-fragment filter reduces mito/LD volume ~32%)',
    source: 'Szkalisity Á et al., EBI EMPIAR-13420 (Labels_240801_HumanMP_Control_combined.model)', licence: 'CC0 1.0',
    extent: '17.28 × 6.19 × 19.30 µm (perinuclear ROI)', relation: 'Real organelles from a primary human macrophage grown in control medium (not THP-1 leukemia, no plasma membrane whole-cell mask, and not taken from the reference body or from you).',
    reference: 'Szkalisity Á et al., EMBO J 2025 (PMID 40195500)', classes: ['nucleus_seg', 'golgi_seg', 'mito_seg', 'ld_seg'],
  },
  mitochondrion: {
    id: 'mitochondrion', name: 'Mitochondrion', label: 'Mitochondrial network (THP-1 leukemia cell)', kind: 'mesh', url: '/scale/mitochondrion.glb',
    organism: 'Human (THP-1 acute monocytic leukemia cell line)', evidence: `${FIB_SEM('3.36 × 4 × 4 nm (X×Y×Z)')}; immortalized THP-1 cancer line`,
    source: `${OPEN_ORGANELLE}, dataset jrc_macrophage-2, mito_seg 380`, licence: 'CC BY 4.0',
    extent: '≈4 × 1 × 4 µm', relation: 'A mitochondrial network from a cultured human THP-1 acute monocytic leukemia cell line (not normal primary tissue and not taken from the reference body or from you).', classes: ['mito_seg'],
  },
  hemoglobin: {
    id: 'hemoglobin', name: 'Haemoglobin', label: 'Haemoglobin (deoxy), 4 chains + 4 haem', kind: 'atoms', url: '/scale/hemoglobin-4hhb.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.74 Å (PDB 4HHB)', source: 'RCSB Protein Data Bank 4HHB', licence: 'CC0 1.0',
    extent: '≈6.5 nm', relation: 'The protein that carries oxygen in every red blood cell.',
  },
  'cell-ventricular-315': {
    id: 'cell-ventricular-315', name: 'Cardiomyocyte 315', label: 'Human ventricular cardiomyocyte 315 (segmented reference)', kind: 'mesh', url: '/scale/ventricular-315.glb',
    organism: 'Human ventricular myocardium, healthy human dataset',
    evidence: 'Confocal segmentation, human/test/labels/160129_2.nrrd label 315 (200 nm isotropic voxel spacing per publication). Block average 4×, Gaussian smoothing, Lewiner surface reconstruction (47,776 tris; watertight 2-manifold; mesh 35.648 pL vs source 35.898 pL, −0.70%).',
    source: 'Greiner J et al. (PMID 41031902), Zenodo 10.5281/zenodo.16362349 v3 — adapted under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)',
    licence: 'CC BY-SA 4.0',
    extent: '47.04 × 100.07 × 36.48 µm (reconstructed, 200 nm source spacing per publication)',
    relation: 'Research preview (ShareAlike adaptation under CC BY-SA 4.0). Healthy human ventricular cardiomyocyte reference only; side and donor identity are not stated, and it is not taken from the reference body or from you.',
    reference: 'Greiner et al., J Physiol 2026 (PMID 41031902)',
    classes: ['pm_seg'],
  },
  actin: {
    id: 'actin', name: 'Actin', label: 'Actin bound to bovine DNase I', kind: 'atoms', url: '/scale/actin-1atn.json',
    organism: 'Rabbit actin + bovine DNase I (40.6% Bos taurus atoms)', evidence: 'X-ray crystal structure, 2.8 Å (PDB 1ATN); heterodimer complex', source: 'RCSB Protein Data Bank 1ATN', licence: 'CC0 1.0',
    extent: '8.2 × 7.9 × 7.6 nm', relation: 'Actin is the thin filament of every muscle sarcomere (complexed here with bovine pancreatic DNase I; see PDB 9DUU for WT human ACTA1 F-actin).',
  },
  insulin: {
    id: 'insulin', name: 'Insulin', label: 'Insulin (monomer, B30=Ala variant)', kind: 'atoms', url: '/scale/insulin-3i40.json',
    organism: 'Human (B30=Ala vs canonical Thr-B30 in P01308)', evidence: 'X-ray crystal structure, 1.85 Å (PDB 3I40); monomer only (403 atoms)', source: 'RCSB Protein Data Bank 3I40', licence: 'CC0 1.0',
    extent: '≈3 nm', relation: 'The hormone made by pancreatic beta cells (shipped file is a single monomer with B30=Ala).',
  },
  dna: {
    id: 'dna', name: 'DNA', label: 'B-DNA, 12 base pairs', kind: 'atoms', url: '/scale/dna-1bna.json',
    organism: 'Synthetic dodecamer', evidence: 'X-ray crystal structure, 1.9 Å (PDB 1BNA)', source: 'RCSB Protein Data Bank 1BNA', licence: 'CC0 1.0',
    extent: '2.2 × 2.6 × 4.2 nm', relation: 'The double helix that stores every gene in the nucleus.',
  },
  // Protein manusia yang khas untuk satu organ. Tiap entri dibuka oleh struktur di PROTEINS_BY_STRUCTURE dan
  // `reference` adalah rujukan bahwa protein itu memang ada di organ tersebut.
  renin: {
    id: 'renin', name: 'Renin', label: 'Human WT renin bound to inhibitor BFX (1.5 Å)', kind: 'atoms', url: '/scale/renin-3k1w.json',
    organism: 'Human (Homo sapiens cell expression; 0 mutations)', evidence: 'X-ray crystal structure, 1.5 Å (PDB 3K1W, chain B, 2,655 heavy atoms, 4 missing loop residues GLU167–GLN170, HIS B 341 tag, CA mean B 25.55 Å², BFX/CL/FMT/HSQ ligands; archived 2.2 Å CHO 2V0Z retained)', source: 'RCSB Protein Data Bank 3K1W', licence: 'CC0 1.0',
    extent: '6.4 × 4.3 × 5.5 nm', relation: 'The enzyme the kidney releases into the blood when its blood flow falls; it starts the chain that raises blood pressure.',
    reference: 'Remen et al., Bioorg Med Chem Lett 2009 (PMID 19853442); Kaur and Rout, StatPearls: Renin Angiotensin System (PMID 29261862)',
  },
  ace2: {
    id: 'ace2', name: 'ACE2', label: 'ACE2, the part outside the cell', kind: 'atoms', url: '/scale/ace2-1r42.json',
    organism: 'Human (Sf9 insect-cell expression)', evidence: 'X-ray crystal structure, 2.2 Å (PDB 1R42); contains 58 UNK residues', source: 'RCSB Protein Data Bank 1R42', licence: 'CC0 1.0',
    extent: '7.7 × 7.7 × 6.6 nm', relation: 'An enzyme on the surface of the cells that line the air sacs of the lung and the small intestine.',
    reference: 'Hamming et al., J Pathol 2004 (PMID 15141377)',
  },
  amylase: {
    id: 'amylase', name: 'Amylase', label: 'Pancreatic alpha-amylase', kind: 'atoms', url: '/scale/amylase-1hny.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.8 Å (PDB 1HNY)', source: 'RCSB Protein Data Bank 1HNY', licence: 'CC0 1.0',
    extent: '5.4 × 7.3 × 5.4 nm', relation: 'The enzyme the pancreas sends into the gut to break down starch.',
    reference: 'Brayer et al., Protein Sci 1995 (PMID 8528071)',
  },
  myoglobin: {
    id: 'myoglobin', name: 'Myoglobin', label: 'Aquometmyoglobin (Fe³⁺) with haem', kind: 'atoms', url: '/scale/myoglobin-3rgk.json',
    organism: 'Human, double mutant K45R/C110A (1–149)', evidence: 'X-ray crystal structure, 1.65 Å (PDB 3RGK); K45R + C110A (differs from the natural protein; truncated 1–149 of 153 aa; oxidized Fe³⁺ aquomet, 0 CYS)', source: 'RCSB Protein Data Bank 3RGK', licence: 'CC0 1.0',
    extent: '4.2 × 3.6 × 4.3 nm', relation: 'The oxygen-binding protein inside heart muscle cells and oxidative skeletal muscle fibres (Fe²⁺ in vivo; 3RGK crystal is oxidized Fe³⁺ aquomet).',
    reference: 'Garry et al., Cell Mol Life Sci 2000 (PMID 10950305)',
  },
  crystallin: {
    id: 'crystallin', name: 'Crystallin', label: 'AlphaB-crystallin, core domain (85/175 aa)', kind: 'atoms', url: '/scale/crystallin-2wj7.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 2.63 Å (PDB 2WJ7); one of five copies, α-crystallin core domain only (85/175 aa)', source: 'RCSB Protein Data Bank 2WJ7', licence: 'CC0 1.0',
    extent: '4.5 × 4.1 × 2.2 nm', relation: 'A protein that keeps the other proteins of the eye lens from clumping, which would cloud it.',
    reference: 'Sprague-Piercy et al., Annu Rev Phys Chem 2021 (PMID 33321054)',
  },
  lysozyme: {
    id: 'lysozyme', name: 'Lysozyme', label: 'Lysozyme', kind: 'atoms', url: '/scale/lysozyme-1rex.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.5 Å (PDB 1REX)', source: 'RCSB Protein Data Bank 1REX', licence: 'CC0 1.0',
    extent: '3.4 × 4.1 × 3.5 nm', relation: 'An antibacterial enzyme in tears and saliva.',
    reference: 'Tenovuo et al., Proc Finn Dent Soc 1991 (PMID 1896432)',
  },
  // Protein manusia yang khas untuk satu organ. Tiap entri dibuka oleh struktur di PROTEINS_BY_STRUCTURE dan
  // `reference` adalah rujukan bahwa protein itu memang ada di organ tersebut.
  // Jalur ginjal: spesimen nyata dari korteks ginjal, atau molekul yang dibuat organel itu. Lihat renalPath.ts.
  'organelle-kidney-cortex': {
    id: 'organelle-kidney-cortex', name: 'Kidney organelles', label: 'Kidney cortex cell: mitochondria, lysosomes, peroxisomes, endosomes, nucleus, basement membrane', kind: 'mesh', url: '/scale/organelle-kidney-cortex.glb',
    organism: 'Mouse (wild-type C57BL/6, 8 weeks)', evidence: 'FIB-SEM volume electron microscopy at 8 nm voxels; organelles traced by hand (ground-truth annotation crop156)',
    source: KIDNEY_CORTEX, licence: 'CC BY 4.0',
    extent: '≈2.4 µm: part of one cell, not a whole cell', relation: 'A real piece of kidney cortex, not taken from the reference body or from you. The source does not say which kidney cell type this piece sits in.',
    classes: ['mito_seg', 'nucleus_seg', 'lyso_seg', 'perox_seg', 'endo_seg', 'bm_seg'],
  },
  'cell-podocyte-hra': {
    id: 'cell-podocyte-hra', name: 'Podocyte', label: 'Glomerular podocyte (CL:0000653): cell body and interdigitating foot processes', kind: 'mesh', url: '/scale/cell-podocyte-hra.glb',
    organism: 'Human (HuBMAP HRA 3D Glomerulus FTU v1.0, reviewed by S. Jain)',
    evidence: 'Reference model from HuBMAP HRA 3D Glomerulus FTU v1.0 (DOI 10.48539/HBM926.ZRGW.252, NIH 3D 3DPX-023604, podocyte_12); not a FIB-SEM scan or patient biopsy',
    source: 'HuBMAP Consortium, Human Reference Atlas 3D Glomerulus FTU v1.0 (DOI 10.48539/HBM926.ZRGW.252)', licence: 'CC BY 4.0',
    extent: 'Reference 3D model (typical human podocyte ≈30–50 µm across; uncalibrated HRA reference units)',
    relation: 'A modelled human glomerular podocyte, not taken from the reference body or from you and not a FIB-SEM microscopy scan.',
    classes: ['podocyte_hra'],
  },
  atp: {
    id: 'atp', name: 'ATP', label: 'ATP, adenosine triphosphate', kind: 'atoms', url: '/scale/atp-5957.json',
    organism: 'Not applicable (small molecule)', evidence: 'Computed 3D conformer (PubChem CID 5957), not an experimental structure', source: 'NCBI PubChem CID 5957', licence: 'Public domain (US Government work)',
    extent: '≈1.5 nm', relation: 'Made by mitochondria; kidney cells spend it on the transport work of filtering and reabsorbing.',
  },
  'tissue-pancreas': {
    id: 'tissue-pancreas', name: 'Pancreas tissue', label: 'Pancreas tissue: nuclei (mouse FIB-SEM)', kind: 'mesh', url: '/scale/tissue-pancreas.glb',
    organism: 'Mouse', evidence: 'FIB-SEM volume electron microscopy; machine-learning nucleus_seg (age/sex not stated)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-pancreas-4`, licence: 'CC BY 4.0',
    extent: '129.9 × 55.2 × 102.0 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'tissue-kidney': {
    id: 'tissue-kidney', name: 'Kidney tissue', label: 'Kidney tissue: nuclei (mouse FIB-SEM)', kind: 'mesh', url: '/scale/tissue-kidney.glb',
    organism: 'Mouse', evidence: 'FIB-SEM volume electron microscopy; machine-learning nucleus_seg (age/sex not stated)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-kidney-3`, licence: 'CC BY 4.0',
    extent: '130.9 × 100.6 × 143.0 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'tissue-meissner': {
    id: 'tissue-meissner', name: 'Meissner axons', label: 'Meissner corpuscle: unmyelinated axons (mouse FIB-SEM)', kind: 'mesh', url: '/scale/tissue-meissner.glb',
    organism: 'Mouse', evidence: 'FIB-SEM volume electron microscopy; segmented unmyelinated sensory axons (age/sex not stated)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-meissner-corpuscle-2`, licence: 'CC BY 4.0',
    extent: '12.8 × 42.6 × 42.4 µm', relation: NOT_THIS_BODY, classes: ['Unmyelinated'],
  },
  'organelle-liver-crop267': {
    id: 'organelle-liver-crop267', name: 'Liver organelles', label: 'Liver hepatocyte crop (Zone 1 periportal): mitochondria, lysosomes, peroxisomes (mouse FIB-SEM)', kind: 'mesh', url: '/scale/organelle-liver-crop267.glb',
    organism: 'Mouse (Zone 1 periportal)', evidence: 'FIB-SEM volume electron microscopy; manual ground-truth annotation crop267 (age/sex not stated)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-liver-zon-1 (crop267)`, licence: 'CC BY 4.0',
    extent: '1.6 × 1.6 × 1.6 µm', relation: NOT_THIS_BODY, classes: ['mito_seg', 'lyso_seg', 'perox_seg'],
  },
  'organelle-heart-crop423': {
    id: 'organelle-heart-crop423', name: 'Heart nuclei', label: 'Heart tissue crop: nuclei (P7 neonatal mouse FIB-SEM)', kind: 'mesh', url: '/scale/organelle-heart-crop423.glb',
    organism: 'Mouse (P7 neonatal C57BL/6)', evidence: 'FIB-SEM volume electron microscopy; manual ground-truth annotation crop423',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-heart-1 (crop423)`, licence: 'CC BY 4.0',
    extent: '11.3 × 12.8 × 10.0 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg'],
  },
  'organelle-human-pyramidal-mito': {
    id: 'organelle-human-pyramidal-mito', name: 'Human pyramidal mitochondria', label: 'Adult human cerebral pyramidal neuron: 16 unclipped mitochondria (ssSEM, MitoEM 2.0)', kind: 'mesh', url: '/scale/organelle-human-pyramidal-mito.glb',
    organism: 'Human (Homo sapiens, adult cerebrum, native non-diseased tissue; donor age/sex unstated)',
    evidence: 'Serial-section SEM (8 × 8 × 30 nm; NIfTI header xyzt_units=\'mm\' quirk noted, physical nm verified via file_list_images6.tsv & dataset.json); confidence-5 expert-proofread instance masks (16 largest unclipped interior single-component mitochondria, 121,154 tris, closed 2-manifold nm=0 bnd=0, 0 clipped faces, 2.7918 vs 2.7944 µm³, −0.09%)',
    source: 'BioImage Archive S-BIAD2808 (DOI: 10.6019/S-BIAD2808), MitoEM 2.0 Dataset006_ME2-Pyra (Liu P et al., DOI: 10.1101/2025.11.12.687478)',
    licence: 'CC0 1.0',
    extent: '4.04 × 3.81 × 11.46 µm (16 unclipped mitochondria; sub-cellular region)',
    relation: 'Real adult human cerebral pyramidal neuron mitochondria (upgrades over archived mouse organelle-cortex-mito.glb; sub-cellular organelles only, not a whole neuron, and not taken from the reference body or from you).',
    classes: ['mito_seg'],
  },
  'organelle-cortex-mito': {
    id: 'organelle-cortex-mito', name: 'Cortical mitochondria', label: 'Cerebral cortex mitochondria (12 segments, ground-truth EM)', kind: 'mesh', url: '/scale/organelle-cortex-mito.glb',
    organism: 'Mouse (Mus musculus, jrc_mus-cortex-2)', evidence: 'FIB-SEM volume electron microscopy; mitochondria traced by hand (ground-truth annotation crop1117/mito, 35 nm clustering)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-cortex-2`, licence: 'CC BY 4.0',
    extent: '≈3.1 × 3.1 × 3.1 µm: sub-cellular region, not a whole neuron',
    relation: NOT_THIS_BODY,
    classes: ['mito_seg'],
  },
  'cell-pyramidal-neuron-human': {
    id: 'cell-pyramidal-neuron-human',
    name: 'Human cortical pyramidal neuron',
    label: 'Adult human layer 2/3 neocortical pyramidal neuron: soma, apical/basal dendrites & axon (calibrated µm SWC reconstruction)',
    kind: 'mesh',
    url: '/scale/cell-pyramidal-neuron-human.glb',
    organism: 'Human (Homo sapiens, adult female, 40–66 yr cohort, control neocortex layer 2/3)',
    evidence: 'Biocytin-filled whole-cell patch clamp in acute surgical-access slice (frontal/temporal/parietal cortex removed for deep-brain tumor access, University of Szeged Ethical Committee); 100× oil Neurolucida 3D SWC reconstruction (22,889 raw / 13,644 simplified edges, 157,924 tris; Dendrites & Axon Complete)',
    source: 'NeuroMorpho.Org NMO_107146 (RRID:SCR_002145; Fig1b_140312-1rm6_pyr; Tecuatl et al., FASEB Bioadv. 2024, doi:10.1096/fba.2024-00048) & Molnár et al., eLife 2016 (DOI 10.7554/eLife.18167, PMID 27536876)',
    licence: 'CC BY 4.0',
    extent: '1,285.6 × 1,237.9 × 276.2 µm (soma r = 9.342 µm; total arbor length 40,154 µm)',
    relation: 'A real adult human layer 2/3 neocortical pyramidal neuron reconstructed as a calibrated micrometre tubular mesh from Neurolucida SWC data — used as a cross-regional cortical neuron proxy for hippocampal/cerebellar queries; thin neurites floored for display legibility (axon ≥0.85 µm, dendrites ≥1.2 µm; true medians 0.145/0.29 µm, soma 9.342 µm); not an EM plasma-membrane surface, shrinkage not reported/corrected (NeuroMorpho lists 70 µm vs eLife Methods 60 µm sections), and not taken from the reference body or from you. cell-choroid-plexus.glb remains archived strictly for choroid plexus.',
    reference: 'Molnár et al., eLife 2016 (PMID 27536876); NeuroMorpho.Org NMO_107146',
    classes: ['soma', 'apical_dendrite', 'basal_dendrites', 'axon'],
  },
  'cell-neuron-h01-human': {
    id: 'cell-neuron-h01-human',
    name: 'Temporal cortex L2 neuron (H01 EM)',
    label: 'Proofread adult human temporal cortex L2 pyramidal neuron plasma-membrane mesh (H01 FIB/serial-EM, segment 955432427)',
    kind: 'mesh',
    url: '/scale/cell-neuron-h01-human.glb',
    organism: 'Human (Homo sapiens, adult temporal cortex, Harvard/Google H01 1 mm³ release)',
    evidence: 'Automated serial-section EM reconstruction + human proofreading (proofread_104/mesh/00b.shard, LOD 2, [16,16,33] nm → µm; 49,802 verts, 94,168 tris). Open multi-component LOD2 mesh (3,340 boundary edges, 1,009 components): no enclosed mesh volume is reported; published H01 voxel volume is 2,042.51 µm³ (NVx 967,096,507). Published table: 422 incoming / 47 outgoing synapses, 428 dendritic spine nodes.',
    source: 'Shapson-Coe A et al. — H01 Release (gs://h01-release/data/20210601/proofread_104/mesh/00b.shard)',
    licence: 'CC BY 4.0',
    extent: '186.50 × 276.90 × 60.09 µm (distal processes reach EM ROI boundary)',
    relation: 'A real proofread adult human temporal cortex Layer 2 pyramidal neuron plasma-membrane mesh (companion to complete-arbor SWC neuron cell-pyramidal-neuron-human.glb); open LOD2 surface (enclosed volume not reported), distal processes clipped by ROI boundary, and not taken from the reference body or from you.',
    reference: 'Shapson-Coe A et al., Science 2024 (DOI 10.1126/science.adk4858, PMID 38723085)',
    classes: ['H01_L2_Pyramidal_Neuron_955432427'],
  },
  'cell-chondrocyte-sibole': {
    id: 'cell-chondrocyte-sibole',
    name: 'Articular chondrocyte',
    label: 'Live articular cartilage chondrocyte with enveloping pericellular matrix halo (two-photon 3D microscopy)',
    kind: 'mesh',
    url: '/scale/cell-chondrocyte-sibole.glb',
    organism: 'Articular cartilage chondrocyte (species/sex/joint not stated in Zenodo metadata or PubMed abstract; PMID 34993700)',
    evidence: 'Two-photon laser scanning microscopy (0.159 × 0.159 × 1.000 µm/voxel, 44×800×800, region_1); C001 Calcein red-orange intracellular cytoplasm (Otsu nz=1275, 19,220 tris, closed 2-manifold nm=0, bnd=0, 0 clipping on all 6 faces, 599.50 vs 602.85 µm³, −0.56%) + C002 DTAF pericellular matrix halo (1.87× outer-ring enrichment, 75,716 tris, nm=0, bnd=0)',
    source: 'Sibole SC, Moo EK, Federico S, Herzog W — Zenodo 10.5281/zenodo.5874143 (dat/2018-06-13/region_1)',
    licence: 'CC BY 4.0',
    extent: '8.19 × 13.72 × 13.00 µm (cell body, unclipped)',
    relation: 'A real live articular cartilage chondrocyte with its enveloping pericellular matrix (not an osteocyte, skeletal myofiber, or elastic cartilage cell; species unverified in open abstract, and not taken from the reference body or from you).',
    reference: 'Sibole SC et al., Ann Biomed Eng 2022 (PMID 34993700)',
    classes: ['Chondrocyte_Calcein_C001', 'PericellularMatrix_DTAF_C002'],
  },
  'cell-choroid-plexus': {
    id: 'cell-choroid-plexus', name: 'Choroid plexus cell', label: 'Choroid plexus epithelial cell: membrane, nucleus, mitochondria, endosome', kind: 'mesh', url: '/scale/cell-choroid-plexus.glb',
    organism: 'Mouse (embryonic Mus musculus, Chmp1a/Shh study)', evidence: `${FIB_SEM('8 nm')}; clipped slab (endo_seg.1 = 2 triangles)`,
    source: `${OPEN_ORGANELLE}, dataset jrc_choroid-plexus-2 (DOI 10.25378/janelia.13123427)`, licence: 'CC BY 4.0',
    extent: '7.4 × 7.4 × 3.5 µm (clipped around nucleus)',
    relation: 'A real embryonic mouse choroid plexus epithelial cell (CNS CSF barrier; Coulter et al., Cell Rep 2018), not an adult human neuron and not taken from the reference body or from you.',
    classes: ['pm_seg', 'nucleus_seg', 'mito_seg', 'endo_seg'],
  },
  'cell-hela': {
    id: 'cell-hela', name: 'HeLa cell', label: 'HeLa cervical carcinoma cell: membrane, nucleus, Golgi, mitochondria', kind: 'mesh', url: '/scale/cell-hela.glb',
    organism: 'Human (cultured HeLa cervical carcinoma cell line)', evidence: 'FIB-SEM volume electron microscopy; machine-learning segmentation (Xu et al., Nature 2021)',
    source: `${OPEN_ORGANELLE}, dataset jrc_hela-2`, licence: 'CC BY 4.0',
    extent: '20.0 × 6.1 × 19.9 µm',
    relation: 'A real cultured human HeLa cervical carcinoma cell line — not normal uterine or ovarian tissue, and not taken from the reference body or from you.',
    classes: ['pm_seg', 'nucleus_seg', 'golgi_seg', 'mito_seg'],
  },
  'cell-cytotrophoblast-human': {
    id: 'cell-cytotrophoblast-human', name: 'Cytotrophoblast', label: 'Human placental cytotrophoblast cell: plasma membrane, nucleus, mitochondria (array tomography SEM)', kind: 'mesh', url: '/scale/cell-cytotrophoblast-human.glb',
    organism: 'Human (Homo sapiens, fetal-genotype healthy full-term placental villous tissue)',
    evidence: 'Array tomography SEM at 24 × 24 × 80 nm voxels (Placenta2 MRC header calibration); manual IMOD V1.2 surface reconstruction (all 3 layers Z-truncated at maxZ=+3.28 µm, z=187.5/189)',
    source: 'EBI BioImage Archive S-BIAD3408 (Acharya et al., Nat Commun 2026, DOI 10.1038/s41467-026-75408-8)', licence: 'CC BY 4.0',
    extent: '12.44 × 12.52 × 6.56 µm',
    relation: 'A real fetal-genotype healthy full-term human placental cytotrophoblast cell (NOT non-pregnant uterus/ovary and NOT male reproductive anatomy) — not taken from the reference body or from you. cell-hela.glb remains archived separately as a cervical carcinoma research reference.',
    reference: 'Acharya et al., Nat Commun 2026 (PMID 42420306)',
    classes: ['pm_seg', 'nucleus_seg', 'mito_seg'],
  },
  'organelle-hela': {
    id: 'organelle-hela', name: 'HeLa Golgi & mito', label: 'HeLa cell organelle cluster: Golgi apparatus and mitochondrion', kind: 'mesh', url: '/scale/organelle-hela.glb',
    organism: 'Human (cultured HeLa cervical carcinoma cell line)', evidence: 'FIB-SEM volume electron microscopy; machine-learning segmentation (Xu et al., Nature 2021)',
    source: `${OPEN_ORGANELLE}, dataset jrc_hela-2`, licence: 'CC BY 4.0',
    extent: '7.9 × 1.5 × 7.9 µm (around Golgi)',
    relation: 'Golgi apparatus and mitochondrion from a cultured human HeLa cervical carcinoma cell line — not normal reproductive tissue and not taken from the reference body or from you.',
    classes: ['golgi_seg', 'mito_seg'],
  },
  'organelle-beta-granules': {
    id: 'organelle-beta-granules', name: 'Insulin granules', label: 'Pancreatic beta cell: 18 insulin secretory granules (mouse FIB-SEM)', kind: 'mesh', url: '/scale/organelle-beta-granules.glb',
    organism: 'Mouse (primary pancreatic beta cell, high_c1)', evidence: 'FIB-SEM volume electron microscopy at 16 nm isotropic voxels; human-corrected instance segmentation',
    source: 'Zenodo 10.5281/zenodo.8114392 (Müller et al., Nat Protoc 2024, PMID 38424188; J Cell Biol 2021, PMID 33326005)', licence: 'CC BY 4.0',
    extent: '2.52 × 2.26 × 2.66 µm (crop of 18 interior granules, not a whole cell)',
    relation: 'Real primary mouse pancreatic beta-cell insulin secretory granules — not human tissue and not taken from the reference body or from you.',
    reference: 'Müller et al., J Cell Biol 2021 (PMID 33326005); Nat Protoc 2024 (PMID 38424188)',
    classes: ['granule_seg'],
  },
  'cell-beta-pancreas': {
    id: 'cell-beta-pancreas', name: 'Pancreatic beta cell', label: 'Primary pancreatic beta cell: membrane, nucleus, Golgi, mitochondria, insulin granules (mouse FIB-SEM)', kind: 'mesh', url: '/scale/cell-beta-pancreas.glb',
    organism: 'Mouse (primary pancreatic beta cell, high_c1)', evidence: 'FIB-SEM volume electron microscopy at 16 nm isotropic voxels; human-corrected segmentation masks (pm, nucleus, Golgi, mitochondria, insulin granules)',
    source: 'Zenodo 10.5281/zenodo.8114392 (Müller et al., Nat Protoc 2024, PMID 38424188; J Cell Biol 2021, PMID 33326005)', licence: 'CC BY 4.0',
    extent: '11.78 × 11.04 × 17.14 µm (whole cell; 20 largest interior insulin granules)',
    relation: 'A real primary mouse pancreatic beta cell (high_c1, high-glucose stimulated) — not human tissue and not taken from the reference body or from you.',
    reference: 'Müller et al., J Cell Biol 2021 (PMID 33326005); Nat Protoc 2024 (PMID 38424188)',
    classes: ['pm_seg', 'nucleus_seg', 'golgi_seg', 'mito_seg', 'granule_seg'],
  },
  'cell-hepatocyte': {
    id: 'cell-hepatocyte', name: 'Hepatocyte (ob/ob)', label: 'Steatotic liver hepatocyte (ob/ob mouse): plasma membrane, nucleus, mitochondria (FIB-SEM)', kind: 'mesh', url: '/scale/cell-hepatocyte.glb',
    organism: 'Mouse (Mus musculus, leptin-deficient B6 ob/ob steatotic liver, jrc_mus-liver-6)', evidence: 'FIB-SEM volume electron microscopy; machine-learning inferred cell (s5, 256 nm), mitochondria (s5, 256 nm) and nuclear envelope (s3, 64 nm filled) segmentations; pathology hold (ob/ob steatosis model, not normal WT)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-liver-6`, licence: 'CC BY 4.0',
    extent: '24.18 × 26.05 × 24.03 µm (window clipped around nucleus)',
    relation: 'A real leptin-deficient B6 (ob/ob) steatotic mouse liver hepatocyte (pathology hold — NOT healthy wild-type liver, not human tissue, and not taken from the reference body or from you).',
    classes: ['pm_seg', 'nucleus_seg', 'mito_seg'],
  },
  'tissue-cochlea-ihc-sgn-mouse': {
    id: 'tissue-cochlea-ihc-sgn-mouse',
    name: 'Cochlear IHC + SGN tissue (mouse)',
    label: 'Co-registered mouse cochlear Inner Hair Cells (Vglut3+) & Rosenthal\'s canal Spiral Ganglion Neurons (PV+)',
    kind: 'mesh',
    url: '/scale/tissue-cochlea-ihc-sgn-mouse.glb',
    organism: 'Mouse (Mus musculus, NCBITaxon_10090, wild-type right cochlea M_02R, 52 days old, sex unstated)',
    evidence: 'Light-sheet fluorescence microscopy (Flamingo, 0.38 µm s0 / 0.76 µm s1 isotropic, FBbi_00000369, Vglut3 + PV); automatic 3D U-Net segmentation without manual proofreading (M_02R not in training set); 2 unclipped Vglut3+ IHCs (3,678 tris) + 40 spatially separated unclipped PV+ SGNs in Rosenthal\'s canal (30,964 tris, minDistToIHC=214.1 µm, 0 IHC overlap); closed 2-manifolds (nm=0 bnd=0, clippedFaces=0)',
    source: 'BioImage Archive S-BIAD4285 (DOI: 10.6019/S-BIAD4285), Roos L et al. — CochleaNet (DOI: 10.1101/2025.11.16.688700)',
    licence: 'CC BY 4.0',
    extent: '326.91 × 174.84 × 272.05 µm (Organ of Corti IHCs + Rosenthal\'s canal SGNs)',
    relation: 'Real co-registered wild-type mouse cochlear tissue (UBERON:0001844; replaces forepaw Meissner receptor as primary ENT tissue, while tissue-meissner.glb stays for fingertip/palm/sole tactile skin). Non-human murine specimen, automatic unproofread segmentation, not taken from the reference body or from you.',
    classes: ['cochlear_ihc_vglut3', 'cochlear_sgn_pv'],
  },
  'cell-cochlear-ihc-mouse': {
    id: 'cell-cochlear-ihc-mouse',
    name: 'Cochlear inner hair cell (mouse)',
    label: 'Wild-type mouse cochlear Vglut3+ inner hair cell (0.38 µm isotropic light-sheet, CochleaNet #137)',
    kind: 'mesh',
    url: '/scale/cell-cochlear-ihc-mouse.glb',
    organism: 'Mouse (Mus musculus, NCBITaxon_10090, wild-type right cochlea M_02R, 52 days old, sex unstated)',
    evidence: 'Light-sheet fluorescence microscopy (Flamingo, 0.38 µm isotropic, FBbi_00000369, Vglut3); automatic 3D U-Net segmentation without manual proofreading (M_02R not in training set); single component #137 (34,530 voxels, 5,220 tris, closed 2-manifold nm=0 bnd=0, 0 clipped faces, 1,893.93 vs 1,894.73 µm³, −0.04%)',
    source: 'BioImage Archive S-BIAD4285 (DOI: 10.6019/S-BIAD4285), Roos L et al. — CochleaNet (DOI: 10.1101/2025.11.16.688700)',
    licence: 'CC BY 4.0',
    extent: '12.97 × 22.83 × 20.16 µm (unclipped median-volume IHC)',
    relation: 'A real wild-type mouse cochlear inner hair cell (UBERON:0001844; replaces forepaw Meissner receptor as primary ENT sensory cell, while cell-lamellar.glb stays for fingertip/palm/sole tactile corpuscles). Non-human murine specimen, automatic unproofread segmentation, not taken from the reference body or from you.',
    classes: ['cochlear_ihc_vglut3'],
  },
  'cell-at2-pneumocyte-human': {
    id: 'cell-at2-pneumocyte-human', name: 'AT2 pneumocyte (human)', label: 'Human alveolar type 2 (AT2) pneumocyte & single DAPI nucleus (spinning-disk confocal)', kind: 'mesh', url: '/scale/cell-at2-pneumocyte-human.glb',
    organism: 'Human (Homo sapiens, NCBITaxon_9606; control hPCLS cultured 5 days ex vivo; donor age/sex/lobe unstated)',
    evidence: 'Nikon W1 Spinning Disk Confocal (SoRA, 20x Air Ph2, 0.650 × 0.650 × 0.900 µm/voxel; FBbi_00000253); HT2-280/AF488 cell body (518.28 µm³, 2,540 tris, iso=0.4594, diff 0.00%) + single associated DAPI nucleus (162.37 µm³, 988 tris, iso=0.4409, diff 0.00%, 71.2% overlap); closed 2-manifold (nm=0, bnd=0), 0 clipped faces; optical axial PSF elongation (21.33 µm Z extent)',
    source: 'BioImage Archive S-BIAD3785 (DOI: 10.6019/S-BIAD3785), Isabel Uwagboe, King\'s College London', licence: 'CC BY 4.0',
    extent: '9.00 × 9.76 × 21.33 µm (unclipped; Z elongated by 20x Air PSF)',
    relation: 'A real primary human alveolar type 2 (AT2) pneumocyte (CL:0002063) with one associated DAPI nucleus (71.2% volume overlap; basal pole protrudes past apical HT2-280 cap) segmented from a control 5-day ex vivo hPCLS (apical-enriched HT2-280 marker; not taken from the reference body or from you).',
    classes: ['at2_pneumocyte_ht2_280', 'at2_nucleus_dapi'],
  },
  'tissue-alveolar-human-hpcls': {
    id: 'tissue-alveolar-human-hpcls', name: 'Alveolar tissue (human hPCLS)', label: 'Human alveolar septal bifurcation: AT1 wall (HT1-56), AT2 cells (HT2-280), DAPI nuclei', kind: 'mesh', url: '/scale/tissue-alveolar-human-hpcls.glb',
    organism: 'Human (Homo sapiens, NCBITaxon_9606; control hPCLS cultured 5 days ex vivo; donor age/sex/lobe unstated)',
    evidence: 'Nikon W1 Spinning Disk Confocal (SoRA, 20x Air Ph2, 0.650 × 0.650 × 0.900 µm/voxel); excised sub-volume crop z=[48,120) y=[420,590) x=[420,590), 133,904 tris, nm=0; crop-boundary faces clipped/capped; 20x Air axial PSF elongation disclosed',
    source: 'BioImage Archive S-BIAD3785 (DOI: 10.6019/S-BIAD3785), Isabel Uwagboe, King\'s College London', licence: 'CC BY 4.0',
    extent: '110.52 × 110.51 × 64.82 µm (excised alveolar septal crop)',
    relation: 'A real primary human alveolus of lung septal tissue junction (UBERON:0002299) from a control 5-day ex vivo hPCLS (conducting-airway tissue-airway.glb retained separately for trachea/bronchus ALI; not taken from the reference body or from you).',
    classes: ['alveolar_wall_ht1_56', 'at2_cells_ht2_280', 'alveolar_nuclei_dapi'],
  },
  'tissue-airway': {
    id: 'tissue-airway', name: 'Airway tissue (ALI)', label: 'Human BCi-NS1.1 ALI-cultured airway epithelium: 20 segmented nuclei (FIB-SEM)', kind: 'mesh', url: '/scale/tissue-airway.glb',
    organism: 'Human (28-day ALI-differentiated hTERT-immortalized BCi-NS1.1 basal cell line)', evidence: 'FIB-SEM volume electron microscopy at 8 nm voxels; machine-learning inferred nucleus segmentation read at s2 (512 nm); in vitro culture, not native airway biopsy',
    source: `${OPEN_ORGANELLE}, dataset jrc_hum-airway-14953vc`, licence: 'CC BY 4.0',
    extent: '140.32 × 90.65 × 108.91 µm',
    relation: 'A 28-day air-liquid interface (ALI) culture derived from immortalized human BCi-NS1.1 bronchial basal cells (not a native biopsy and not taken from the reference body or from you).',
    classes: ['nucleus_seg'],
  },
  'organelle-airway-nuclei': {
    id: 'organelle-airway-nuclei', name: 'Airway nuclei (ALI)', label: 'Human BCi-NS1.1 ALI airway epithelium nuclei cluster: 3 interior nuclei (FIB-SEM)', kind: 'mesh', url: '/scale/organelle-airway-nuclei.glb',
    organism: 'Human (28-day ALI-differentiated hTERT-immortalized BCi-NS1.1 basal cell line)', evidence: 'FIB-SEM volume electron microscopy at 8 nm voxels; machine-learning inferred nucleus segmentation read at s1 (256 nm); in vitro culture',
    source: `${OPEN_ORGANELLE}, dataset jrc_hum-airway-14953vc`, licence: 'CC BY 4.0',
    extent: '21.78 × 21.26 × 22.03 µm (3 interior nuclei, not a whole cell)',
    relation: 'Three interior nuclei from a 28-day ALI culture of immortalized human BCi-NS1.1 bronchial basal cells (not a native biopsy and not taken from the reference body or from you).',
    classes: ['nucleus_seg'],
  },
  'organelle-skin-nuclei': {
    id: 'organelle-skin-nuclei', name: 'Skin nuclei', label: 'Guard hair follicle skin nuclei: 2 interior nuclei (P21 mouse FIB-SEM)', kind: 'mesh', url: '/scale/organelle-skin-nuclei.glb',
    organism: 'Mouse (Mus musculus, 3-week / P21 C57BL/6J)', evidence: 'FIB-SEM volume electron microscopy at 6 nm voxels; machine-learning inferred nucleus segmentation read at s1 (192 nm)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-guard-hair-follicle`, licence: 'CC BY 4.0',
    extent: '15.50 × 9.94 × 8.59 µm (2 interior nuclei, not a whole cell)',
    relation: NOT_THIS_BODY,
    classes: ['nucleus_seg'],
  },
  'organelle-epididymis-nuclei': {
    id: 'organelle-epididymis-nuclei', name: 'Epididymis nuclei', label: 'Normal male epididymis nuclei: 3 interior nuclei (mouse FIB-SEM)', kind: 'mesh', url: '/scale/organelle-epididymis-nuclei.glb',
    organism: 'Mouse (6-month male C57BL/6 Mus musculus; DOI 10.25378/janelia.23407907)', evidence: 'FIB-SEM volume electron microscopy; machine-learning inferred semantic nucleus segmentation read at s1 (128 nm voxels; measured volumes 4.47–4.99 µm³ consistent with sperm heads or fragments)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-epididymis-2`, licence: 'CC BY 4.0',
    extent: '3.33 × 16.46 × 15.72 µm (3 small male epididymal nuclei/heads, not female reproductive anatomy)',
    relation: 'Three small nuclei (4.47–4.99 µm³) from normal male mouse epididymis (NOT female reproductive organs, NOT human tissue, and not taken from the reference body or from you). HeLa specimens remain available separately as explicitly labelled cervical carcinoma research references.',
    classes: ['nucleus_seg'],
  },
  'organelle-muscle-human': {
    id: 'organelle-muscle-human', name: 'Muscle organelles', label: 'Human skeletal muscle: mitochondrial reticulum and sarcomere Z-disks (FIB-SEM)', kind: 'mesh', url: '/scale/organelle-muscle-human.glb',
    organism: 'Human (Homo sapiens, 22-year-old male vastus lateralis biopsy, GT_073/A3)',
    evidence: 'FIB-SEM volume electron microscopy at 30 nm isotropic voxels; Weka semi-automated 3D segmentation (Caffrey et al., J Struct Biol 2019, PMID 30914296)',
    source: 'Zenodo 10.5281/zenodo.5873883 (Caffrey et al., J Struct Biol 2019, PMID 30914296)', licence: 'CC BY 4.0',
    extent: '13.56 × 11.76 × 4.68 µm (subcellular myofiber volume, not a whole myofiber)',
    relation: 'Real human vastus lateralis skeletal muscle mitochondria and sarcomere Z-disks — not taken from the reference body or from you.',
    reference: 'Caffrey et al., J Struct Biol 2019 (PMID 30914296)',
    classes: ['mito_seg', 'zdisk_seg'],
  },
  'tissue-trabecular-bone': {
    id: 'tissue-trabecular-bone', name: 'Trabecular bone', label: 'Trabecular bone tissue: segmented 3D micro-CT network (BV/TV 29.29%)', kind: 'mesh', url: '/scale/tissue-trabecular-bone.glb',
    organism: 'Not stated in Zenodo 11061947 metadata (species and skeletal site unstated)',
    evidence: 'Xradia micro-CT binary trabecular segmentation at 17.41 µm isotropic voxels in NIfTI header (deposit summary cites 17.59 µm); BV/TV 29.29% (Kuczynski MT, ORMIR_XCT)',
    source: 'Zenodo 10.5281/zenodo.11061947 (Kuczynski MT, University of Calgary, ORMIR_XCT; JOSS 10.21105/joss.06084)', licence: 'CC BY 4.0',
    extent: '1,742 × 1,742 × 1,742 µm (≈1.74 × 1.74 × 1.74 mm trabecular bone cube)',
    relation: 'A real segmented micro-CT trabecular bone tissue sample (species and exact skeletal site are not stated in the Zenodo 11061947 metadata) — not taken from the reference body or from you.',
    classes: ['bone_trabecular'],
  },
  'tissue-skeletal-muscle': {
    id: 'tissue-skeletal-muscle', name: 'Skeletal muscle tissue', label: 'Paravascular skeletal muscle: nuclei, capillary vessel, red blood cells (mouse FIB-SEM)', kind: 'mesh', url: '/scale/tissue-skeletal-muscle.glb',
    organism: 'Mouse (Mus musculus, murine skeletal muscle)', evidence: 'FIB-SEM volume electron microscopy at 15 nm isotropic voxels (MRC header; note 10070.xml lists pixelWidth=50.0, 3.33× discrepancy); ImageJ/TrakEM2 3D reconstructions (Glancy et al., Nature 2015, DOI 10.1038/nature14614)',
    source: 'EBI EMPIAR-10070 (Glancy et al., Nature 2015, DOI 10.1038/nature14614)', licence: 'CC0 1.0',
    extent: '11.47 × 16.78 × 3.19 µm',
    relation: 'A real paravascular region of murine skeletal muscle (nuclei, capillary vessel, and intraluminal red blood cells; rbc_seg.1 likely includes merged RBCs) — not human tissue and not taken from the reference body or from you.',
    classes: ['nucleus_seg', 'vessel_seg', 'rbc_seg'],
  },
  'organelle-meissner-nuclei': {
    id: 'organelle-meissner-nuclei', name: 'Meissner nuclei', label: 'Meissner corpuscle nuclei: 3 interior nuclei (P21 mouse FIB-SEM)', kind: 'mesh', url: '/scale/organelle-meissner-nuclei.glb',
    organism: 'Mouse (3-week / P21 C57BL/6J Mus musculus; Meissner tactile receptor; not human tissue)', evidence: 'FIB-SEM volume electron microscopy; machine-learning inferred instance nucleus segmentation read at s1 (192 nm isotropic voxels)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-meissner-corpuscle-2`, licence: 'CC BY 4.0',
    extent: '20.55 × 16.12 × 18.76 µm (3 interior nuclei, not a whole cell)',
    relation: NOT_THIS_BODY,
    classes: ['nucleus_seg'],
  },
  'cell-csc': {
    id: 'cell-csc', name: 'Hair-follicle Schwann cell', label: 'Guard-hair-follicle terminal glial cell (CSC.2, P21 mouse FIB-SEM)', kind: 'mesh', url: '/scale/cell-csc.glb',
    organism: 'Mouse (P21 C57BL/6J, jrc_mus-guard-hair-follicle)', evidence: 'FIB-SEM volume electron microscopy; segmented cutaneous terminal Schwann cell (250 nm clustering)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-guard-hair-follicle`, licence: 'CC BY 4.0',
    extent: '57.6 × 54.8 × 19.0 µm', relation: NOT_THIS_BODY, classes: ['CSC'],
  },
  'cell-lamellar': {
    id: 'cell-lamellar', name: 'Lamellar cell', label: 'Meissner corpuscle lamellar cell (Lamellar.3, P21 mouse FIB-SEM)', kind: 'mesh', url: '/scale/cell-lamellar.glb',
    organism: 'Mouse (P21 C57BL/6J, jrc_mus-meissner-corpuscle-2)', evidence: 'FIB-SEM volume electron microscopy; segmented forepaw tactile lamellar cell (250 nm clustering; hollow shell)',
    source: `${OPEN_ORGANELLE}, dataset jrc_mus-meissner-corpuscle-2`, licence: 'CC BY 4.0',
    extent: '12.5 × 19.0 × 25.4 µm', relation: NOT_THIS_BODY, classes: ['Lamellar'],
  },
  // Kompleks faktor transkripsi–DNA nyata per sistem tubuh (wwPDB CC0 1.0, bukan 1BNA generik).
  'dna-nkx25': {
    id: 'dna-nkx25', name: 'NKX2.5–DNA', label: 'NKX2.5 homeodomain dimer bound to cardiac ANF-242 DNA', kind: 'atoms', url: '/scale/dna-nkx25-3rkq.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 1.7 Å (PDB 3RKQ)', source: 'RCSB Protein Data Bank 3RKQ', licence: 'CC0 1.0',
    extent: '≈6 nm', relation: 'A cardiac homeodomain transcription factor bound to its atrial natriuretic factor promoter DNA motif.',
    reference: 'Pradhan et al., Biochemistry 2012 (PMID 22849347)',
  },
  'dna-foxp2': {
    id: 'dna-foxp2', name: 'FOXP2–DNA', label: 'Human FOXP2 forkhead domain bound to DNA', kind: 'atoms', url: '/scale/dna-foxp2-2a07.json',
    organism: 'Human (Homo sapiens; E. coli-expressed, synthetic DNA)', evidence: 'X-ray crystal structure, 1.9 Å (PDB 2A07; subset chains A, B, F, G of decameric ASU; 2 buffer MG; engineered D502I unmodeled [F starts Val503, G Pro506]; missing tails F:11, G:14 aa; CA mean B 39.1 Å²)', source: 'RCSB Protein Data Bank 2A07', licence: 'CC0 1.0',
    extent: '≈6.5 nm', relation: 'A human neural/speech transcription factor forkhead domain bound to target DNA (mouse NeuroD1 2QL2 retained archived).',
    reference: 'Stroud et al., Structure 2006 (PMID 16407075)',
  },
  'dna-neurod1': {
    id: 'dna-neurod1', name: 'NeuroD1–DNA (mouse)', label: 'E47–NeuroD1 bHLH heterodimer bound to DNA (archived mouse ortholog)', kind: 'atoms', url: '/scale/dna-neurod1-2ql2.json',
    organism: 'Mouse (Mus musculus)', evidence: 'X-ray crystal structure, 2.5 Å (PDB 2QL2)', source: 'RCSB Protein Data Bank 2QL2', licence: 'CC0 1.0',
    extent: '≈7 nm', relation: 'A neuronal differentiation transcription-factor heterodimer bound to its E-box DNA sequence; archived mouse ortholog.',
    reference: 'Longo, Guanga and Rose, Biochemistry 2008 (PMID 18069799)',
  },
  'dna-nkx21': {
    id: 'dna-nkx21', name: 'NKX2-1–DNA', label: 'NKX2-1 (TTF-1) homeodomain bound to palindromic DNA', kind: 'atoms', url: '/scale/dna-nkx21-36nb.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 3.26 Å (PDB 36NB)', source: 'RCSB Protein Data Bank 36NB', licence: 'CC0 1.0',
    extent: '≈7 nm', relation: 'The lineage transcription factor regulating lung epithelial surfactant genes (also expressed in thyroid) bound to target DNA.',
    reference: 'Mohandas and Nam, Acta Crystallogr F Struct Biol Commun 2026 (PMID 42565819)',
  },
  'dna-hnf4a': {
    id: 'dna-hnf4a', name: 'HNF4α–DNA', label: 'HNF4alpha DNA-binding domain bound to promoter DNA', kind: 'atoms', url: '/scale/dna-hnf4a-3cbb.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 2 Å (PDB 3CBB)', source: 'RCSB Protein Data Bank 3CBB', licence: 'CC0 1.0',
    extent: '≈6 nm', relation: 'A master nuclear receptor of liver, intestine and pancreatic promoter regulation bound to DNA.',
    reference: 'Lu et al., J Biol Chem 2008 (PMID 18829458)',
  },
  'dna-wt1': {
    id: 'dna-wt1', name: 'WT1–DNA', label: 'WT1 (-KTS) zinc-finger domain bound to DNA', kind: 'atoms', url: '/scale/dna-wt1-6b0o.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 1.55 Å (PDB 6B0O)', source: 'RCSB Protein Data Bank 6B0O', licence: 'CC0 1.0',
    extent: '≈6 nm', relation: 'The Wilms tumor 1 transcription factor essential for nephron and podocyte development, bound to its target DNA.',
    reference: 'Wang et al., Nucleic Acids Res 2018 (PMID 29294058)',
  },
  'dna-hnf1a': {
    id: 'dna-hnf1a', name: 'HNF-1A–DNA', label: 'Human HNF-1A DBD bound to P2-HNF4A promoter DNA', kind: 'atoms', url: '/scale/dna-hnf1a-8pi8.json',
    organism: 'Human (Homo sapiens; E. coli BL21(DE3) Rosetta)', evidence: 'X-ray crystal structure, 2.3 Å (PDB 8PI8; unmodeled Gly82 tag, 58/396 missing residues incl. linkers A:182–199, B:180–200; 2 buffer GOL; CA mean B 64.8 Å²)', source: 'RCSB Protein Data Bank 8PI8', licence: 'CC0 1.0',
    extent: '≈7 nm', relation: 'Human MODY/pancreatic-endocrine transcription factor HNF-1A bound to the P2-HNF4A promoter DNA (hamster PDX1 2H1K retained archived).',
    reference: 'Kind et al., JCI Insight 2024 (PMID 38855865)',
  },
  'dna-pdx1': {
    id: 'dna-pdx1', name: 'PDX1–DNA (hamster)', label: 'PDX1 homeodomain bound to DNA (archived hamster ortholog)', kind: 'atoms', url: '/scale/dna-pdx1-2h1k.json',
    organism: 'Golden hamster (Mesocricetus auratus)', evidence: 'X-ray crystal structure, 2.42 Å (PDB 2H1K)', source: 'RCSB Protein Data Bank 2H1K', licence: 'CC0 1.0',
    extent: '≈5.5 nm', relation: 'A pancreatic beta-cell transcription factor regulating insulin gene expression, bound to DNA; archived hamster ortholog.',
    reference: 'Longo, Guanga and Rose, Biochemistry 2007 (PMID 17315980)',
  },
  'dna-esr1': {
    id: 'dna-esr1', name: 'ERα–DNA', label: 'Estrogen receptor alpha DNA-binding domain bound to ERE DNA', kind: 'atoms', url: '/scale/dna-esr1-1hcq.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 2.4 Å (PDB 1HCQ)', source: 'RCSB Protein Data Bank 1HCQ', licence: 'CC0 1.0',
    extent: '≈6.5 nm', relation: 'The estrogen receptor alpha DNA-binding domain recognizing its palindromic estrogen response element.',
    reference: 'Schwabe et al., Cell 1993 (PMID 8221895)',
  },
  'dna-nfkb-human': {
    id: 'dna-nfkb-human', name: 'NF-κB p50–DNA', label: 'Human NF-κB p50 subunit bound to κB DNA', kind: 'atoms', url: '/scale/dna-nfkb-1svc.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 2.6 Å (PDB 1SVC; ASU monomer + 19-nt single strand of 19-bp duplex, engineered C62A, 54/365 missing residues; CA mean B 71.7 Å²)', source: 'RCSB Protein Data Bank 1SVC', licence: 'CC0 1.0',
    extent: '≈7 nm', relation: 'Human NF-κB p50 immune-signaling transcription factor bound to κB DNA (physiological dimer forms via symmetry; mouse p50/p65 1VKX retained archived).',
    reference: 'Müller et al., Nature 1995 (PMID 7830764)',
  },
  'dna-nfkb': {
    id: 'dna-nfkb', name: 'NF-κB–DNA (mouse)', label: 'NF-kappaB p50/p65 heterodimer bound to Ig kappaB DNA (archived mouse ortholog)', kind: 'atoms', url: '/scale/dna-nfkb-1vkx.json',
    organism: 'Mouse (Mus musculus)', evidence: 'X-ray crystal structure, 2.9 Å (PDB 1VKX)', source: 'RCSB Protein Data Bank 1VKX', licence: 'CC0 1.0',
    extent: '≈8 nm', relation: 'The immune-signaling NF-kappaB heterodimer bound to an immunoglobulin kappaB DNA enhancer; archived mouse ortholog.',
    reference: 'Chen et al., Nature 1998 (PMID 9450761)',
  },
  'dna-mef2a': {
    id: 'dna-mef2a', name: 'MEF2A–DNA', label: 'Human MEF2A core homodimer bound to DNA', kind: 'atoms', url: '/scale/dna-mef2a-1egw.json',
    organism: 'Human (Homo sapiens; E. coli-expressed, synthetic DNA)', evidence: 'X-ray crystal structure, 1.5 Å (PDB 1EGW; chains A, B, E, F; core 2–78/507 aa, 0 SEQADV, 11 missing C-term aa, altloc A; CA mean B 21.2 Å²)', source: 'RCSB Protein Data Bank 1EGW', licence: 'CC0 1.0',
    extent: '≈6.5 nm', relation: 'Human WT myocyte enhancer factor 2A (MEF2A) homodimer bound to skeletal-muscle target DNA (mouse MyoD 1MDY retained archived).',
    reference: 'Santelli and Richmond, J Mol Biol 2000 (PMID 10715212)',
  },
  'dna-myod': {
    id: 'dna-myod', name: 'MyoD–DNA (mouse)', label: 'MyoD bHLH domain bound to DNA (archived mouse ortholog)', kind: 'atoms', url: '/scale/dna-myod-1mdy.json',
    organism: 'Mouse (Mus musculus)', evidence: 'X-ray crystal structure, 2.8 Å (PDB 1MDY)', source: 'RCSB Protein Data Bank 1MDY', licence: 'CC0 1.0',
    extent: '≈6.5 nm', relation: 'The master myogenic basic helix-loop-helix regulator bound to its skeletal-muscle E-box DNA motif; archived mouse ortholog.',
    reference: 'Ma et al., Cell 1994 (PMID 8181063)',
  },
  'dna-pax6': {
    id: 'dna-pax6', name: 'PAX6–DNA', label: 'PAX6 paired domain bound to DNA', kind: 'atoms', url: '/scale/dna-pax6-6pax.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 2.5 Å (PDB 6PAX)', source: 'RCSB Protein Data Bank 6PAX', licence: 'CC0 1.0',
    extent: '≈8.5 nm', relation: 'The human PAX6 transcription factor governing eye and lens development, bound to its target DNA.',
    reference: 'Xu et al., Genes Dev 1999 (PMID 10346815)',
  },
  'dna-p63': {
    id: 'dna-p63', name: 'p63–DNA', label: 'p63 DNA-binding domain bound to 22 bp response element DNA', kind: 'atoms', url: '/scale/dna-p63-3qyn.json',
    organism: 'Human (Homo sapiens)', evidence: 'X-ray crystal structure, 2.5 Å (PDB 3QYN)', source: 'RCSB Protein Data Bank 3QYN', licence: 'CC0 1.0',
    extent: '≈9 nm', relation: 'The epidermal stratification transcription factor p63 bound to an A/T-rich DNA response element.',
    reference: 'Chen et al., Proc Natl Acad Sci U S A 2011 (PMID 21464285)',
  },
}

/** Molecules every structure offers at the molecule level, in the order shown. */
export const MOLECULE_CHOICES = ['hemoglobin', 'dna', 'actin', 'insulin', 'atp'] as const

const MOLECULE_BY_STRUCTURE: readonly (readonly [RegExp, (typeof MOLECULE_CHOICES)[number]])[] = [
  [/pancrea|islet/i, 'insulin'],
  [/heart|cardi|myocard|muscle|musculus|biceps|triceps|deltoid|gluteus|quadriceps|soleus|gastrocnemius/i, 'actin'],
  [/arter|vein|vena|aorta|blood|vessel|spleen|marrow/i, 'hemoglobin'],
]

// Whole words only: 'ear' sits inside 'heart', and 'ventricle' alone may be a brain ventricle. A structure that is not
// itself the organ (its vessel, nerve, duct, node, or an impression it leaves on a neighbour) never borrows the organ's specimen or protein.
const NOT_THE_ORGAN = /\b(arter(y|ies|ial)|arterioles?|veins?|venous|venules?|nerves?|nodes?|ducts?|canaliculus|plexus|ganglion|tendon|trochlea|bronch(us|i)|branch(es)?|tributar(y|ies)|lymph(atic)?|impression|ligament|lateral ventricle)\b/i

const HEART = /\b(heart|myocardium|epicardium|endocardium|cardiac (muscle|valve)|(left|right) (atrium|ventricle)|interatrial septum|interventricular septum)\b/i
// Ventricular cardiomyocyte 315 applies strictly to ventricular myocardium — not atrium, interatrial septum, valves, epicardium, or endocardium.
const VENTRICULAR_MYOCARDIUM = /\b(heart|myocardium|cardiac muscle|(left|right) ventricle|interventricular septum)\b/i

const SKELETAL_MUSCLE = /^(?!.*(cardiac|heart|myocard|smooth|iris|ciliary|sphincter|arrector|vocal|stapedius|tensor tympani)).*(\bmuscles?\b|\b(biceps|triceps|deltoid|gluteus|quadriceps|soleus|gastrocnemius|pectoralis|latissimus|rectus|sartorius|tibialis|trapezius)\b)/i

const SURFACE_REGION = /\b(abdominal|epigastric|hypochondriac|lumbar|iliac|inguinal|umbilical|pubic|thoracic|sternal|pectoral|scapular|gluteal|deltoid|cervical|facial|frontal|parietal|temporal|occipital|orbital|nasal|buccal|oral|mental) region\b/i

const TISSUE_BY_STRUCTURE: readonly (readonly [RegExp, string])[] = [
  [HEART, 'tissue-heart'],
  [SKELETAL_MUSCLE, 'tissue-skeletal-muscle'],
  [/\bhippocamp(us|al)\b|^brain$/i, 'tissue-hippocampus'],
  [/\b(cochlea|cochlear|inner ear|organ of corti|vestibulocochlear)\b/i, 'tissue-cochlea-ihc-sgn-mouse'],
  // Meissner corpuscles sit in glabrous (hairless) skin: palm, sole, and palmar/plantar digit surfaces.
  [/\b(meissner|tactile corpuscle|fingertip|skin of (the )?(finger|thumb|toe|palm|sole)|palm|sole|palmar surfaces? of digits|plantar surfaces? of digits)\b/i, 'tissue-meissner'],
  [/\b(skin|epidermis|dermis|dorsum of hand|dorsal surfaces? of digits)\b/i, 'tissue-skin'],
  [SURFACE_REGION, 'tissue-skin'],
  [/\bepididymis\b/i, 'tissue-epididymis'],
  [/\bthymus\b/i, 'tissue-thymus'],
  [/\bpancreas\b|\bpancreatic islets?\b/i, 'tissue-pancreas'],
  [/\b(liver|hepatocytes?)\b/i, 'tissue-liver'],
  [/\blobe of (left|right) lung\b|^((left|right) )?lungs?\b|\balveol(us|i|ar)\b/i, 'tissue-alveolar-human-hpcls'],
  [/\btrachea\b/i, 'tissue-airway'],
  [/\b(femur|tibia|fibula|humerus|radius|ulna|clavicle|scapula|patella|sternum|ribs?|vertebra(e|l)?|sacrum|coccyx|ilium|ischium|pubis|hip bone|metacarpals?|metatarsals?|phalanges|phalanx|talus|calcaneus)\b|\bbones?\b/i, 'tissue-trabecular-bone'],
]

const CELL_BY_STRUCTURE: readonly (readonly [RegExp, string])[] = [
  [VENTRICULAR_MYOCARDIUM, 'cell-ventricular-315'],
  [/\bchoroid plexus\b/i, 'cell-choroid-plexus'],
  // Temporal cortex queries route to the proofread adult human H01 temporal cortex L2 pyramidal neuron EM mesh.
  [/\b(temporal (lobe|cortex|gyrus)|middle temporal|superior temporal|inferior temporal)\b/i, 'cell-neuron-h01-human'],
  // Adult human L2/3 neocortical pyramidal neuron (NeuroMorpho NMO_107146, eLife 2016, dual CC BY 4.0); choroid plexus stays mapped above.
  // Never match bare "pyramidal" (e.g. "Pyramidal lobe of thyroid gland"). Include cerebellar tonsil here (not lymphoid tonsil).
  [/\b(cerebr(al|um)|cerebral cortex|neocortex|hippocamp(us|al)|cerebell(um|ar)|tonsil of cerebellum|neurons?|pyramidal (?:neurons?|cells?)|brain)\b/i, 'cell-pyramidal-neuron-human'],
  [/\blobe of (left|right) lung\b|^((left|right) )?lungs?\b|\balveol(us|i|ar)\b|\bpneumocytes?\b|\bpleura\b/i, 'cell-at2-pneumocyte-human'],
  [/\b(cartilage|chondrocytes?|articular|meniscus|intervertebral dis[ck]s?|femur|tibia|fibula|humerus|radius|ulna|clavicle|scapula|patella|sternum|ribs?|vertebra(e|l)?|sacrum|coccyx|ilium|ischium|pubis|hip bone|knee|elbow|shoulder|ankle|wrist|joint)\b/i, 'cell-chondrocyte-sibole'],
  [/\b(pancreas|pancreatic islets?|beta cells?)\b/i, 'cell-beta-pancreas'],
  [/\b(liver|hepatocytes?)\b/i, 'cell-hepatocyte-lean-6461'],
  // Fetal-genotype placental villous cytotrophoblast applies to placenta ONLY — never male or non-pregnant reproductive organs.
  [/\bplacenta\b/i, 'cell-cytotrophoblast-human'],
  // Primary wild-type OT-I mouse CD8+ cytotoxic T lymphocyte (ID8 target excluded). Keep cerebellar tonsil routed to CNS neuron.
  [/\b(spleen|thymus|lymph nodes?|(?<!cerebellar )(palatine|pharyngeal|lingual|tubal)\s+tonsils?|(?<!cerebellar )\btonsils?\b(?!\s+of\s+cerebellum)|lymphocytes?|t cells?|cd8\+? t|cytotoxic t|ctl)\b/i, 'cell-ctl-mouse'],
  // THP-1 leukemia macrophage cell line: retained archived strictly for explicit macrophage/monocyte queries.
  [/\b(macrophage|monocyte)\b/i, 'cell-macrophage'],
  [/\b(cochlea|cochlear|inner ear|inner hair cells?|organ of corti|vestibulocochlear)\b/i, 'cell-cochlear-ihc-mouse'],
  [/\b(meissner|tactile corpuscle|fingertip|palm|sole|palmar surfaces? of digits|plantar surfaces? of digits|skin of (the )?(finger|thumb|toe|palm|sole))\b/i, 'cell-lamellar'],
  [/\b(skin|epidermis|dermis|dorsum of hand|dorsal surfaces? of digits)\b/i, 'cell-csc'],
  [SURFACE_REGION, 'cell-csc'],
]

const ORGANELLE_BY_STRUCTURE: readonly (readonly [RegExp, string])[] = [
  [/\b(liver|hepatocytes?)\b/i, 'organelle-liver-crop267'],
  [HEART, 'organelle-heart-crop423'],
  [/\bcerebr(al|um)\b|\bcerebral cortex\b|\bhippocamp(us|al)\b|\bcerebell(um|ar)\b|\bneurons?\b|\bspinal cord\b|\bmedulla oblongata\b|\bpons\b|\bthalam(us|ic)\b|\bhypothalam(us|ic)\b/i, 'organelle-human-pyramidal-mito'],
  [/\b(pancreas|pancreatic islets?|beta cells?)\b/i, 'organelle-beta-granules'],
  // Male-only mouse epididymis nuclei: NEVER route female reproductive anatomy (uterus, ovary, fallopian, cervix) here.
  [/\bepididymis\b/i, 'organelle-epididymis-nuclei'],
  [/\b(macrophage|monocyte)\b/i, 'organelle-macrophage-human'],
  [/\blobe of (left|right) lung\b|^((left|right) )?lungs?\b|\btrachea\b/i, 'organelle-airway-nuclei'],
  [SKELETAL_MUSCLE, 'organelle-muscle-human'],
  [/\b(meissner|tactile corpuscle|fingertip|palm|sole|palmar surfaces? of digits|plantar surfaces? of digits|skin of (the )?(finger|thumb|toe|palm|sole))\b/i, 'organelle-meissner-nuclei'],
  [/\b(skin|epidermis|dermis|dorsum of hand|dorsal surfaces? of digits)\b/i, 'organelle-skin-nuclei'],
  [SURFACE_REGION, 'organelle-skin-nuclei'],
]

function byStructure(table: readonly (readonly [RegExp, string])[], structureName: string | null): string | undefined {
  if (!structureName) return undefined
  if (table === CELL_BY_STRUCTURE && /\blymph nodes?\b/i.test(structureName) && !/\b(arter(y|ies|ial)|veins?|venous|nerves?|ducts?|vessels?)\b/i.test(structureName)) {
    return 'cell-ctl-mouse'
  }
  if (NOT_THE_ORGAN.test(structureName) && !(/\bchoroid plexus\b/i.test(structureName) && !/\b(arter(y|ies|ial)|arterioles?|veins?|venous|venules?|nerves?|nodes?|ducts?|vessels?|branch(es)?|tributar(y|ies))\b/i.test(structureName))) return undefined
  return table.find(([pattern]) => pattern.test(structureName))?.[1]
}

/** Human proteins that belong to one organ, offered before the shared molecules. `opens`: shown first there, because none of the shared ones is about that organ. */
const PROTEINS_BY_STRUCTURE: readonly { pattern: RegExp; id: string; opens: boolean }[] = [
  { pattern: /^kidney\b/i, id: 'renin', opens: false },
  { pattern: /^pancreas\b/i, id: 'amylase', opens: false },
  { pattern: /\b(heart|myocardium)\b|^(left|right) (atrium|ventricle)\b/i, id: 'myoglobin', opens: false },
  { pattern: SKELETAL_MUSCLE, id: 'myoglobin', opens: false },
  { pattern: /^lens\b/i, id: 'crystallin', opens: true },
  { pattern: /\b(lacrimal|parotid|submandibular|sublingual) gland\b/i, id: 'lysozyme', opens: true },
  { pattern: /\blobe of (left|right) lung\b|^((left|right) )?lungs?\b|^(duodenum|jejunum|ileum|small intestine)\b/i, id: 'ace2', opens: true },
]

const DNA_BY_STRUCTURE: readonly { pattern: RegExp; id: string }[] = [
  { pattern: HEART, id: 'dna-nkx25' },
  { pattern: /^brain$|\bcerebr(al|um)\b|\bcerebral cortex\b|\bhippocamp(us|al)\b|^(?!.*tonsil).*\bcerebell(um|ar)\b|\bneurons?\b|\bspinal cord\b|\bmedulla oblongata\b|\bpons\b|\bthalam(us|ic)\b|\bhypothalam(us|ic)\b/i, id: 'dna-foxp2' },
  { pattern: /\blobe of (left|right) lung\b|^((left|right) )?lungs?\b|\btrachea\b/i, id: 'dna-nkx21' },
  { pattern: /\b(liver|hepatocytes?|pancreas|duodenum|jejunum|ileum|small intestine|stomach|colon)\b/i, id: 'dna-hnf4a' },
  { pattern: /^kidney\b|\brenal (pelvis|sinus|cortex)\b/i, id: 'dna-wt1' },
  { pattern: /\b(pancreas|pancreatic islets?)\b/i, id: 'dna-hnf1a' },
  { pattern: /\b(uterus|ovary|ovaries|vagina|testis|testes|epididymis|prostate)\b/i, id: 'dna-esr1' },
  { pattern: /\b(spleen|thymus|lymph nodes?)\b|^palatine tonsil\b|^pharyngeal tonsil\b/i, id: 'dna-nfkb-human' },
  { pattern: SKELETAL_MUSCLE, id: 'dna-mef2a' },
  { pattern: /^lens\b|\b(eyeball|retina|cornea|iris|sclera)\b/i, id: 'dna-pax6' },
  { pattern: /\b(skin|epidermis|dermis|fingertip|palm|sole|palmar surfaces? of digits|plantar surfaces? of digits|dorsum of hand)\b/i, id: 'dna-p63' },
  { pattern: SURFACE_REGION, id: 'dna-p63' },
]

function organProteins(structureName: string | null) {
  if (!structureName || NOT_THE_ORGAN.test(structureName)) return []
  return PROTEINS_BY_STRUCTURE.filter((p) => p.pattern.test(structureName))
}

function organDna(structureName: string | null) {
  if (!structureName) return []
  if (/\blymph nodes?\b/i.test(structureName) && !/\b(arter(y|ies|ial)|veins?|venous|nerves?|ducts?|vessels?)\b/i.test(structureName)) {
    return DNA_BY_STRUCTURE.filter((d) => d.id === 'dna-nfkb-human')
  }
  if (NOT_THE_ORGAN.test(structureName)) return []
  return DNA_BY_STRUCTURE.filter((d) => d.pattern.test(structureName))
}

/** The molecules to choose from for what the person last tapped: its own proteins, system DNA complexes, then the shared ones. */
export function moleculeChoices(structureName: string | null): readonly string[] {
  return [...organProteins(structureName).map((p) => p.id), ...organDna(structureName).map((d) => d.id), ...MOLECULE_CHOICES]
}

/** Alternative tissue specimens offered when a broad structure holds a specialized receptor specimen. */
export function tissueChoices(structureName: string | null): readonly string[] {
  if (!structureName || NOT_THE_ORGAN.test(structureName)) return []
  if (/\b(skin|epidermis|dermis|fingertip|palm|sole|palmar surfaces? of digits|plantar surfaces? of digits|dorsum of hand)\b/i.test(structureName) || SURFACE_REGION.test(structureName)) return ['tissue-skin', 'tissue-meissner']
  return []
}

/** The specimen shown at a level, given what the person last tapped on the body (if anything). */
export function specimenFor(level: ScaleLevelId, structureName: string | null, moleculeChoice: string | null = null, tissueChoice: string | null = null): ScaleSpecimen | null {
  // Ginjal tidak meminjam hati atau makrofag: tingkat tanpa spesimen ginjal dibiarkan kosong (lihat renalPath.ts).
  // A molecule picked for one organ does not follow the person to an organ that does not offer it.
  const picked = moleculeChoice && moleculeChoices(structureName).includes(moleculeChoice) ? moleculeChoice : null
  if (isRenalStructure(structureName)) {
    const id = renalSpecimenId(level, picked)
    return id && id in SPECIMENS ? SPECIMENS[id] : null
  }
  switch (level) {
    case 'body':
      return null
    case 'tissue': {
      // Fail closed for unmatched named organs: never silently substitute mouse liver for another organ.
      if (!structureName) return SPECIMENS['tissue-liver']
      const alt = tissueChoice && tissueChoices(structureName).includes(tissueChoice) ? tissueChoice : null
      const id = alt ?? byStructure(TISSUE_BY_STRUCTURE, structureName)
      return id ? SPECIMENS[id] : null
    }
    case 'cell': {
      // Fail closed for unmatched named organs; default null uses primary WT mouse CTL (never THP-1 leukemia).
      if (!structureName) return SPECIMENS['cell-ctl-mouse']
      const id = byStructure(CELL_BY_STRUCTURE, structureName)
      return id ? SPECIMENS[id] : null
    }
    case 'organelle': {
      if (!structureName) return SPECIMENS['organelle-macrophage-human']
      const id = byStructure(ORGANELLE_BY_STRUCTURE, structureName)
      return id ? SPECIMENS[id] : null
    }
    case 'molecule':
    case 'atom': {
      const own = organProteins(structureName).find((p) => p.opens)
      if (picked || own) return SPECIMENS[picked ?? own!.id]
      const hit = structureName ? MOLECULE_BY_STRUCTURE.find(([pattern]) => pattern.test(structureName)) : undefined
      return SPECIMENS[hit ? hit[1] : 'hemoglobin']
    }
  }
}

/** Colour and opacity per segmentation class in the OpenOrganelle meshes. */
export const ORGANELLE_STYLE: Readonly<Record<string, { label: string; color: string; opacity: number }>> = {
  nucleus_seg: { label: 'Nucleus', color: '#8a6fd1', opacity: 1 },
  mito_seg: { label: 'Mitochondria', color: '#f0803c', opacity: 1 },
  er_seg: { label: 'Endoplasmic reticulum', color: '#3fb8a0', opacity: 0.35 },
  golgi_seg: { label: 'Golgi apparatus', color: '#e8c547', opacity: 1 },
  ld_seg: { label: 'Lipid droplets', color: '#facc15', opacity: 1 },
  pm_seg: { label: 'Plasma membrane', color: '#a9cbe8', opacity: 0.18 },
  lyso_seg: { label: 'Lysosomes', color: '#d9577a', opacity: 1 },
  perox_seg: { label: 'Peroxisomes', color: '#6cc04a', opacity: 1 },
  endo_seg: { label: 'Endosomes', color: '#4f8fe0', opacity: 1 },
  cochlear_ihc_vglut3: { label: 'Inner hair cells', color: '#52c79e', opacity: 1 },
  cochlear_sgn_pv: { label: 'Spiral ganglion neurons', color: '#f29e3d', opacity: 1 },
  bm_seg: { label: 'Basement membrane', color: '#c9b79c', opacity: 0.45 },
  Unmyelinated: { label: 'Unmyelinated sensory axons', color: '#e6a84c', opacity: 1 },
  granule_seg: { label: 'Insulin secretory granules', color: '#38bdf8', opacity: 1 },
  CSC: { label: 'Terminal Schwann cell', color: '#34d399', opacity: 0.9 },
  Lamellar: { label: 'Tactile lamellar cell', color: '#f59e0b', opacity: 0.9 },
  podocyte_hra: { label: 'Glomerular podocyte', color: '#d98a5f', opacity: 1 },
  zdisk_seg: { label: 'Sarcomere Z-disks', color: '#60a5fa', opacity: 0.9 },
  bone_trabecular: { label: 'Trabecular bone matrix', color: '#e5d5b5', opacity: 1 },
  vessel_seg: { label: 'Capillary vessel', color: '#d946ef', opacity: 0.72 },
  rbc_seg: { label: 'Red blood cells', color: '#ef4444', opacity: 1 },
  soma: { label: 'Pyramidal soma', color: '#e8b86b', opacity: 1 },
  apical_dendrite: { label: 'Apical dendrite', color: '#38bdf8', opacity: 1 },
  basal_dendrites: { label: 'Basal dendrites', color: '#60a5fa', opacity: 1 },
  axon: { label: 'Axon arbor', color: '#f97316', opacity: 1 },
  H01_L2_Pyramidal_Neuron_955432427: { label: 'Human L2 pyramidal neuron (H01 #955432427)', color: '#e0b870', opacity: 1 },
  Chondrocyte_Calcein_C001: { label: 'Live chondrocyte (Calcein C001)', color: '#e66b57', opacity: 1 },
  PericellularMatrix_DTAF_C002: { label: 'Pericellular matrix (DTAF C002)', color: '#6bccaa', opacity: 0.28 },
  at2_pneumocyte_ht2_280: { label: 'AT2 pneumocyte (HT2-280 / AF488)', color: '#57db8f', opacity: 0.55 },
  at2_nucleus_dapi: { label: 'AT2 nucleus (DAPI)', color: '#619efa', opacity: 1 },
  alveolar_wall_ht1_56: { label: 'Alveolar AT1 wall (HT1-56 / AF647)', color: '#e06b5c', opacity: 0.72 },
  at2_cells_ht2_280: { label: 'AT2 cells (HT2-280 / AF488)', color: '#57e08f', opacity: 0.94 },
  alveolar_nuclei_dapi: { label: 'Alveolar nuclei (DAPI)', color: '#61a3fa', opacity: 0.96 },
}

/** One line for the stage, honesty first: a real sample, not the person on screen, then whose and under what licence. */
export function provenanceLine(specimen: ScaleSpecimen): string {
  return `${isComputed(specimen) ? 'Computed structure' : isReferenceModel(specimen) ? 'Reference model' : 'Real sample'}, not this body · ${specimen.organism} · ${specimen.licence}`
}

/** A computed conformer (not measured): it must never be called a real sample. */
export function isComputed(specimen: ScaleSpecimen): boolean {
  return specimen.evidence.startsWith('Computed')
}

/** A modelled reference organ (see regionSpecimens.ts): anatomy built from a source body, not a sample of it. */
export function isReferenceModel(specimen: ScaleSpecimen): boolean {
  return specimen.evidence.startsWith('Reference model')
}
