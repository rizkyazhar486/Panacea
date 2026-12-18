// The body as a set of places you can walk between, the way the Human Atlas reference does it: the whole body,
// each body system, every structure that has a cited page, and the kidney's path below the organ. Each place has
// an address (?node=<id> on the atlas route), so a shared link, the browser's Back button and search all land
// on the same place. Pure: no I/O, no clock, no randomness.
//
// Nothing is invented here. A structure is a place only when it has a cited explanation
// (data/anatomyExplanations.ts) AND its mesh exists in the shipped atlas (scripts/uji/atlas-graph.mts checks the
// mesh table against src/lib/bodyIndex.gen.ts). Its system comes from the same rule a 3D pick uses
// (structureSystem.ts). A system without cited structures is a place with an honest empty list, not filler.

import { ANATOMY_EXPLANATIONS, type AnatomyExplanation } from '../../data/anatomyExplanations.ts'
import { BODY_SYSTEM_SOURCE_WAVE, type BodySystemId } from '../../data/bodySystems.ts'
import { systemsForStructure } from '../system-physiology/structureSystem.ts'
import { RENAL_PATH, type RenalStep, type RenalStepId } from '../scale/renalPath.ts'
import type { AtlasLayerId } from '../atlas-stage/stageLayers.ts'

export type AtlasNodeKind = 'body' | 'system' | 'structure' | 'scale'

export type AtlasNodeAction =
  | { kind: 'body' }
  | { kind: 'system'; system: BodySystemId }
  | { kind: 'structure'; mesh: string; layer: AtlasLayerId }
  | { kind: 'renal'; step: RenalStepId }

export interface AtlasNode {
  /** Address of the place: lower-case letters, digits and hyphens. */
  id: string
  kind: AtlasNodeKind
  title: string
  /** The small line above the title: the system, or the scale level. */
  eyebrow: string
  parent: string | null
  /** Systems the place belongs to; the first one is its home in the systems rail. */
  systems: readonly BodySystemId[]
  /** The cited page, for a structure. */
  explanation: AnatomyExplanation | null
  /** The kidney-path step, for a place below the organ. */
  step: RenalStep | null
  action: AtlasNodeAction
}

export const BODY_NODE_ID = 'body'
const SYSTEM_PREFIX = 'system-'
/** At most this many related places are listed beside a place, like the reference's eight. */
export const RELATED_LIMIT = 8

/**
 * The atlas mesh each cited structure opens on. Every name is checked against the shipped atlas index by
 * scripts/uji/atlas-graph.mts, so a place never points at a mesh that is not in the files.
 */
export const STRUCTURE_MESH: Readonly<Record<string, { mesh: string; layer: AtlasLayerId }>> = {
  liver: { mesh: 'Liver', layer: 'visceral' },
  'liver-segments': { mesh: 'Posterior segment of liver (I)', layer: 'visceral' },
  gallbladder: { mesh: 'Gallbladder', layer: 'visceral' },
  'bile-duct': { mesh: 'Bile duct', layer: 'visceral' },
  pancreas: { mesh: 'Pancreas', layer: 'visceral' },
  'pancreatic-ducts': { mesh: 'Pancreatic duct', layer: 'visceral' },
  stomach: { mesh: 'Stomach', layer: 'visceral' },
  oesophagus: { mesh: 'Oesophagus', layer: 'visceral' },
  duodenum: { mesh: 'Duodenum', layer: 'visceral' },
  jejunum: { mesh: 'Jejunum', layer: 'visceral' },
  colon: { mesh: 'Ascending colon', layer: 'visceral' },
  'sigmoid-colon': { mesh: 'Sigmoid colon', layer: 'visceral' },
  'taeniae-coli': { mesh: 'Free taenia', layer: 'visceral' },
  appendix: { mesh: 'Vermiform appendix', layer: 'visceral' },
  'peritoneal-folds': { mesh: 'Greater omentum', layer: 'visceral' },
  kidney: { mesh: 'Kidney.l', layer: 'visceral' },
  ureter: { mesh: 'Ureter.l', layer: 'visceral' },
  'urinary-bladder': { mesh: 'Urinary bladder', layer: 'visceral' },
  urethra: { mesh: 'Urethra', layer: 'visceral' },
  'suprarenal-gland': { mesh: 'Suprarenal gland.l', layer: 'visceral' },
  prostate: { mesh: 'Prostate', layer: 'visceral' },
  'seminal-gland': { mesh: 'Seminal gland.l', layer: 'visceral' },
  'sperm-ducts': { mesh: 'Ductus deferens.l', layer: 'visceral' },
  testis: { mesh: 'Testis.l', layer: 'visceral' },
  penis: { mesh: 'Corpus cavernosum of penis', layer: 'visceral' },
  trachea: { mesh: 'Trachea', layer: 'visceral' },
  'main-lobar-bronchi': { mesh: 'Left main bronchus', layer: 'visceral' },
  'segmental-bronchi': { mesh: 'Apical segmental bronchus of right lung (BI)', layer: 'visceral' },
  'lung-lobes': { mesh: 'Superior lobe of right lung', layer: 'visceral' },
  pleura: { mesh: 'Pleura', layer: 'visceral' },
  thyroid: { mesh: 'Thyroid gland', layer: 'visceral' },
  parathyroid: { mesh: 'Superior parathyroid gland.l', layer: 'visceral' },
  pituitary: { mesh: 'Adenohypophysis', layer: 'visceral' },
  pineal: { mesh: 'Pineal gland', layer: 'visceral' },
  tongue: { mesh: 'Tongue', layer: 'visceral' },
  'salivary-glands': { mesh: 'Parotid gland.l', layer: 'visceral' },
  pharynx: { mesh: 'Nasopharynx', layer: 'visceral' },
  epiglottis: { mesh: 'Epiglottis', layer: 'visceral' },
  'soft-palate': { mesh: 'Soft palate', layer: 'visceral' },
  gingiva: { mesh: 'Gingiva', layer: 'visceral' },
  'nasal-mucosa': { mesh: 'Mucosa of nasal cavity', layer: 'visceral' },
}

