import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import {
  DEFAULT_LIFE_CONTROLS,
  LIFE_EDUCATION_QUIZZES,
  LIFE_EDUCATIONAL_SCENARIOS,
  LIFE_ORGANIZATION_LEVELS,
  solveLifeContinuum,
} from '../../src/domains/body-exposure/engine/lifeOrganizationContinuum.ts'

// 1. All 12 biological organization levels from Quantum -> Biosphere with >= 58 real 3D specimens
assert.equal(LIFE_ORGANIZATION_LEVELS.length, 12)
const ids = LIFE_ORGANIZATION_LEVELS.map((l) => l.id)
assert.deepEqual(ids, [
  'quantum', 'atom', 'molecule', 'organelle', 'cell', 'tissue',
  'organ', 'organ-system', 'organism', 'population', 'ecosystem', 'biosphere',
])
const totalSpecimens = LIFE_ORGANIZATION_LEVELS.reduce((acc, l) => acc + l.specimens.length, 0)
assert.ok(totalSpecimens >= 58, `expected >= 58 educational 3D specimens, got ${totalSpecimens}`)

// 2. Case-sensitive on-disk existence verification for EVERY single PDB, SDF, and GLB path!
function assertExactCaseAssetExists(relPath: string) {
  const full = resolve(process.cwd(), 'public', relPath)
  const dir = dirname(full)
  const file = basename(full)
  const entries = readdirSync(dir)
  assert.ok(entries.includes(file), `missing or case-mismatched asset on disk: public/${relPath}`)
}
for (const lvl of LIFE_ORGANIZATION_LEVELS) {
  for (const spec of lvl.specimens) {
    if (spec.assetPath) assertExactCaseAssetExists(spec.assetPath)
    if (spec.glbPath) assertExactCaseAssetExists(spec.glbPath)
  }
}

// 3. Complete educational coverage: all 4 primary tissue types, 5 guided scenarios, 12 quizzes
const tissueIds = new Set(LIFE_ORGANIZATION_LEVELS.find((l) => l.id === 'tissue')!.specimens.map((s) => s.id))
for (const req of ['muscle-tissue', 'epithelium', 'neural-tissue', 'bone-osteon', 'capillary-bed']) {
  assert.ok(tissueIds.has(req), `missing 3D tissue specimen: ${req}`)
}
assert.equal(LIFE_EDUCATIONAL_SCENARIOS.length, 5)
assert.equal(LIFE_EDUCATION_QUIZZES.length, 12)
for (const q of LIFE_EDUCATION_QUIZZES) {
  assert.ok(q.correctIndex >= 0 && q.correctIndex < q.choices.length)
}

// 4. Live cross-scale biophysics reactivity across scales
const base = solveLifeContinuum(DEFAULT_LIFE_CONTROLS)
const alt = solveLifeContinuum({ ...DEFAULT_LIFE_CONTROLS, altitudeM: 4500 })
const haze = solveLifeContinuum({ ...DEFAULT_LIFE_CONTROLS, pm25UgM3: 220 })
assert.ok(alt.inspiredPo2MmHg < base.inspiredPo2MmHg, 'High altitude must reduce inspired PO2')
assert.ok(haze.epithelialCiliaHz < base.epithelialCiliaHz, 'High PM2.5 must slow epithelial cilia')
assert.ok(haze.ecosystemStress01 > base.ecosystemStress01, 'High PM2.5 must raise ecosystem stress')

// 5. Renderer safety & dark surface self-marking contract
const stageSrc = readFileSync(resolve(process.cwd(), 'src/pages/bodyhub/LifeOrganization3DStage.tsx'), 'utf8')
assert.match(stageSrc, /buatRendererAman/)
assert.match(stageSrc, /mulaiLoopTerjaga/)
assert.match(stageSrc, /className="dark /)
assert.match(stageSrc, /data-life-quiz-panel="v1"/)

console.log(`body-life-organization-3d: PASS (12 levels, ${totalSpecimens} case-verified 3D specimens, 5 lab scenarios, 12 quizzes)`)
