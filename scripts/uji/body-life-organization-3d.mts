import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_LIFE_CONTROLS,
  LIFE_ORGANIZATION_LEVELS,
  solveLifeContinuum,
} from '../../src/domains/body-exposure/engine/lifeOrganizationContinuum.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))

// 1. All 12 biological organization levels from Quantum (10^-12 m) to Biosphere (10^7 m) in strict ascending order
assert.equal(LIFE_ORGANIZATION_LEVELS.length, 12, 'Must cover all 12 levels of biological organization')
assert.equal(LIFE_ORGANIZATION_LEVELS[0]!.id, 'quantum')
assert.equal(LIFE_ORGANIZATION_LEVELS[11]!.id, 'biosphere')
for (let i = 1; i < LIFE_ORGANIZATION_LEVELS.length; i++) {
  assert.ok(
    LIFE_ORGANIZATION_LEVELS[i]!.metersOrder > LIFE_ORGANIZATION_LEVELS[i - 1]!.metersOrder,
    `Scale order must strictly increase at ${LIFE_ORGANIZATION_LEVELS[i]!.id}`,
  )
}

// 2. Every referenced Z-Anatomy GLB organ/system file must actually exist on disk under public/
for (const lvl of LIFE_ORGANIZATION_LEVELS) {
  for (const spec of lvl.specimens) {
    if (spec.glbPath) {
      assert.ok(existsSync(join(root, 'public', spec.glbPath)), `Missing Z-Anatomy GLB asset: public/${spec.glbPath}`)
    }
  }
}

// 3. Cross-level mathematical coupling: raising PM2.5 + Altitude + Global ΔT + R0 propagates across all 12 scales
const base = solveLifeContinuum(DEFAULT_LIFE_CONTROLS)
const stressed = solveLifeContinuum({
  ...DEFAULT_LIFE_CONTROLS,
  pm25UgM3: 240,
  altitudeM: 4200,
  ambientTempC: 38,
  globalDeltaTempC: 3.2,
  r0Transmission: 4.5,
  vaccinationPct: 20,
})
assert.ok(stressed.simOutput.sao2 < base.simOutput.sao2 - 5, 'Altitude + PM2.5 must reduce SaO2')
assert.ok(stressed.rbcOxygenation01 < base.rbcOxygenation01, 'RBC oxygenation color state must respond to SaO2')
assert.ok(stressed.epithelialCiliaHz < base.epithelialCiliaHz, 'Heavy PM2.5 must slow epithelial cilia frequency')
assert.ok(stressed.effectiveRe > base.effectiveRe, 'Higher R0 + lower vax must raise Re')
assert.ok(stressed.ecosystemStress01 > base.ecosystemStress01)
assert.ok(stressed.biosphereHeatStress01 > base.biosphereHeatStress01)

// 4. Real Three.js PBR WebGL safety + zero 2D SVG doodles in LifeOrganization3DStage
const stageSrc = readFileSync(join(root, 'src/pages/bodyhub/LifeOrganization3DStage.tsx'), 'utf8')
assert.ok(stageSrc.includes('buatRendererAman'), 'Must use safe WebGL renderer wrapper')
assert.ok(stageSrc.includes('mulaiLoopTerjaga'), 'Must use guarded render loop')
assert.ok(stageSrc.includes('RoomEnvironment'), 'Must use studio PMREM environment lighting')
assert.ok(stageSrc.includes('className="dark '), 'Dark surface must declare explicit dark class')
assert.ok(!stageSrc.includes('<svg'), 'LifeOrganization3DStage must use real 3D WebGL, never 2D SVG doodles')
assert.ok(!stageSrc.includes('as any'), 'No unsafe as any casts')

console.log('body-life-organization-3d: PASS (12 coupled 3D levels, Z-Anatomy GLBs verified on disk, zero 2D doodles)')
