// The parent biological concept graph may call a reference verified only when the check is on record.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as G from '../../src/domains/biological-concept-graph/index.ts'

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'))
const TABLE = read('data/verified-citations/concept-graph.json')
const PUBMED = new Map(read('governance/LITERATURE_CITATION_LEDGER.json').entries.map((entry) => [entry.pmid, entry]))
const SPECS = [G.CARDIOVASCULAR_SPEC, G.NEUROMUSCULAR_SPEC, G.PULMONARY_SPEC, G.RENAL_NEPHRON_SPEC, G.SUBCELLULAR_ENERGETICS_AUTOPHAGY_SPEC, G.ORGAN_SYSTEMS_SPEC]

function referenceProblems(references, table, pubmed) {
  const problems = []
  for (const ref of references) {
    const record = table.references[ref.id]
    if (ref.verification === 'verified_in_repo' && !record) problems.push(`${ref.id}: says verified, but no check is recorded`)
    if (ref.verification !== 'verified_in_repo' && record) problems.push(`${ref.id}: a check is recorded, but the graph does not say so`)
    if (record) {
      if (!(record.level in table.levels)) problems.push(`${ref.id}: unknown level ${record.level}`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(record.checkedOn ?? '')) problems.push(`${ref.id}: no check date`)
      if (!/^https:\/\//.test(record.source ?? '') || !record.version?.trim() || !record.found?.trim()) problems.push(`${ref.id}: source, version or finding is missing`)
    }
    if (ref.kind === 'peer_reviewed') {
      const entry = pubmed.get(ref.pmid)
      if (!entry) problems.push(`${ref.id}: a peer-reviewed reference needs a PMID that is in the literature ledger`)
      else if (entry.doi?.toLowerCase() !== ref.doi?.toLowerCase()) problems.push(`${ref.id}: DOI ${ref.doi} is not the DOI of PMID ${ref.pmid}`)
    }
  }
  return problems
}

const REFERENCES = SPECS.flatMap((spec) => spec.references)

test('every reference of the parent graph matches its recorded check', () => {
  assert.deepEqual(referenceProblems(REFERENCES, TABLE, PUBMED), [])
})
test('the table holds no record for a reference that no longer exists', () => {
  const ids = new Set(REFERENCES.map((ref) => ref.id))
  assert.deepEqual(Object.keys(TABLE.references).filter((id) => !ids.has(id)), [])
})
test('a verified label without a record, a wrong DOI and an unlisted PMID are each rejected', () => {
  const bers = REFERENCES.find((ref) => ref.id === 'ref:bers-2002')
  const only = (ref) => referenceProblems([ref], TABLE, PUBMED)
  assert.deepEqual(only(bers), [])
  assert.match(only({ ...bers, id: 'ref:made-up' })[0], /no check is recorded/)
  assert.match(only({ ...bers, doi: '10.1038/415198b' })[0], /is not the DOI/)
  assert.match(only({ ...bers, pmid: '11805844' })[0], /literature ledger/)
  assert.match(only({ ...bers, verification: 'cited_not_retrieved' })[0], /does not say so/)
})
test('gross anatomy does not cite the 1961 chemiosmosis paper', () => {
  for (const spec of SPECS) for (const node of spec.nodes) {
    if (['whole_body', 'organ_system', 'organ', 'tissue'].includes(node.scale)) assert.ok(!node.referenceIds.includes('ref:mitchell-1961'), node.id)
  }
})
test('the acetylcholine receptor sits on the muscle side of the synapse', () => {
  const built = G.buildConceptGraph(G.NEUROMUSCULAR_SPEC)
  assert.ok(built.ok)
  assert.equal(built.graph.nodes.get('pcg:nicotinic_ach_receptor').parentId, 'pcg:motor_end_plate')
})
test('all specs still build and merge into one graph', () => {
  const merged = G.mergeConceptSpecs(SPECS)
  assert.ok(merged.ok, merged.errors?.join('; '))
  const built = G.buildConceptGraph(merged.spec)
  assert.ok(built.ok, JSON.stringify(built.issues))
})
