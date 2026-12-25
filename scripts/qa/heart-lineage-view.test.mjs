// The heart-to-DNA path is a view of the biological concept graph, not a second graph with its own sources.
import assert from 'node:assert/strict'
import test from 'node:test'
import { buildConceptGraph, CARDIOVASCULAR_SPEC } from '../../src/domains/biological-concept-graph/index.ts'
import { CARDIOVASCULAR_VERTICAL_GRAPH as VIEW } from '../../src/lib/biology/cardiovascularVerticalLineage.ts'

const parent = buildConceptGraph(CARDIOVASCULAR_SPEC).graph
const publicId = (ref) => (ref.pmid ? `PMID:${ref.pmid}` : ref.ncbiGene ? `NCBI-GENE:${ref.ncbiGene}` : null)

test('every step names a concept of the parent graph', () => {
  assert.equal(VIEW.nodes.length, 24)
  assert.deepEqual(VIEW.nodes.filter((node) => !parent.nodes.has(node.conceptId)).map((node) => node.id), [])
})
test('every source of a step comes from its concept, its gene, or the anatomy hierarchy', () => {
  for (const node of VIEW.nodes) {
    const genes = (parent.edgesFrom.get(node.conceptId) ?? []).filter((edge) => edge.type === 'encoded_by').map((edge) => edge.to)
    const allowed = new Set(['repo:anatomyHierarchy:cardiovascular'])
    for (const id of [node.conceptId, ...genes]) for (const ref of parent.nodes.get(id).referenceIds) allowed.add(publicId(parent.references.get(ref)))
    assert.ok(node.evidence.length > 0, node.id)
    assert.deepEqual(node.evidence.filter((entry) => !allowed.has(entry.sourceId)), [], node.id)
  }
})
test('a gene step cites the gene record, not the papers about the protein', () => {
  assert.deepEqual(VIEW.nodes.find((node) => node.id === 'ryr2-dna').evidence.map((entry) => entry.sourceId), ['NCBI-GENE:6262'])
})
test('a protein is encoded by its transcript, and DNA is located in chromatin', () => {
  const has = (from, kind, to) => VIEW.relations.some((r) => r.from === from && r.kind === kind && r.to === to)
  for (const gene of ['ryr2', 'tnnc1']) {
    assert.ok(has(`${gene}-protein`, 'encoded-by', `${gene}-transcript`))
    assert.ok(has(`${gene}-dna`, 'located-in', `${gene}-chromatin`))
    assert.ok(!has(`${gene}-transcript`, 'encoded-by', `${gene}-protein`))
    assert.ok(!has(`${gene}-chromatin`, 'located-in', `${gene}-dna`))
  }
})