/** Kidney-path steps below the organ, with the address each one gets. */
const RENAL_BELOW_ORGAN: Readonly<Partial<Record<RenalStepId, string>>> = {
  'korteks-nefron': 'kidney-cortex-nephron',
  jaringan: 'kidney-tissue',
  sel: 'kidney-cell',
  organel: 'kidney-organelle',
  molekul: 'kidney-molecule',
}

const SCALE_EYEBROW: Readonly<Partial<Record<RenalStepId, string>>> = {
  'korteks-nefron': 'Kidney · Region',
  jaringan: 'Kidney · Tissue',
  sel: 'Kidney · Cell',
  organel: 'Kidney · Organelle',
  molekul: 'Kidney · Molecule',
}

export const systemNodeId = (system: BodySystemId) => `${SYSTEM_PREFIX}${system}`

const SYSTEM_LABEL = new Map<BodySystemId, string>(BODY_SYSTEM_SOURCE_WAVE.map((s) => [s.id, s.label]))

export interface AtlasGraph {
  nodes: ReadonlyMap<string, AtlasNode>
  /** Body, then systems in atlas order, then structures, then the scale steps: the order search and lists use. */
  order: readonly string[]
  /** Explanations whose mesh is missing from STRUCTURE_MESH or whose system cannot be read; a test requires none. */
  dropped: readonly string[]
}

function build(): AtlasGraph {
  const nodes = new Map<string, AtlasNode>()
  const order: string[] = []
  const dropped: string[] = []
  const add = (node: AtlasNode) => { nodes.set(node.id, node); order.push(node.id) }

  add({ id: BODY_NODE_ID, kind: 'body', title: 'Human body', eyebrow: 'Whole body', parent: null, systems: [], explanation: null, step: null, action: { kind: 'body' } })
  for (const system of BODY_SYSTEM_SOURCE_WAVE) {
    add({ id: systemNodeId(system.id), kind: 'system', title: `${system.label} system`, eyebrow: 'Body system', parent: BODY_NODE_ID, systems: [system.id], explanation: null, step: null, action: { kind: 'system', system: system.id } })
  }
  for (const explanation of ANATOMY_EXPLANATIONS) {
    const target = STRUCTURE_MESH[explanation.id]
    const read = target ? systemsForStructure(target.mesh, target.layer) : null
    if (!target || !read?.ok || read.systems.length === 0) { dropped.push(explanation.id); continue }
    const home = read.systems[0]!
    add({
      id: explanation.id, kind: 'structure', title: explanation.title, eyebrow: SYSTEM_LABEL.get(home) ?? home,
      parent: systemNodeId(home), systems: read.systems, explanation, step: null,
      action: { kind: 'structure', mesh: target.mesh, layer: target.layer },
    })
  }
  let parent = 'kidney'
  for (const step of RENAL_PATH) {
    const id = RENAL_BELOW_ORGAN[step.id]
    if (!id) continue
    add({ id, kind: 'scale', title: step.label, eyebrow: SCALE_EYEBROW[step.id] ?? 'Kidney', parent, systems: ['urinary'], explanation: null, step, action: { kind: 'renal', step: step.id } })
    parent = id
  }
  return { nodes, order, dropped }
}

