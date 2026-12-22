// Regions inside one organ: larger than tissue, smaller than the organ mesh in the body atlas. Today that is one
// region, the kidney cortex. Unlike the electron-microscopy specimens in scaleLadder.ts these are reference models
// of a whole organ, so they are kept apart and never called a real sample.
//
// The file is the unmodified Human Reference Atlas (HRA) model already credited in public/atlas/CREDITS.txt. It sits
// in its own coordinate space: it is not registered to the body atlas above it. Pure data; no rendering.

import { ORGANELLE_STYLE, type ScaleSpecimen } from './scaleLadder.ts'

/** Colour and opacity per part, keyed by the anatomical label each node carries in the HRA file. */
export const REGION_STYLE: Readonly<Record<string, { label: string; color: string; opacity: number }>> = {
  'outer cortex of kidney': { label: 'Outer cortex', color: '#c9645a', opacity: 0.32 },
  'renal column': { label: 'Renal columns (cortex)', color: '#e08a6d', opacity: 1 },
  'renal pyramid': { label: 'Renal pyramids (medulla)', color: '#8c5aa8', opacity: 1 },
  'renal papilla': { label: 'Renal papillae', color: '#e6c34a', opacity: 1 },
  'hilum of kidney': { label: 'Hilum', color: '#6fa8dc', opacity: 1 },
  'kidney capsule': { label: 'Capsule', color: '#d9d2c5', opacity: 0.2 },
}

export const REGION_SPECIMENS: Readonly<Record<string, ScaleSpecimen>> = {
  'region-kidney-cortex': {
    id: 'region-kidney-cortex', name: 'Kidney cortex', label: 'Left kidney: cortex and renal columns around the medullary pyramids', kind: 'mesh',
    url: '/atlas/renal-cortex-left-male.glb', fileUnit: 'metre',
    organism: 'Human (adult male, Visible Human)',
    evidence: 'Reference model from the HRA 3D Reference Object Library v1.2, built on the Visible Human male; not a scan of a patient',
    source: 'HuBMAP Consortium, Human Reference Atlas (humanatlas.io/3d-reference-library), VH_M_Kidney_L',
    licence: 'CC BY 4.0', extent: '≈76 × 107 × 82 mm, the whole left kidney',
    relation: 'A separate reference kidney, not cut from the body atlas on the previous step and not taken from you. It has no nephron geometry.',
    classes: Object.keys(REGION_STYLE), startHidden: ['kidney capsule'],
  },
}

/** Style of a mesh class, whichever file it comes from; undefined for a class nobody described. */
export function classStyle(cls: string): { label: string; color: string; opacity: number } | undefined {
  return ORGANELLE_STYLE[cls] ?? REGION_STYLE[cls]
}

/** The class a mesh node belongs to: the segmentation class of the microscopy files, or the HRA anatomical label. */
export function classOfNode(extras: { class?: unknown; label?: unknown }): string {
  if (typeof extras.class === 'string') return extras.class
  return typeof extras.label === 'string' && extras.label in REGION_STYLE ? extras.label : ''
}
