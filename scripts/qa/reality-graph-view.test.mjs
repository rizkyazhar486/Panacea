// The biology of the multiscale reality graph is a view of the biological concept graph, not a second list of it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as G from '../../src/domains/biological-concept-graph/index.ts'
import { BIOLOGICAL_SCALE_ORDER, MULTISCALE_CAUSAL_EDGES, MULTISCALE_ENTITY_REGISTRY, PARENT_SCALE } from '../../src/engines/reality-view/multiscaleRealityGraph.ts'

const merged = G.mergeConceptSpecs([G.CARDIOVASCULAR_SPEC, G.NEUROMUSCULAR_SPEC, G.PULMONARY_SPEC, G.RENAL_NEPHRON_SPEC, G.SUBCELLULAR_ENERGETICS_AUTOPHAGY_SPEC, G.ORGAN_SYSTEMS_SPEC])
const built = G.buildConceptGraph(merged.spec)
const concepts = built.graph.nodes
const LINKED = MULTISCALE_ENTITY_REGISTRY.filter((entity) => entity.conceptId !== null)

function viewProblems(entities) {
  const problems = []
  const seen = new Set()
  for (const { id, conceptId, scale, canonicalIdentifier } of entities) {
    if (conceptId === null) {
      if (PARENT_SCALE[scale] !== null) problems.push(`${id}: biology without a concept of the parent graph`)
      continue
    }
    const concept = concepts.get(conceptId)
    if (!concept) { problems.push(`${id}: ${conceptId} is not in the parent graph`); continue }
    if (seen.has(conceptId)) problems.push(`${id}: ${conceptId} already has an entity`)
    seen.add(conceptId)
    if (concept.scale !== PARENT_SCALE[scale]) problems.push(`${id}: ${scale} does not match the parent scale ${concept.scale}`)
    if (/^(UBERON|CL|GO):/.test(canonicalIdentifier) && canonicalIdentifier !== concept.ontologyId) problems.push(`${id}: ${canonicalIdentifier} is not the ontology id of ${conceptId}`)
  }
  return problems
}

test('every biological entity stands for one concept of the parent graph, at the same scale and with the same ontology id', () => {
  assert.ok(built.ok, JSON.stringify(built.issues))
  assert.deepEqual(viewProblems(MULTISCALE_ENTITY_REGISTRY), [])
  assert.equal(LINKED.length, 16)
})
test('only exposures, drugs and diseases stay outside the parent graph', () => {
  assert.deepEqual(MULTISCALE_ENTITY_REGISTRY.filter((entity) => entity.conceptId === null).map((entity) => entity.id), [
    'env_pm25', 'drug_bisoprolol', 'drug_atorvastatin', 'disease_cad', 'drug_empagliflozin', 'drug_mrna_vaccine',
  ])
  assert.deepEqual(Object.keys(PARENT_SCALE), [...BIOLOGICAL_SCALE_ORDER])
})
test('a missing concept, a wrong scale, a wrong ontology id, a second entity and an unlinked cell are each rejected', () => {
  const cell = MULTISCALE_ENTITY_REGISTRY.find((entity) => entity.id === 'cell_cardiomyocyte')
  assert.match(viewProblems([{ ...cell, conceptId: 'pcg:made_up' }])[0], /not in the parent graph/)
  assert.match(viewProblems([{ ...cell, scale: 'ORGAN' }])[0], /does not match the parent scale/)
  assert.match(viewProblems([{ ...cell, conceptId: 'pcg:dendritic_cell' }])[0], /is not the ontology id/)
  assert.match(viewProblems([cell, { ...cell, id: 'copy' }])[0], /already has an entity/)
  assert.match(viewProblems([{ ...cell, conceptId: null }])[0], /biology without a concept/)
})
test('bisoprolol carries the ChEBI id of the drug, not of its fumarate salt', () => {
  const drug = MULTISCALE_ENTITY_REGISTRY.find((entity) => entity.id === 'drug_bisoprolol')
  assert.equal(drug.canonicalIdentifier, 'ChEBI:3127')
  const cited = [...drug.provenance.citations, ...MULTISCALE_CAUSAL_EDGES.flatMap((edge) => edge.citations)]
  assert.ok(!cited.includes('ChEBI:3128'))
})
test('the graph takes only a type from the parent, so the concept data stays out of the page bundle', () => {
  const source = readFileSync(new URL('../../src/engines/reality-view/multiscaleRealityGraph.ts', import.meta.url), 'utf8')
  assert.deepEqual(source.match(/^import .*$/gm), ["import type { Scale } from '../../domains/biological-concept-graph/model/types.ts'"])
})
