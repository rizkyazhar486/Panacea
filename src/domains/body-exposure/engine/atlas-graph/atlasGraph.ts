// The body as a set of places you can walk between, the way the Human Atlas reference does it: the whole body,
// each body system, every structure that has a cited page, and the kidney's path below the organ. Each place has
// an address (?node=<id> on the atlas route), so a shared link, the browser's Back button and search all land
// on the same place. Pure: no I/O, no clock, no randomness.
//
// Nothing is invented here. A structure is a place only when it has a cited explanation (ALL_EXPLANATIONS in
// data/anatomyExplanations.ts: organs and skeleton) AND its mesh exists in the shipped atlas
// (scripts/uji/atlas-graph.mts checks the mesh table against src/lib/bodyIndex.gen.ts). Its system comes from the
// same rule a 3D pick uses (structureSystem.ts). A system without cited structures is a place with an honest empty
// list, not filler.

import { ALL_EXPLANATIONS, explanationFor, type AnatomyExplanation } from '../../data/anatomyExplanations.ts'
import { BODY_SYSTEM_SOURCE_WAVE, type BodySystemId } from '../../data/bodySystems.ts'
import { systemsForStructure } from '../system-physiology/structureSystem.ts'
import { RENAL_PATH, type RenalStep, type RenalStepId } from '../scale/renalPath.ts'
import type { AtlasLayerId } from '../atlas-stage/stageLayers.ts'

export type AtlasNodeKind = 'body' | 'system' | 'organ' | 'structure' | 'scale'

