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
const FIB_SEM = 'FIB-SEM volume electron microscopy at 4 nm voxels; organelles are machine-learning segmentations'
const NOT_THIS_BODY = 'A real sample shown for its level; it is not taken from the reference body or from you.'
const KIDNEY_CORTEX = 'OpenOrganelle, Janelia COSEM / CellMap, dataset jrc_mus-kidney (renal cortex, EM DOI 10.25378/janelia.16913035)'

export const SPECIMENS: Readonly<Record<string, ScaleSpecimen>> = {
  'tissue-liver': {
    id: 'tissue-liver', name: 'Liver tissue', label: 'Liver tissue: nuclei and mitochondria', kind: 'mesh', url: '/scale/tissue-liver.glb',
    organism: 'Mouse', evidence: FIB_SEM, source: `${OPEN_ORGANELLE}, dataset jrc_mus-liver`, licence: 'CC BY 4.0',
    extent: '≈100 × 100 × 70 µm', relation: NOT_THIS_BODY, classes: ['nucleus_seg', 'mito_seg'],
  },
  'cell-macrophage': {
    id: 'cell-macrophage', name: 'Macrophage', label: 'Macrophage: membrane, nucleus, mitochondria, ER, Golgi', kind: 'mesh', url: '/scale/cell-macrophage.glb',
    organism: 'Cultured macrophage', evidence: `${FIB_SEM}; the dataset files do not state the species`,
    source: `${OPEN_ORGANELLE}, dataset jrc_macrophage-2`, licence: 'CC BY 4.0',
    extent: '26 × 26 µm window around the nucleus', relation: NOT_THIS_BODY,
    classes: ['pm_seg', 'nucleus_seg', 'mito_seg', 'er_seg', 'golgi_seg'], startHidden: ['er_seg'],
  },
  mitochondrion: {
    id: 'mitochondrion', name: 'Mitochondrion', label: 'Mitochondrial network', kind: 'mesh', url: '/scale/mitochondrion.glb',
    organism: 'Cultured macrophage', evidence: `${FIB_SEM}; the dataset files do not state the species`,
    source: `${OPEN_ORGANELLE}, dataset jrc_macrophage-2, mito_seg 380`, licence: 'CC BY 4.0',
    extent: '≈4 × 1 × 4 µm', relation: NOT_THIS_BODY, classes: ['mito_seg'],
  },
  hemoglobin: {
    id: 'hemoglobin', name: 'Haemoglobin', label: 'Haemoglobin (deoxy), 4 chains + 4 haem', kind: 'atoms', url: '/scale/hemoglobin-4hhb.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.74 Å (PDB 4HHB)', source: 'RCSB Protein Data Bank 4HHB', licence: 'CC0 1.0',
    extent: '≈6.5 nm', relation: 'The protein that carries oxygen in every red blood cell.',
  },
  actin: {
    id: 'actin', name: 'Actin', label: 'Actin bound to DNase I', kind: 'atoms', url: '/scale/actin-1atn.json',
    organism: 'Rabbit actin, bovine DNase I', evidence: 'X-ray crystal structure, 2.8 Å (PDB 1ATN)', source: 'RCSB Protein Data Bank 1ATN', licence: 'CC0 1.0',
    extent: '≈7 nm', relation: 'Actin is the thin filament of every muscle sarcomere.',
  },
  insulin: {
    id: 'insulin', name: 'Insulin', label: 'Insulin', kind: 'atoms', url: '/scale/insulin-3i40.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.85 Å (PDB 3I40)', source: 'RCSB Protein Data Bank 3I40', licence: 'CC0 1.0',
    extent: '≈3 nm', relation: 'The hormone made by pancreatic beta cells.',
  },
  dna: {
    id: 'dna', name: 'DNA', label: 'B-DNA, 12 base pairs', kind: 'atoms', url: '/scale/dna-1bna.json',
    organism: 'Synthetic dodecamer', evidence: 'X-ray crystal structure, 1.9 Å (PDB 1BNA)', source: 'RCSB Protein Data Bank 1BNA', licence: 'CC0 1.0',
    extent: '≈4 nm long', relation: 'The double helix that stores every gene in the nucleus.',
  },
  // Protein manusia yang khas untuk satu organ. Tiap entri dibuka oleh struktur di PROTEINS_BY_STRUCTURE dan
  // `reference` adalah rujukan bahwa protein itu memang ada di organ tersebut.
  renin: {
    id: 'renin', name: 'Renin', label: 'Renin with the drug aliskiren in its active site', kind: 'atoms', url: '/scale/renin-2v0z.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 2.2 Å (PDB 2V0Z); one of the two copies in the crystal', source: 'RCSB Protein Data Bank 2V0Z', licence: 'CC0 1.0',
    extent: '≈6.6 nm', relation: 'The enzyme the kidney releases into the blood when its blood flow falls; it starts the chain that raises blood pressure.',
    reference: 'Kaur and Rout, StatPearls: Renin Angiotensin System (PMID 29261862)',
  },
  ace2: {
    id: 'ace2', name: 'ACE2', label: 'ACE2, the part outside the cell', kind: 'atoms', url: '/scale/ace2-1r42.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 2.2 Å (PDB 1R42)', source: 'RCSB Protein Data Bank 1R42', licence: 'CC0 1.0',
    extent: '≈9 nm', relation: 'An enzyme on the surface of the cells that line the air sacs of the lung and the small intestine.',
    reference: 'Hamming et al., J Pathol 2004 (PMID 15141377)',
  },
  amylase: {
    id: 'amylase', name: 'Amylase', label: 'Pancreatic alpha-amylase', kind: 'atoms', url: '/scale/amylase-1hny.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.8 Å (PDB 1HNY)', source: 'RCSB Protein Data Bank 1HNY', licence: 'CC0 1.0',
    extent: '≈8 nm', relation: 'The enzyme the pancreas sends into the gut to break down starch.',
    reference: 'Brayer et al., Protein Sci 1995 (PMID 8528071)',
  },
  myoglobin: {
    id: 'myoglobin', name: 'Myoglobin', label: 'Myoglobin with its haem', kind: 'atoms', url: '/scale/myoglobin-3rgk.json',
    organism: 'Human, laboratory variant K45R', evidence: 'X-ray crystal structure, 1.65 Å (PDB 3RGK); one residue differs from the natural protein (K45R)', source: 'RCSB Protein Data Bank 3RGK', licence: 'CC0 1.0',
    extent: '≈5 nm', relation: 'The oxygen-binding protein inside heart muscle cells and oxidative skeletal muscle fibres.',
    reference: 'Garry et al., Cell Mol Life Sci 2000 (PMID 10950305)',
  },
  crystallin: {
    id: 'crystallin', name: 'Crystallin', label: 'AlphaB-crystallin, core domain', kind: 'atoms', url: '/scale/crystallin-2wj7.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 2.63 Å (PDB 2WJ7); one of the five copies in the crystal, core domain only', source: 'RCSB Protein Data Bank 2WJ7', licence: 'CC0 1.0',
    extent: '≈5 nm', relation: 'A protein that keeps the other proteins of the eye lens from clumping, which would cloud it.',
    reference: 'Sprague-Piercy et al., Annu Rev Phys Chem 2021 (PMID 33321054)',
  },
  lysozyme: {
    id: 'lysozyme', name: 'Lysozyme', label: 'Lysozyme', kind: 'atoms', url: '/scale/lysozyme-1rex.json',
    organism: 'Human', evidence: 'X-ray crystal structure, 1.5 Å (PDB 1REX)', source: 'RCSB Protein Data Bank 1REX', licence: 'CC0 1.0',
    extent: '≈4.7 nm', relation: 'An antibacterial enzyme in tears and saliva.',
    reference: 'Omali et al., Optom Vis Sci 2015 (PMID 26002002); Tenovuo et al., Proc Finn Dent Soc 1991 (PMID 1896432)',
  },
  // Jalur ginjal: spesimen nyata dari korteks ginjal, atau molekul yang dibuat organel itu. Lihat renalPath.ts.
  'organelle-kidney-cortex': {
    id: 'organelle-kidney-cortex', name: 'Kidney organelles', label: 'Kidney cortex cell: mitochondria, lysosomes, peroxisomes, endosomes, nucleus, basement membrane', kind: 'mesh', url: '/scale/organelle-kidney-cortex.glb',
    organism: 'Mouse (wild-type C57BL/6, 8 weeks)', evidence: 'FIB-SEM volume electron microscopy at 8 nm voxels; organelles traced by hand (ground-truth annotation crop156)',
    source: KIDNEY_CORTEX, licence: 'CC BY 4.0',
    extent: '≈2.4 µm: part of one cell, not a whole cell', relation: 'A real piece of kidney cortex, not taken from the reference body or from you. The source does not say which kidney cell type this piece sits in.',
    classes: ['mito_seg', 'nucleus_seg', 'lyso_seg', 'perox_seg', 'endo_seg', 'bm_seg'],
  },
  atp: {
    id: 'atp', name: 'ATP', label: 'ATP, adenosine triphosphate', kind: 'atoms', url: '/scale/atp-5957.json',
    organism: 'Not applicable (small molecule)', evidence: 'Computed 3D conformer (PubChem CID 5957), not an experimental structure', source: 'NCBI PubChem CID 5957', licence: 'Public domain (US Government work)',
    extent: '≈1.5 nm', relation: 'Made by mitochondria; kidney cells spend it on the transport work of filtering and reabsorbing.',
  },
}

