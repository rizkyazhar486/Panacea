import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkSmiles, propsFromDescriptors, ruleOfFive } from '../../src/lib/discovery/compound.ts'

// Shape checks for the compound panel. RDKit itself is not run here; the
// browser check in CI runs it. Values for aspirin below are the ones the
// repo already recorded from RDKit (src/lib/molecules.gen.ts).

// Every SMILES the app already ships passes the input check.
const gen = readFileSync(new URL('../../src/lib/molecules.gen.ts', import.meta.url), 'utf8')
const shipped = [...gen.matchAll(/"smiles": "([^"]+)"/g)].map((m) => m[1])
assert.ok(shipped.length >= 10, `expected shipped SMILES, got ${shipped.length}`)
for (const s of shipped) assert.equal(checkSmiles(s).ok, true, `shipped SMILES refused: ${s}`)

for (const bad of ['', '   ', 'CC O', 'x'.repeat(501), '<img src=x>', 'C;C']) {
  assert.equal(checkSmiles(bad).ok, false, `should refuse ${JSON.stringify(bad)}`)
}

const aspirin = propsFromDescriptors(JSON.stringify({ amw: 180.159, CrippenClogP: 1.31, tpsa: 63.6, lipinskiHBD: 1, lipinskiHBA: 4, NumRotatableBonds: 3, NumRings: 1, NumHeavyAtoms: 13 }))
assert.equal(aspirin.mw, 180.159)
assert.equal(aspirin.heavyAtoms, 13)
assert.deepEqual(ruleOfFive(aspirin), { violations: 0, checked: 4, failed: [] })

const big = propsFromDescriptors(JSON.stringify({ amw: 1202.6, CrippenClogP: 3.3, lipinskiHBD: 5, lipinskiHBA: 23 }))
assert.deepEqual(ruleOfFive(big).failed, ['molecular weight > 500', 'H-bond acceptors > 10'])

// Missing or broken descriptor output never becomes a number.
const empty = propsFromDescriptors('not json')
assert.equal(empty.mw, null)
assert.deepEqual(ruleOfFive(empty), { violations: 0, checked: 0, failed: [] })
console.log(`discovery-compound: ${shipped.length} shipped SMILES accepted, 6 refused, rule of five OK`)