export type AtlasNodeAction =
  | { kind: 'body' }
  | { kind: 'system'; system: BodySystemId }
  | { kind: 'structure'; mesh: string; layer: AtlasLayerId }
  /** An organ group with no single mesh in the shipped model: open its system's depth instead. */
  | { kind: 'absent'; system: BodySystemId; layer: AtlasLayerId }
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
  /** For an organ group without a cited page: what the shipped atlas holds for it. */
  organ: { layer: AtlasLayerId; parts: number } | null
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
  heart: { mesh: 'Left ventricle', layer: 'cardiovascular' },
  aorta: { mesh: 'Ascending aorta', layer: 'cardiovascular' },
  'coronary-arteries': { mesh: 'Right coronary artery', layer: 'cardiovascular' },
  'pulmonary-arteries': { mesh: 'Pulmonary trunk', layer: 'cardiovascular' },
  'cerebral-cortex': { mesh: 'Precentral gyrus.l', layer: 'nervous' },
  thalamus: { mesh: 'Thalamus.l', layer: 'nervous' },
  brainstem: { mesh: 'Pons.l', layer: 'nervous' },
  cerebellum: { mesh: 'Biventral lobule.l', layer: 'nervous' },
  'spinal-cord': { mesh: 'White matter of spinal cord', layer: 'nervous' },
  spleen: { mesh: 'Spleen', layer: 'lymphoid' },
  thymus: { mesh: 'Left lobe of thymus', layer: 'lymphoid' },
  'lymph-nodes': { mesh: 'Anterior axillary nodes.l', layer: 'lymphoid' },
  eyeball: { mesh: 'Anterior segment of eyeball.l', layer: 'nervous' },
  'inner-ear': { mesh: 'Cochlea.l', layer: 'nervous' },
  // Wave 2: the skeleton (data/skeletalExplanations.ts), one representative mesh per page.
  'frontal-bone': { mesh: 'Frontal bone', layer: 'skeletal' },
  'parietal-bone': { mesh: 'Parietal bone.l', layer: 'skeletal' },
  'occipital-bone': { mesh: 'Occipital bone', layer: 'skeletal' },
  'temporal-bone': { mesh: 'Temporal bone.l', layer: 'skeletal' },
  'sphenoid-bone': { mesh: 'Sphenoid bone', layer: 'skeletal' },
  'ethmoid-bone': { mesh: 'Ethmoid bone', layer: 'skeletal' },
  'paranasal-sinuses': { mesh: 'Sinus of frontal bone', layer: 'skeletal' },
  'zygomatic-bone': { mesh: 'Zygomatic bone.l', layer: 'skeletal' },
  maxilla: { mesh: 'Maxilla.l', layer: 'skeletal' },
  mandible: { mesh: 'Mandible', layer: 'skeletal' },
  'small-facial-bones': { mesh: 'Lacrimal bone.l', layer: 'skeletal' },
  'inferior-concha': { mesh: 'Inferior nasal concha bone.l', layer: 'skeletal' },
  'nose-skeleton': { mesh: 'Nasal bone.l', layer: 'skeletal' },
  hyoid: { mesh: 'Hyoid bone', layer: 'skeletal' },
  ossicles: { mesh: 'Malleus.l', layer: 'skeletal' },
  'larynx-cartilages': { mesh: 'Thyroid cartilage', layer: 'skeletal' },
  teeth: { mesh: 'Upper medial incisor.l', layer: 'skeletal' },
  atlas: { mesh: 'Atlas (C1)', layer: 'skeletal' },
  axis: { mesh: 'Axis (C2)', layer: 'skeletal' },
  'cervical-vertebrae': { mesh: 'Vertebra C3', layer: 'skeletal' },
  'thoracic-vertebrae': { mesh: 'Vertebra T1', layer: 'skeletal' },
  'lumbar-vertebrae': { mesh: 'Vertebra L1', layer: 'skeletal' },
  sacrum: { mesh: 'Sacrum', layer: 'skeletal' },
  coccyx: { mesh: 'Coccyx', layer: 'skeletal' },
  sternum: { mesh: 'Body of sternum', layer: 'skeletal' },
  ribs: { mesh: 'First rib.l', layer: 'skeletal' },
  'costal-cartilages': { mesh: 'Costal cartilage of first rib.l', layer: 'skeletal' },
  clavicle: { mesh: 'Clavicle.l', layer: 'skeletal' },
  scapula: { mesh: 'Scapula.l', layer: 'skeletal' },
  humerus: { mesh: 'Humerus.l', layer: 'skeletal' },
  radius: { mesh: 'Radius.l', layer: 'skeletal' },
  ulna: { mesh: 'Ulna.l', layer: 'skeletal' },
  'carpal-bones': { mesh: 'Scaphoid bone.l', layer: 'skeletal' },
  metacarpals: { mesh: 'First metacarpal bone.l', layer: 'skeletal' },
  'hand-phalanges': { mesh: 'Proximal phalanx of first finger of hand.l', layer: 'skeletal' },
  'hip-bone': { mesh: 'Hip bone.l', layer: 'skeletal' },
  femur: { mesh: 'Femur.l', layer: 'skeletal' },
  patella: { mesh: 'Patella.l', layer: 'skeletal' },
  tibia: { mesh: 'Tibia.l', layer: 'skeletal' },
  fibula: { mesh: 'Fibula.l', layer: 'skeletal' },
  talus: { mesh: 'Talus.l', layer: 'skeletal' },
  calcaneus: { mesh: 'Calcaneus.l', layer: 'skeletal' },
  midfoot: { mesh: 'Navicular bone.l', layer: 'skeletal' },
  metatarsals: { mesh: 'First metatarsal bone.l', layer: 'skeletal' },
  'foot-phalanges': { mesh: 'Proximal phalanx of first finger of foot.l', layer: 'skeletal' },
}

/**
 * Every organ group of every body system (data/bodySystems.ts targets) gets a place, opened on one representative
 * mesh. `parts` is how many named meshes in the target's file contain one of its hints; scripts/uji/atlas-graph.mts
 * recomputes both from the shipped index. A null mesh means the shipped model has
 * none (the atlas body is male, so the female organs are absent) and the place says so.
 */