let cached: AtlasGraph | null = null
/** The graph, built once from the static data. */
export function atlasGraph(): AtlasGraph {
  cached ??= build()
  return cached
}

const ID_SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The place an address names, or the whole body for anything unknown or malformed. */
export function resolveNode(raw: unknown, graph: AtlasGraph = atlasGraph()): AtlasNode {
  const id = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  const found = ID_SHAPE.test(id) ? graph.nodes.get(id) : undefined
  return found ?? graph.nodes.get(BODY_NODE_ID)!
}

/** Children of a place in graph order: systems under the body, structures under a system, the next scale step. */
export function childrenOf(id: string, graph: AtlasGraph = atlasGraph()): AtlasNode[] {
  const node = graph.nodes.get(id)
  if (!node) return []
  return graph.order
    .map((other) => graph.nodes.get(other)!)
    .filter((other) => other.id !== id && (other.parent === id || (node.kind === 'system' && other.kind === 'structure' && other.systems.includes(node.systems[0]!))))
}

/**
 * What the side list shows: the children first, then siblings, capped at RELATED_LIMIT. `more` counts what was
 * left out, so the list can say so instead of pretending to be complete.
 */
export function relatedTo(id: string, graph: AtlasGraph = atlasGraph()): { items: AtlasNode[]; more: number } {
  const node = graph.nodes.get(id)
  if (!node) return { items: [], more: 0 }
  const seen = new Set<string>([id])
  const pool: AtlasNode[] = []
  const push = (list: AtlasNode[]) => { for (const n of list) if (!seen.has(n.id)) { seen.add(n.id); pool.push(n) } }
  push(childrenOf(id, graph))
  if (node.parent) push(childrenOf(node.parent, graph))
  return { items: pool.slice(0, RELATED_LIMIT), more: Math.max(0, pool.length - RELATED_LIMIT) }
}

/** The one place the Key facts card points on to: the first child, else the next sibling, else none. */
export function nextAfter(id: string, graph: AtlasGraph = atlasGraph()): AtlasNode | null {
  const kids = childrenOf(id, graph)
  if (kids.length > 0) return kids[0]!
  const node = graph.nodes.get(id)
  if (!node?.parent) return null
  const siblings = childrenOf(node.parent, graph)
  const at = siblings.findIndex((s) => s.id === id)
  return at >= 0 && at + 1 < siblings.length ? siblings[at + 1]! : null
}

/** Places from the body down to this one, for the trail and for Back. */
export function trailTo(id: string, graph: AtlasGraph = atlasGraph()): AtlasNode[] {
  const trail: AtlasNode[] = []
  let at: AtlasNode | undefined = graph.nodes.get(id)
  while (at && trail.length < 16) { trail.unshift(at); at = at.parent ? graph.nodes.get(at.parent) : undefined }
  return trail
}

/** Places whose title or system matches every word of the query, title matches first. */
export function searchNodes(query: string, limit = 8, graph: AtlasGraph = atlasGraph()): AtlasNode[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const scored: { node: AtlasNode; score: number; rank: number }[] = []
  graph.order.forEach((id, rank) => {
    const node = graph.nodes.get(id)!
    const title = node.title.toLowerCase()
    const hay = `${title} ${node.eyebrow.toLowerCase()} ${node.explanation?.names.join(' ').toLowerCase() ?? ''}`
    if (!words.every((w) => hay.includes(w))) return
    const score = title.startsWith(words[0]!) ? 0 : words.every((w) => title.includes(w)) ? 1 : 2
    scored.push({ node, score, rank })
  })
  return scored.sort((a, b) => a.score - b.score || a.rank - b.rank).slice(0, limit).map((s) => s.node)
}

/** The first `count` sentences of a paragraph, for the short facts card; the full text stays one tap away. */
export function leadSentences(paragraph: string, count = 2): string {
  const parts = paragraph.match(/[^.!?]+[.!?]+(?:\s|$)/g)
  if (!parts) return paragraph.trim()
  return parts.slice(0, count).join('').trim()
}
