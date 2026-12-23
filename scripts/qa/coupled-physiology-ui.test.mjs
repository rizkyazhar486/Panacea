import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const explorerSrc = readFileSync(resolve(root, 'src/domains/body-exposure/ui/MultiscaleRealityExplorer.tsx'), 'utf8')
const labSrc = readFileSync(resolve(root, 'src/domains/body-exposure/ui/CoupledPhysiologyScenarioLab.tsx'), 'utf8')
const organFocusSrc = readFileSync(resolve(root, 'src/lib/organFocus.ts'), 'utf8')

// 1. Wiring inside canonical MultiscaleRealityExplorer
assert.match(explorerSrc, /import \{ CoupledPhysiologyScenarioLab \} from '\.\/CoupledPhysiologyScenarioLab'/)
assert.match(explorerSrc, /<CoupledPhysiologyScenarioLab onBukaOrgan=\{onBukaOrgan\} \/>/)

// 2. Uses canonical 25-scenario solver (no duplicated physics or Object.hasOwn)
assert.match(labSrc, /TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS/)
assert.match(labSrc, /evaluateCoupledPhysiologicalScenario/)
assert.doesNotMatch(labSrc, /Object\.hasOwn\(/)

// 3. Explicit honesty & truth-class markers visible in UI
assert.match(labSrc, /data-coupled-physiology-scenario-lab="v1"/)
assert.match(labSrc, /selected\.truthClass/)
assert.match(labSrc, /clinically_reviewed=\{String\(selected\.clinicallyReviewed\)\}/)
assert.match(labSrc, /C6 Deferred/)
assert.match(labSrc, /Structure → Function → Mechanism → Dysfunction → Manifestation → Measurement/)

// 4. Every focusOrganKey referenced in SCENARIO_META exists in ORGAN_FOCUS
const validKeys = new Set([...organFocusSrc.matchAll(/key:\s*'([^']+)'/g)].map((m) => m[1]))
const usedKeys = [...labSrc.matchAll(/focusOrganKey:\s*'([^']+)'/g)].map((m) => m[1])
assert.equal(usedKeys.length, 25, `expected 25 scenario organ focus mappings, got ${usedKeys.length}`)
for (const k of usedKeys) {
  assert.ok(validKeys.has(k), `focusOrganKey '${k}' missing from ORGAN_FOCUS`)
}

console.log('coupled-physiology-ui: PASS (25 scenarios wired, truth-class explicit, 25/25 ORGAN_FOCUS keys valid)')