export const TARGET_MESH: Readonly<Record<string, { mesh: string | null; parts: number }>> = {
  'cardiovascular/heart': { mesh: 'Left ventricle', parts: 11 },
  'cardiovascular/aorta': { mesh: 'Ascending aorta', parts: 3 },
  'cardiovascular/vena-cava': { mesh: 'Superior vena cava', parts: 3 },
  'cardiovascular/pulmonary-vessels': { mesh: 'Pulmonary trunk', parts: 6 },
  'cardiovascular/coronary': { mesh: 'Right coronary artery', parts: 7 },
  'cardiovascular/heart-valves': { mesh: 'Inferior leaflet of right atrioventricular valve', parts: 13 },
  'cardiovascular/head-neck-vessels': { mesh: 'Right common carotid artery', parts: 30 },
  'cardiovascular/renal-vessels': { mesh: 'Left renal vein', parts: 14 },
  'cardiovascular/splanchnic-vessels': { mesh: 'Superior mesenteric artery', parts: 5 },
  'cardiovascular/limb-vessels': { mesh: 'Right subclavian artery', parts: 50 },
  'nervous/brain': { mesh: 'Corpus callosum', parts: 77 },
  'nervous/cerebral-cortex': { mesh: 'Superior frontal gyrus.l', parts: 56 },
  'nervous/limbic': { mesh: 'Hippocampus.l', parts: 7 },
  'nervous/basal-ganglia': { mesh: 'Caudate nucleus.l', parts: 10 },
  'nervous/diencephalon': { mesh: 'Thalamus.l', parts: 7 },
  'nervous/brainstem': { mesh: 'Pons.l', parts: 10 },
  'nervous/cerebellum': { mesh: 'Biventral lobule.l', parts: 25 },
  'nervous/ventricles': { mesh: 'Lateral ventricle.l', parts: 7 },
  'nervous/spinal-cord': { mesh: 'White matter of spinal cord', parts: 5 },
  'nervous/cranial-nerves': { mesh: 'Vagus nerve (X).l', parts: 22 },
  'nervous/autonomic': { mesh: 'Sympathetic trunk.l', parts: 10 },
  'nervous/brachial-plexus': { mesh: 'Roots of brachial plexus.l', parts: 22 },
  'nervous/peripheral-nerves': { mesh: 'Sciatic nerve.l', parts: 240 },
  'respiratory/trachea': { mesh: 'Trachea', parts: 1 },
  'respiratory/bronchi': { mesh: 'Right main bronchus', parts: 28 },
  'respiratory/upper-airway': { mesh: 'Mucosa of nasal cavity', parts: 2 },
  'respiratory/lungs': { mesh: 'Superior lobe of left lung', parts: 25 },
  'respiratory/pleura': { mesh: 'Pleura', parts: 1 },
  'respiratory/diaphragm': { mesh: 'Diaphragm', parts: 1 },
  'digestive/esophagus': { mesh: 'Oesophagus', parts: 1 },
  'digestive/stomach': { mesh: 'Stomach', parts: 2 },
  'digestive/small-bowel': { mesh: 'Jejunum', parts: 2 },
  'digestive/colon': { mesh: 'Descending colon', parts: 8 },
  'digestive/appendix': { mesh: 'Vermiform appendix', parts: 2 },
  'digestive/hepatobiliary': { mesh: 'Liver', parts: 11 },
  'digestive/pancreas': { mesh: 'Pancreas', parts: 3 },
  'digestive/salivary-glands': { mesh: 'Parotid gland.l', parts: 12 },
  'digestive/gingiva': { mesh: 'Gingiva', parts: 1 },
  'digestive/omentum': { mesh: 'Greater omentum', parts: 2 },
  'urinary/kidneys': { mesh: 'Kidney.l', parts: 2 },
  'urinary/renal-pelvis': { mesh: 'Renal pelvis.l', parts: 2 },
  'urinary/ureters': { mesh: 'Ureter.l', parts: 2 },
  'urinary/bladder': { mesh: 'Urinary bladder', parts: 2 },
  'urinary/urethra': { mesh: 'Urethra', parts: 1 },
  'endocrine/thyroid': { mesh: 'Thyroid gland', parts: 5 },
  'endocrine/parathyroid': { mesh: 'Superior parathyroid gland.l', parts: 4 },
  'endocrine/adrenal': { mesh: 'Suprarenal gland.l', parts: 2 },
  'endocrine/pituitary': { mesh: 'Adenohypophysis', parts: 2 },
  'endocrine/pineal': { mesh: 'Pineal gland', parts: 1 },
  'endocrine/pancreas': { mesh: 'Pancreas', parts: 1 },
  'reproductive/uterus': { mesh: null, parts: 0 },
  'reproductive/ovary': { mesh: null, parts: 0 },
  'reproductive/vagina': { mesh: null, parts: 0 },
  'reproductive/penis': { mesh: 'Glans penis', parts: 3 },
  'reproductive/erectile-tissue': { mesh: 'Corpus cavernosum of penis', parts: 2 },
  'reproductive/testis': { mesh: 'Testis.l', parts: 2 },
  'reproductive/epididymis': { mesh: 'Epididymis.l', parts: 2 },
  'reproductive/deferent-duct': { mesh: 'Ductus deferens.l', parts: 2 },
  'reproductive/ejaculatory-duct': { mesh: 'Ejaculatory duct.l', parts: 2 },
  'reproductive/seminal-vesicle': { mesh: 'Seminal gland.l', parts: 2 },
  'reproductive/prostate': { mesh: 'Prostate', parts: 1 },
  'lymphatic-immune/spleen': { mesh: 'Spleen', parts: 1 },
  'lymphatic-immune/thymus': { mesh: 'Left lobe of thymus', parts: 2 },
  'lymphatic-immune/lymph-nodes': { mesh: 'Anterior axillary nodes.l', parts: 158 },
  'lymphatic-immune/tonsils': { mesh: 'Palatine tonsil.l', parts: 2 },
  'musculoskeletal/skeleton': { mesh: 'Body of sternum', parts: 70 },
  'musculoskeletal/skull': { mesh: 'Frontal bone', parts: 7 },
  'musculoskeletal/muscles': { mesh: 'Rectus abdominis muscle.l', parts: 303 },
  'musculoskeletal/shoulder': { mesh: 'Scapula.l', parts: 6 },
  'musculoskeletal/hip': { mesh: 'Hip bone.l', parts: 2 },
  'musculoskeletal/knee': { mesh: 'Patella.l', parts: 6 },
  'sensory-ent/eye-globe': { mesh: 'Anterior segment of eyeball.l', parts: 20 },
  'sensory-ent/optic-nerve': { mesh: 'Optic nerve (II).l', parts: 2 },
  'sensory-ent/ocular-motor': { mesh: 'Superior oblique muscle.l', parts: 14 },
  'sensory-ent/ear': { mesh: 'Cochlea.l', parts: 14 },
  'sensory-ent/tongue': { mesh: 'Tongue', parts: 1 },
  'sensory-ent/pharynx': { mesh: 'Soft palate', parts: 5 },
  'integumentary-surface/surface': { mesh: 'Angle of mouth.l', parts: 8 },
}

