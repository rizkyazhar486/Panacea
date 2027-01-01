// The biological anchors of the MedStudy curriculum are a view of the biological concept graph, not a second hierarchy of it.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as G from '../../src/domains/biological-concept-graph/index.ts'
import { CANONICAL_MEDSTUDY_CURRICULUM_NODES } from '../../src/domains/medstudyhub/engine/medStudyCompetencyGraphEngine.ts'

const merged = G.mergeConceptSpecs([G.CARDIOVASCULAR_SPEC, G.NEUROMUSCULAR_SPEC, G.PULMONARY_SPEC, G.RENAL_NEPHRON_SPEC, G.SUBCELLULAR_ENERGETICS_AUTOPHAGY_SPEC, G.ORGAN_SYSTEMS_SPEC])
const built = G.buildConceptGraph(merged.spec)
const concepts = built.graph.nodes
const ANCHORS = Object.values(CANONICAL_MEDSTUDY_CURRICULUM_NODES).map((node) => ({ id: node.conceptId, ...node.biologicalAnchor }))

function anchorProblems({ id, uberonId, hgncGenes, conceptIds }) {
  const problems = conceptIds.filter((conceptId) => !concepts.has(conceptId)).map((conceptId) => `${id}: ${conceptId} is not in the parent graph`)
  const linked = conceptIds.map((conceptId) => concepts.get(conceptId)).filter(Boolean)
  if (!linked.some((concept) => concept.ontologyId === uberonId)) problems.push(`${id}: ${uberonId} has no linked concept`)
  for (const concept of linked) {
    const symbol = concept.scale === 'gene' ? concept.id.replace('pcg:gene_', '').toUpperCase() : null
    if (symbol && !hgncGenes.includes(symbol)) problems.push(`${id}: ${symbol} is not a gene of this anchor`)
  }
  return problems
}

test('every anchor names concepts of the parent graph, its own Uberon structure among them', () => {
  assert.ok(built.ok, JSON.stringify(built.issues))
  assert.equal(ANCHORS.length, 4)
  assert.deepEqual(ANCHORS.flatMap(anchorProblems), [])
})
test('a made-up concept, a missing structure and a foreign gene are each rejected', () => {
  const [anchor] = ANCHORS
  assert.match(anchorProblems({ ...anchor, conceptIds: ['pcg:left_ventricle', 'pcg:made_up'] })[0], /not in the parent graph/)
  assert.match(anchorProblems({ ...anchor, conceptIds: ['pcg:heart'] })[0], /has no linked concept/)
  assert.match(anchorProblems({ ...anchor, conceptIds: ['pcg:left_ventricle', 'pcg:gene_slc5a2'] })[0], /is not a gene of this anchor/)
})
test('genes of an anchor that the parent does not hold are listed here, so a new gap is a visible change', () => {
  const missing = [...new Set(ANCHORS.flatMap((anchor) => anchor.hgncGenes))].filter((symbol) => !concepts.has(`pcg:gene_${symbol.toLowerCase()}`))
  assert.deepEqual(missing.sort(), ['ACE', 'ACTC1', 'ADRB1', 'NPPA', 'NPPB', 'PLN', 'TNNI3', 'TNNT2', 'TTN'])
})
