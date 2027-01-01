// The biology behind the 20 canonical edges, and behind the 3D meshes that lead to them, is a view of the biological concept graph.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as G from '../../src/domains/biological-concept-graph/index.ts'
import { CANONICAL_MULTISCALE_KNOWLEDGE_GRAPH_EDGES as EDGES, KNOWLEDGE_GRAPH_NODE_CONCEPT_IDS as NODE_CONCEPTS } from '../../src/domains/one-os/omnicausalisRecursiveDiscoveryAndKnowledgeGraphEngine.ts'
import { MESH_TO_ONTOLOGY_MAP } from '../../src/engines/reality-view/anatomyOntologyRegistry.ts'

const merged = G.mergeConceptSpecs([G.CARDIOVASCULAR_SPEC, G.NEUROMUSCULAR_SPEC, G.PULMONARY_SPEC, G.RENAL_NEPHRON_SPEC, G.SUBCELLULAR_ENERGETICS_AUTOPHAGY_SPEC, G.ORGAN_SYSTEMS_SPEC])
const built = G.buildConceptGraph(merged.spec)
const concepts = built.graph.nodes
const NODES = new Set(EDGES.flatMap((edge) => [edge.sourceNodeId, edge.targetNodeId]))
const MESHES = [...MESH_TO_ONTOLOGY_MAP.values()]
const BIOLOGY = /^(FMA|CL|UNIPROT|HGNC|PATHWAY|HORMONE|RECEPTOR|ENZYME|PHYSIOLOGY):/

function nodeProblems(nodes, links) {
  const problems = []
  for (const [node, conceptId] of Object.entries(links)) {
    const concept = concepts.get(conceptId)
    if (!nodes.has(node)) problems.push(`${node}: no edge uses it`)
    if (!concept) problems.push(`${node}: ${conceptId} is not in the parent graph`)
    const cell = node.match(/^CL:\d+/)?.[0]
    if (concept && cell && cell !== concept.ontologyId) problems.push(`${node}: is not the ontology id of ${conceptId}`)
  }
  return problems
}

test('every linked node is used by an edge and stands for a concept of the parent graph', () => {
  assert.ok(built.ok, JSON.stringify(built.issues))
  assert.deepEqual(nodeProblems(NODES, NODE_CONCEPTS), [])
  assert.match(nodeProblems(NODES, { 'FMA:7088_HEART': 'pcg:made_up' })[0], /not in the parent graph/)
  assert.match(nodeProblems(NODES, { 'CL:0000746_CARDIOMYOCYTE': 'pcg:heart' })[0], /is not the ontology id/)
  assert.match(nodeProblems(NODES, { 'FMA:6219_VAGUS_NERVE_CN_X': 'pcg:vagus_nerve' })[0], /no edge uses it/)
})
test('a biological node without a concept is listed here, so a new gap is a visible change', () => {
  assert.deepEqual([...NODES].filter((node) => BIOLOGY.test(node) && !(node in NODE_CONCEPTS)).sort(), [
    'ENZYME:CYP2C19_HEPATOCYTE', 'FMA:9839_MIDDLE_MEDIASTINUM', 'HORMONE:ANGIOTENSIN_II', 'PATHWAY:ULK1_AUTOPHAGY_INITIATION',
    'PHYSIOLOGY:ARTERIAL_OXYGEN_CONTENT_CAO2', 'RECEPTOR:AT1R_VASCULAR_SMOOTH_MUSCLE', 'UNIPROT:O60260_PARKIN', 'UNIPROT:Q9BXM7_PINK1',
  ])
})
test('a mesh is linked only to the whole structure it shows; parts, regions and gaps stay unlinked and listed', () => {
  for (const mesh of MESHES) if (mesh.conceptId) assert.ok(concepts.has(mesh.conceptId), `${mesh.meshId}: ${mesh.conceptId}`)
  assert.deepEqual(MESHES.filter((mesh) => mesh.conceptId === null).map((mesh) => mesh.meshId), [
    'Right ventricle', 'Ascending aorta', 'Trachea', 'Inferior lobe of left lung', 'Inferior lobe of right lung', 'Diaphragm',
    'White matter of telencephalon.l', 'White matter of spinal cord', 'Cochlea.l', 'External abdominal oblique muscle.l', 'Rectus abdominis muscle.l',
    'Femur.l', 'Body of sternum', 'Adenohypophysis', 'Left lobe of thymus', 'Umbilical region.l', 'Zygomatic region.l', 'Prostate', 'Testis.l', 'Mammary region.l',
  ])
})
test('ten meshes carry the FMA id that Uberon gives for that structure, not for the whole organ or another one', () => {
  const expected = {
    'Inferior lobe of left lung': 'FMA:7371', // UBERON:0008953; was the lung
    'Inferior lobe of right lung': 'FMA:7337', // UBERON:0002171; was the upper lobe of the left lung
    'White matter of telencephalon.l': 'FMA:83930', // UBERON:0011299; was the brain
    'Vagus nerve (X).l': 'FMA:5731', // UBERON:0001759; the former id is not the vagus nerve in Uberon
    'White matter of spinal cord': 'FMA:83945', // UBERON:0002318; was the spinal cord
    'Cochlea.l': 'FMA:60201', // UBERON:0001844; was the ear
    'Body of sternum': 'FMA:7487', // UBERON:0006820; was the sternum
    'Suprarenal gland.l': 'FMA:15630', // UBERON:0001234 left adrenal gland; was the adrenal medulla
    'Left lobe of thymus': 'FMA:71195', // UBERON:0005457; was the thymus
    'Testis.l': 'FMA:7212', // UBERON:0004533 left testis; was the left ovary
  }
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((id) => [id, MESH_TO_ONTOLOGY_MAP.get(id).canonicalOntologyId])), expected)
})
