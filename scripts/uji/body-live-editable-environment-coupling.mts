import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NORMAL, simulate } from '../../src/lib/bodySim.ts'
import {
  applyEnvironmentToPhysiology,
  DEFAULT_ENVIRONMENT,
} from '../../src/domains/body-exposure/engine/environmentPhysiologyCoupling.ts'

const base = applyEnvironmentToPhysiology(NORMAL, DEFAULT_ENVIRONMENT)
assert.deepEqual(base.effectiveInput, NORMAL, 'Default clean sea-level environment must keep exact NORMAL baseline')
assert.equal(base.airQualityLabel, 'Clean')
assert.equal(base.thermalStressLabel, 'Thermoneutral')

const highAlt = applyEnvironmentToPhysiology(NORMAL, { ...DEFAULT_ENVIRONMENT, altitudeM: 4500 })
assert.ok(highAlt.barometricMmHg < 460)
const outBase = simulate(base.effectiveInput)
const outAlt = simulate(highAlt.effectiveInput)
assert.ok(outAlt.sao2 < outBase.sao2 - 5, `4500m SaO2 (${outAlt.sao2}) must drop vs sea level (${outBase.sao2})`)

const polluted = applyEnvironmentToPhysiology(NORMAL, { ...DEFAULT_ENVIRONMENT, pm25UgM3: 250 })
assert.equal(polluted.airQualityLabel, 'Hazardous')
assert.ok(polluted.effectiveInput.shuntFraction > NORMAL.shuntFraction)
assert.ok(polluted.effectiveInput.deadSpaceFraction > NORMAL.deadSpaceFraction)

const heat = applyEnvironmentToPhysiology(NORMAL, { ...DEFAULT_ENVIRONMENT, ambientTempC: 40 })
assert.equal(heat.thermalStressLabel, 'Heat stress')
assert.ok(heat.effectiveInput.svr < NORMAL.svr)
assert.ok(heat.effectiveInput.heartRate > NORMAL.heartRate)

const cold = applyEnvironmentToPhysiology(NORMAL, { ...DEFAULT_ENVIRONMENT, ambientTempC: 5 })
assert.equal(cold.thermalStressLabel, 'Cold stress')
assert.ok(cold.effectiveInput.svr > NORMAL.svr)
assert.ok(cold.effectiveInput.vo2 > NORMAL.vo2)

const stageFrame = readFileSync(new URL('../../src/domains/body-exposure/ui/atlas-stage/StageFrame.tsx', import.meta.url), 'utf8')
const simDial = readFileSync(new URL('../../src/domains/body-exposure/ui/atlas-stage/SimulationDial.tsx', import.meta.url), 'utf8')
assert.ok(stageFrame.includes('data-docked-simulation-deck="true"'))
assert.ok(stageFrame.includes('href="#/emr"'))
assert.ok(simDial.includes('data-live-editable-sim="v1"'))
assert.ok(simDial.includes('type="number"'))

console.log('body-live-editable-environment-coupling: PASS')