/** Molecules every structure offers at the molecule level, in the order shown. */
export const MOLECULE_CHOICES = ['hemoglobin', 'dna', 'actin', 'insulin', 'atp'] as const

const MOLECULE_BY_STRUCTURE: readonly (readonly [RegExp, (typeof MOLECULE_CHOICES)[number]])[] = [
  [/pancrea|islet/i, 'insulin'],
  [/heart|cardi|myocard|muscle|musculus|biceps|triceps|deltoid|gluteus|quadriceps|soleus|gastrocnemius/i, 'actin'],
  [/arter|vein|vena|aorta|blood|vessel|spleen|marrow/i, 'hemoglobin'],
]

/** A vessel, nerve, node or duct named after an organ is not that organ. */
const NOT_THE_ORGAN = /\b(arter(y|ies)|veins?|nerves?|nodes?|ducts?|canaliculus|plexus|ganglion|tendon|trochlea|bronch(us|i))\b/i

/** Human proteins that belong to one organ, offered before the shared molecules. `opens`: shown first there, because none of the shared ones is about that organ. */
const PROTEINS_BY_STRUCTURE: readonly { pattern: RegExp; id: string; opens: boolean }[] = [
  { pattern: /^kidney\b/i, id: 'renin', opens: false },
  { pattern: /^pancreas\b/i, id: 'amylase', opens: false },
  { pattern: /\b(heart|myocardium)\b|^(left|right) (atrium|ventricle)\b|\bmuscles?\b/i, id: 'myoglobin', opens: false },
  { pattern: /^lens\b/i, id: 'crystallin', opens: true },
  { pattern: /\b(lacrimal|parotid|submandibular|sublingual) gland\b/i, id: 'lysozyme', opens: true },
  { pattern: /\blobe of (left|right) lung\b|^((left|right) )?lungs?\b|^(duodenum|jejunum|ileum|small intestine)\b/i, id: 'ace2', opens: true },
]

