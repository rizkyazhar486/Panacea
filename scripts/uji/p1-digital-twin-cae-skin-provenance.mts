import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ATTRIBUTE_PROVENANCE_META,
  REAL_WORLD_CAE_SCENARIOS,
  buildParametricAnatomicalCad,
  evaluateRealWorldPhysiologyCae,
} from '../../src/domains/body-exposure/biomedicalCadCaeEngine.ts'

// 1. ATTRIBUTE_PROVENANCE_META covers all 6 indicators with plain-language meaning + required source
assert.equal(ATTRIBUTE_PROVENANCE_META.length, 6)
assert.deepEqual(
  ATTRIBUTE_PROVENANCE_META.map((m) => m.code),
  ['ovr', 'vo2', 'rec', 'str', 'cog', 'bio'],
)
for (const m of ATTRIBUTE_PROVENANCE_META) {
  assert.ok(m.title.length >= 6 && m.requiredSource.length >= 12, `provenance metadata complete for ${m.code}`)
}

// 2. Real-World CAE physiological stress validation obeys monotonic biophysical laws
const cad = buildParametricAnatomicalCad({ heightCm: 175, weightKg: 72, bodyFatPct: 16 })
assert.equal(cad.ok, true)
if (!cad.ok) throw new Error('expected valid CAD')

assert.equal(REAL_WORLD_CAE_SCENARIOS.length, 5)
const rest = evaluateRealWorldPhysiologyCae({
  cad,
  restingHrBpm: 62,
  restingSystolicMmHg: 118,
  condition: REAL_WORLD_CAE_SCENARIOS[0].condition,
})
const run = evaluateRealWorldPhysiologyCae({
  cad,
  restingHrBpm: 62,
  restingSystolicMmHg: 118,
  condition: REAL_WORLD_CAE_SCENARIOS[1].condition,
})
const fever = evaluateRealWorldPhysiologyCae({
  cad,
  restingHrBpm: 62,
  restingSystolicMmHg: 118,
  condition: REAL_WORLD_CAE_SCENARIOS[2].condition,
})
const heatDehydrated = evaluateRealWorldPhysiologyCae({
  cad,
  restingHrBpm: 62,
  restingSystolicMmHg: 118,
  condition: REAL_WORLD_CAE_SCENARIOS[3].condition,
})
const stress = evaluateRealWorldPhysiologyCae({
  cad,
  restingHrBpm: 62,
  restingSystolicMmHg: 118,
  condition: REAL_WORLD_CAE_SCENARIOS[4].condition,
})

assert.equal(rest.truthClass, 'simulated')
assert.equal(rest.clinicallyReviewed, false)
assert.ok(rest.equationsUsed.length >= 5)
// Activity increases cardiac output & knee load
assert.ok(run.cardiacOutputLMin > rest.cardiacOutputLMin + 5)
assert.ok(run.biomechanics.jointCompressiveLoad.kneeCompressionBw > rest.biomechanics.jointCompressiveLoad.kneeCompressionBw + 1.0)
// Fever increases HR (Liebermeister) & metabolic demand (Q10)
assert.ok(fever.predictedHrBpm > rest.predictedHrBpm + 20)
assert.ok(fever.metabolicDemandW > rest.metabolicDemandW)
// Heat + dehydration drops plasma volume, increases sweat rate & arterial viscosity wall shear
assert.ok(heatDehydrated.plasmaVolumeChangePct < -6)
assert.ok(heatDehydrated.sweatLossLPerHr > rest.sweatLossLPerHr + 0.5)
assert.ok(heatDehydrated.hydrationReservePct < rest.hydrationReservePct - 30)
// Sympathetic stress raises predicted systolic pressure & heart rate
assert.ok(stress.predictedSbpMmHg > rest.predictedSbpMmHg + 8)

// 3. UI contracts on DigitalTwinScanFlow.tsx: camera + photo capture in Skin tab, zero fabricated COG/BIO defaults, zero #00a857 white button contrast traps
const uiSrc = readFileSync(new URL('../../src/components/scan/DigitalTwinScanFlow.tsx', import.meta.url), 'utf8')
assert.ok(!uiSrc.includes('cognitiveScore0100: 82'), 'must never pass fabricated cognitiveScore0100: 82')
assert.ok(!uiSrc.includes('biologicalAgeDeltaYears: -1.4'), 'must never pass fabricated biologicalAgeDeltaYears: -1.4')
assert.ok(uiSrc.includes('Use live camera') && uiSrc.includes('capture="environment"'), 'Skin tab provides live camera and mobile photo capture')
assert.ok(uiSrc.includes('Nothing is measured until you take or choose one'), 'Skin tab fails closed until user captures a real photo or frame')
assert.ok(!uiSrc.includes('calibration_fixture') && !uiSrc.includes('Demo Fixture'), 'no demo skin fixture shown as a result')
assert.ok(!/reactionTimeMs:\s*\d/.test(uiSrc) && !/alpha:\s*\d/.test(uiSrc), 'no hard-coded EEG bands or reaction time')
assert.ok(!/useState(<string>)?\('\d/.test(uiSrc), 'sleep-apnea inputs start blank, not prefilled')
assert.ok(uiSrc.includes('evaluateRealWorldPhysiologyCae'), 'CAD/CAE tab drives live real-world physiological stressor engine')
assert.ok(!/bg-\[#00a857\]/.test(uiSrc), 'no low-contrast bg-[#00a857] dark-surface violations')

console.log('p1-digital-twin-cae-skin-provenance: OK')
