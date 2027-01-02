// What a hand on a specimen can grab, and the moves it can make. Pure: no rendering, no DOM.
//
// A part is something real in the file: one segmented object in an electron-microscopy mesh (its size is its
// measured bounding box), or one residue in a crystal structure (chain + residue number exactly as deposited).
// The moves change only the view — isolating, slicing or pulling parts apart never changes the data — and the one
// move that reads a number (measure) works only on the unmoved specimen, so the number is the file's own.

export type AbilityId = 'isolate' | 'slice' | 'explode' | 'reset' | 'measure' | 'grab'

export type SpecimenPointerTool = Extract<AbilityId, 'measure' | 'grab'>

/** Grab and Measure use the same primary pointer gesture, so selecting one replaces the other. */
export function toggleSpecimenPointerTool(current: SpecimenPointerTool | null, next: SpecimenPointerTool): SpecimenPointerTool | null {
  return current === next ? null : next
}

export interface Ability {
  id: AbilityId
  /** Keyboard key, shown on the button the way a game shows its hotkeys. */
  key: 'Q' | 'W' | 'E' | 'R' | 'D' | 'F'
  label: string
  hint: string
}

export const ABILITIES: readonly Ability[] = [
  { id: 'isolate', key: 'Q', label: 'Isolate', hint: 'Show only the selected part (or its chain)' },
  { id: 'slice', key: 'W', label: 'Slice', hint: 'Cut through the specimen; drag to move the cut' },
  { id: 'explode', key: 'E', label: 'Pull apart', hint: 'Move parts away from the centre so the inside shows' },
  { id: 'reset', key: 'R', label: 'Reset', hint: 'Put everything back and frame the whole specimen' },
  { id: 'measure', key: 'D', label: 'Measure', hint: 'Tap two points to read the straight-line distance between them' },
  { id: 'grab', key: 'F', label: 'Grab', hint: 'Drag a part by hand to see what lies behind it; R puts it back' },
]

export function abilityForKey(key: string): Ability | undefined {
  const k = key.toUpperCase()
  return ABILITIES.find((a) => a.key === k)
}

/** Standard PDB chemical-component codes found in the bundled structures. Codes not listed are shown as the code. */
const RESIDUE_NAMES: Readonly<Record<string, string>> = {
  ALA: 'Alanine', ARG: 'Arginine', ASN: 'Asparagine', ASP: 'Aspartate', CYS: 'Cysteine', GLN: 'Glutamine',
  GLU: 'Glutamate', GLY: 'Glycine', HIS: 'Histidine', ILE: 'Isoleucine', LEU: 'Leucine', LYS: 'Lysine',
  MET: 'Methionine', PHE: 'Phenylalanine', PRO: 'Proline', SER: 'Serine', THR: 'Threonine', TRP: 'Tryptophan',
  TYR: 'Tyrosine', VAL: 'Valine', HIC: '4-Methylhistidine',
  DA: 'Deoxyadenosine', DC: 'Deoxycytidine', DG: 'Deoxyguanosine', DT: 'Thymidine',
  HEM: 'Haem', PO4: 'Phosphate', ACE: 'Acetyl group', NAG: 'N-Acetylglucosamine', BMA: 'β-D-Mannose',
  CA: 'Calcium ion', ATP: 'ATP',
}

export function residueName(code: string): string {
  return RESIDUE_NAMES[code] ?? code
}

export interface AtomRecord {
  element: string[]
  chain: string
  residue: string[]
  resSeq?: number[]
  /** Insertion code per atom (one character each), present only when the deposited numbering uses them (renin 159, 159A). */
  iCode?: string
  atomName?: string[]
}

/** Chain + residue number: the identity of a residue in a deposited structure. */
export function residueKey(m: AtomRecord, i: number): string {
  return `${m.chain[i]}:${m.resSeq?.[i] ?? m.residue[i]}${m.iCode?.[i].trim() ?? ''}`
}

/** Atom indices grouped by residue, so picking one atom can light the whole residue it belongs to. */
export function groupResidues(m: AtomRecord): Map<string, number[]> {
  const groups = new Map<string, number[]>()
  for (let i = 0; i < m.element.length; i++) {
    const k = residueKey(m, i)
    const list = groups.get(k)
    if (list) list.push(i)
    else groups.set(k, [i])
  }
  return groups
}

export function describeAtom(m: AtomRecord, i: number, elementName: string): { title: string; detail: string } {
  const code = m.residue[i]
  const seq = m.resSeq?.[i]
  return {
    title: `${residueName(code)}${seq === undefined ? '' : ` ${seq}${m.iCode?.[i].trim() ?? ''}`} · chain ${m.chain[i]}`,
    detail: `${elementName} atom${m.atomName?.[i] ? ` ${m.atomName[i]}` : ''} · ${code}`,
  }
}

/** A segmented object's measured size, in the file's unit (µm for the electron-microscopy meshes). */
export function formatSize(size: readonly [number, number, number], unit = 'µm'): string {
  const f = (v: number) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2))
  return `${f(size[0])} × ${f(size[1])} × ${f(size[2])} ${unit}`
}

/** One segmented object, named in the singular (the legend names each class in the plural). */
const PART_NAMES: Readonly<Record<string, string>> = {
  nucleus_seg: 'Nucleus', mito_seg: 'Mitochondrion', er_seg: 'Endoplasmic reticulum', golgi_seg: 'Golgi apparatus', pm_seg: 'Plasma membrane',
  'outer cortex of kidney': 'Outer cortex of kidney', 'renal column': 'Renal columns', 'renal pyramid': 'Renal pyramid', 'renal papilla': 'Renal papilla',
  'hilum of kidney': 'Hilum of kidney', 'kidney capsule': 'Kidney capsule',
  podocyte_hra: 'Glomerular podocyte',
}

export function partName(cls: string, nodeName: string): string {
  const id = segmentId(nodeName)
  return `${PART_NAMES[cls] ?? cls}${id ? ` #${id}` : ''}`
}

/** Segment names look like `mito_seg.380`; the number is the object's id in the dataset. */
export function segmentId(name: string): string | null {
  return /\.(\d+)$/.exec(name)?.[1] ?? null
}

/**
 * How far a part moves when the specimen is pulled apart: along the line from the specimen's centre through the
 * part's centre, in proportion to that distance, so neighbours separate without crossing each other.
 */
export function explodeOffset(part: readonly number[], centre: readonly number[], amount: number): [number, number, number] {
  return [(part[0] - centre[0]) * amount, (part[1] - centre[1]) * amount, (part[2] - centre[2]) * amount]
}

/** Length units a specimen file can declare; anything else is not measured. */
export type LengthUnit = 'Å' | 'µm' | 'mm'

/** The unit a mesh file states in its scene extras, or null when it states none we can trust. */
export function declaredUnit(extras: unknown): LengthUnit | null {
  const unit = (extras as { unit?: unknown } | null)?.unit
  return unit === 'micrometre' ? 'µm' : null
}

/**
 * A straight-line distance in the file's own unit, stepped to the next unit down when it is small, with three
 * significant figures: ångström coordinates are deposited to 0.001 Å and the meshes come from 4 nm voxels, so
 * more digits would claim a precision the data does not have.
 */
export function formatDistance(value: number, unit: LengthUnit): string {
  const sig = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2))
  if (unit === 'Å') return value >= 10 ? `${sig(value / 10)} nm` : `${sig(value)} Å`
  if (unit === 'mm') return value < 1 ? `${sig(value * 1000)} µm` : `${sig(value)} mm`
  return value < 1 ? `${sig(value * 1000)} nm` : `${sig(value)} µm`
}