/**
 * Organ groups that are a region of many bones. Their representative mesh is one bone with a page of its own, and
 * that page describes the bone, not the region, so the group keeps its own place and address beside it.
 */
const REGION_GROUPS: ReadonlySet<string> = new Set([
  'musculoskeletal/skeleton', 'musculoskeletal/skull', 'musculoskeletal/shoulder', 'musculoskeletal/hip', 'musculoskeletal/knee',
])

/** Kidney-path steps below the organ, with the address each one gets. */
const RENAL_BELOW_ORGAN: Readonly<Partial<Record<RenalStepId, string>>> = {
  korteks: 'kidney-cortex',
  nefron: 'kidney-nephron',
  jaringan: 'kidney-tissue',
  sel: 'kidney-cell',
  organel: 'kidney-organelle',
  molekul: 'kidney-molecule',
}

const SCALE_EYEBROW: Readonly<Partial<Record<RenalStepId, string>>> = {
  korteks: 'Kidney · Region',
  nefron: 'Kidney · Functional unit',
  jaringan: 'Kidney · Tissue',
  sel: 'Kidney · Cell',
  organel: 'Kidney · Organelle',
  molekul: 'Kidney · Molecule',
}

export const systemNodeId = (system: BodySystemId) => `${SYSTEM_PREFIX}${system}`

const SYSTEM_LABEL = new Map<BodySystemId, string>(BODY_SYSTEM_SOURCE_WAVE.map((s) => [s.id, s.label]))

export interface AtlasGraph {
  nodes: ReadonlyMap<string, AtlasNode>
  /** Body, systems, organ groups, cited structures, then the scale steps: the order search and lists use. */
  order: readonly string[]
  /** Explanations whose mesh is missing from STRUCTURE_MESH or whose system cannot be read; a test requires none. */
  dropped: readonly string[]
}