function organProteins(structureName: string | null) {
  if (!structureName || NOT_THE_ORGAN.test(structureName)) return []
  return PROTEINS_BY_STRUCTURE.filter((p) => p.pattern.test(structureName))
}

/** The molecules to choose from for what the person last tapped: its own proteins, then the shared ones. */
export function moleculeChoices(structureName: string | null): readonly string[] {
  return [...organProteins(structureName).map((p) => p.id), ...MOLECULE_CHOICES]
}

/** The specimen shown at a level, given what the person last tapped on the body (if anything). */
export function specimenFor(level: ScaleLevelId, structureName: string | null, moleculeChoice: string | null = null): ScaleSpecimen | null {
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
    case 'tissue':
      return SPECIMENS['tissue-liver']
    case 'cell':
      return SPECIMENS['cell-macrophage']
    case 'organelle':
      return SPECIMENS.mitochondrion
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
  pm_seg: { label: 'Plasma membrane', color: '#a9cbe8', opacity: 0.18 },
  lyso_seg: { label: 'Lysosomes', color: '#d9577a', opacity: 1 },
  perox_seg: { label: 'Peroxisomes', color: '#6cc04a', opacity: 1 },
  endo_seg: { label: 'Endosomes', color: '#4f8fe0', opacity: 1 },
  bm_seg: { label: 'Basement membrane', color: '#c9b79c', opacity: 0.45 },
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
