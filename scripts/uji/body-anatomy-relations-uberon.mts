import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BODY_SYSTEM_SOURCE_WAVE } from '../../src/domains/body-exposure/data/bodySystems.ts'
import {
  anatomyRelationCoverage,
  anatomyRelationTarget,
  anatomyTargetConnections,
  type AnatomyRelationsData,
} from '../../src/domains/body-exposure/data/anatomyRelations.ts'

const data = JSON.parse(readFileSync(new URL('../../src/domains/body-exposure/data/uberonAnatomyRelations.json', import.meta.url), 'utf8')) as AnatomyRelationsData

// Provenance is pinned to one Uberon release and its license.
assert.match(data.provenance.release, /releases\/2026-11-05\/subsets\/human-view/)
assert.equal(data.provenance.license, 'http://creativecommons.org/licenses/by/3.0/')
assert.match(data.provenance.sha256, /^[0-9a-f]{64}$/)
assert.match(data.provenance.scope, /Not measured in, or specific to, any person/)

// Every Body-system source target has an entry, and nothing else does.
const keys = BODY_SYSTEM_SOURCE_WAVE.flatMap((system) => system.targets.map((target) => `${system.id}/${target.id}`))
assert.deepEqual(Object.keys(data.targets).sort(), [...keys].sort())

for (const [key, target] of Object.entries(data.targets)) {
  assert.ok(target.terms.length > 0, `${key} has no Uberon term`)
  for (const term of target.terms) assert.match(term.id, /^UBERON:\d{7}$/, `${key} term id`)
  for (const edge of target.relations) {
    assert.match(edge.from, /^UBERON:\d{7}$/)
    assert.match(edge.to, /^UBERON:\d{7}$/)
    assert.ok(['part_of', 'supplies_blood_to', 'drains_blood_from', 'innervates'].includes(edge.relation))
    assert.ok(target.terms.some((term) => term.id === edge.from || term.id === edge.to), `${key} holds an edge it does not touch`)
  }
}

// Spot checks against what this Uberon release asserts.
const heart = anatomyTargetConnections(anatomyRelationTarget(data, 'cardiovascular', 'heart')!)
assert.deepEqual(heart.suppliedBy.map((edge) => edge.fromLabel).sort(), ['left coronary artery', 'right coronary artery'])
assert.ok(heart.innervatedBy.some((edge) => edge.fromLabel === 'cardiac nerve plexus'))
assert.ok(heart.innervatedBy.every((edge) => edge.fromLabel !== 'laryngeus ventralis'), 'non-human structure leaked in')

const kidney = anatomyTargetConnections(anatomyRelationTarget(data, 'urinary', 'kidneys')!)
assert.ok(kidney.suppliedBy.some((edge) => edge.fromLabel === 'renal artery'))
assert.ok(kidney.drainedBy.some((edge) => edge.fromLabel === 'renal vein'))

const lung = anatomyTargetConnections(anatomyRelationTarget(data, 'respiratory', 'lungs')!)
assert.ok(lung.suppliedBy.some((edge) => edge.fromLabel === 'bronchial artery'))

const tongue = anatomyTargetConnections(anatomyRelationTarget(data, 'sensory-ent', 'tongue')!)
assert.ok(tongue.innervatedBy.some((edge) => edge.fromLabel === 'lingual nerve'))

// Coverage ledger, with the 78-target denominator stated explicitly. These are what the release asserts, so a
// regenerated file that loses relations fails here instead of silently shrinking.
const coverage = anatomyRelationCoverage(data)
assert.equal(coverage.targets, 78)
assert.equal(coverage.withBloodSupply, 35)
assert.equal(coverage.withInnervation, 11)
assert.ok(coverage.withPartOf >= 76)
assert.deepEqual(coverage.withoutAnyRelation, ['nervous/cranial-nerves'])

const panel = readFileSync(new URL('../../src/components/bodyhub/AnatomyRelationsPanel.tsx', import.meta.url), 'utf8')
assert.match(panel, /Not asserted in this Uberon release/)
assert.match(panel, /not a patient-specific model/)
assert.match(panel, /loadAnatomyRelations/)
const atlas = readFileSync(new URL('../../src/components/bodyhub/BodyAllSystems3D.tsx', import.meta.url), 'utf8')
assert.match(atlas, /<AnatomyRelationsPanel systemId=\{selected\.id\}/)

console.log(`body-anatomy-relations-uberon: ${coverage.relations} human-attested Uberon relations across ${coverage.targets} targets; blood supply ${coverage.withBloodSupply}/${coverage.targets}, venous drainage ${coverage.withVenousDrainage}/${coverage.targets}, innervation ${coverage.withInnervation}/${coverage.targets}, part-of ${coverage.withPartOf}/${coverage.targets}; ${coverage.excludedNotHumanAttested} non-human-attested relations excluded`)