function build(): AtlasGraph {
  const nodes = new Map<string, AtlasNode>()
  const order: string[] = []
  const dropped: string[] = []
  const add = (node: AtlasNode) => { nodes.set(node.id, node); order.push(node.id) }

  add({ id: BODY_NODE_ID, kind: 'body', title: 'Human body', eyebrow: 'Whole body', parent: null, systems: [], explanation: null, step: null, organ: null, action: { kind: 'body' } })
  for (const system of BODY_SYSTEM_SOURCE_WAVE) {
    add({ id: systemNodeId(system.id), kind: 'system', title: `${system.label} system`, eyebrow: 'Body system', parent: BODY_NODE_ID, systems: [system.id], explanation: null, step: null, organ: null, action: { kind: 'system', system: system.id } })
  }
  const explained = new Set(ALL_EXPLANATIONS.filter((x) => STRUCTURE_MESH[x.id]).map((x) => x.id))
  for (const system of BODY_SYSTEM_SOURCE_WAVE) {
    for (const target of system.targets) {
      const entry = TARGET_MESH[`${system.id}/${target.id}`]
      const layer = target.file.replace(/\.glb$/, '') as AtlasLayerId
      if (!entry) { dropped.push(`${system.id}/${target.id}`); continue }
      // A target whose mesh has a cited page is that page; it is not listed twice. A region of many bones is not.
      const page = entry.mesh && !REGION_GROUPS.has(`${system.id}/${target.id}`) ? explanationFor(entry.mesh) : undefined
      if (page && explained.has(page.id)) continue
      const id = nodes.has(target.id) || explained.has(target.id) ? `${system.id}-${target.id}` : target.id
      add({
        id, kind: 'organ', title: target.label, eyebrow: system.label, parent: systemNodeId(system.id), systems: [system.id],
        explanation: null, step: null, organ: { layer, parts: entry.parts },
        action: entry.mesh ? { kind: 'structure', mesh: entry.mesh, layer } : { kind: 'absent', system: system.id, layer },
      })
    }
  }
  for (const explanation of ALL_EXPLANATIONS) {
    const target = STRUCTURE_MESH[explanation.id]
    const read = target ? systemsForStructure(target.mesh, target.layer) : null
    if (!target || !read?.ok || read.systems.length === 0) { dropped.push(explanation.id); continue }
    const home = read.systems[0]!
    add({
      id: explanation.id, kind: 'structure', title: explanation.title, eyebrow: SYSTEM_LABEL.get(home) ?? home,
      parent: systemNodeId(home), systems: read.systems, explanation, step: null, organ: null,
      action: { kind: 'structure', mesh: target.mesh, layer: target.layer },
    })
  }
  let parent = 'kidney'
  for (const step of RENAL_PATH) {
    const id = RENAL_BELOW_ORGAN[step.id]
    if (!id) continue
    add({ id, kind: 'scale', title: step.label, eyebrow: SCALE_EYEBROW[step.id] ?? 'Kidney', parent, systems: ['urinary'], explanation: null, step, organ: null, action: { kind: 'renal', step: step.id } })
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

/** Addresses shared before a place was split or renamed; they open the place that took over. */
const FORMER_ID: Readonly<Record<string, string>> = { 'kidney-cortex-nephron': 'kidney-cortex' }

const ID_SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The place an address names, or the whole body for anything unknown or malformed. */
export function resolveNode(raw: unknown, graph: AtlasGraph = atlasGraph()): AtlasNode {
  const id = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  const found = ID_SHAPE.test(id) ? graph.nodes.get(FORMER_ID[id] ?? id) : undefined
  return found ?? graph.nodes.get(BODY_NODE_ID)!
}

/** Children of a place in graph order: systems under the body, structures under a system, the next scale step. */
export function childrenOf(id: string, graph: AtlasGraph = atlasGraph()): AtlasNode[] {
  const node = graph.nodes.get(id)
  if (!node) return []
  return graph.order
    .map((other) => graph.nodes.get(other)!)
    .filter((other) => other.id !== id && (other.parent === id || (node.kind === 'system' && (other.kind === 'structure' || other.kind === 'organ') && other.systems.includes(node.systems[0]!))))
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
