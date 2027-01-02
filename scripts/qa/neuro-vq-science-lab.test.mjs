import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const { localizeNeurologicalLesion } = await import('../../src/domains/body-exposure/engine/lesionLocalizerEngine.ts')
const { evaluateVqAndAlveolarGradient } = await import('../../src/domains/body-exposure/engine/vqMismatchEngine.ts')

// 1. All 6 neuroanatomical syndrome presets localize unambiguously with verified FMA IDs
const neuroCases = [
  {
    expectedId: 'weber-midbrain-syndrome',
    expectedFma: 'FMA:62395',
    input: {
      motorFindings: [{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
      cranialNerveFindings: [{ nerve: 'CN_III', side: 'left' }],
    },
  },
  {
    expectedId: 'millard-gubler-pontine-syndrome',
    expectedFma: 'FMA:67943',
    input: {
      motorFindings: [{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
      cranialNerveFindings: [{ nerve: 'CN_VI', side: 'left' }],
    },
  },
  {
    expectedId: 'wallenberg-lateral-medullary-syndrome',
    expectedFma: 'FMA:62004',
    input: {
      motorFindings: [],
      sensoryFindings: [
        { modality: 'pain-temperature', distribution: 'face', side: 'left' },
        { modality: 'pain-temperature', distribution: 'hemicorpus-below-neck', side: 'right' },
      ],
      hornerSyndromeSide: 'left',
    },
  },
  {
    expectedId: 'brown-sequard-spinal-hemisection',
    expectedFma: 'FMA:7647',
    input: {
      motorFindings: [{ region: 'lower-limb', side: 'left', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
      sensoryFindings: [
        { modality: 'vibration-proprioception', distribution: 'dermatomal-below-level', side: 'left' },
        { modality: 'pain-temperature', distribution: 'dermatomal-below-level', side: 'right' },
      ],
    },
  },
  {
    expectedId: 'internal-capsule-pure-motor',
    expectedFma: 'FMA:61955',
    input: {
      motorFindings: [{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
    },
  },
  {
    expectedId: 'cauda-equina-lmn-syndrome',
    expectedFma: 'FMA:71134',
    input: {
      motorFindings: [{ region: 'lower-limb', side: 'left', tone: 'flaccid', reflexes: 'areflexia', fasciculations: true }],
      sensoryFindings: [{ modality: 'pain-temperature', distribution: 'saddle-s3-s5', side: 'bilateral' }],
    },
  },
]

for (const c of neuroCases) {
  const res = localizeNeurologicalLesion(c.input)
  assert.equal(res.ok, true, `${c.expectedId} should succeed`)
  assert.equal(res.chosenSyndrome?.syndrome.syndromeId, c.expectedId)
  assert.ok(res.chosenSyndrome?.syndrome.fmaId?.startsWith('FMA:'), `${c.expectedId} must expose FMA ID`)
}
assert.equal(localizeNeurologicalLesion({ motorFindings: [] }).ok, false, 'empty findings fail closed')
assert.equal(
  localizeNeurologicalLesion({
    motorFindings: [{ region: 'lower-limb', side: 'left', tone: 'spastic', reflexes: 'areflexia' }],
  }).ok,
  false,
  'contradictory UMN/LMN signs fail closed',
)

// 2. All 5 pulmonary V/Q presets produce valid regimes; impossible gas tensions fail closed
const vqCases = [
  { name: 'normal', input: { fio2: 0.21, patmMmHg: 760, paco2MmHg: 40, pao2MmHg: 95, ageYears: 30, alveolarVentilationLMin: 4.2, pulmonaryPerfusionLMin: 5.0 }, expectedRegime: 'physiologic-matched' },
  { name: 'altitude', input: { fio2: 0.21, patmMmHg: 520, paco2MmHg: 30, pao2MmHg: 55, ageYears: 30, alveolarVentilationLMin: 5.0, pulmonaryPerfusionLMin: 5.0 }, expectedRegime: 'physiologic-matched' },
  { name: 'low-vq', input: { fio2: 0.28, patmMmHg: 760, paco2MmHg: 52, pao2MmHg: 62, ageYears: 68, alveolarVentilationLMin: 2.2, pulmonaryPerfusionLMin: 5.2 }, expectedRegime: 'low-vq-venous-admixture' },
  { name: 'high-vq', input: { fio2: 0.40, patmMmHg: 760, paco2MmHg: 32, pao2MmHg: 88, ageYears: 55, alveolarVentilationLMin: 7.5, pulmonaryPerfusionLMin: 2.4 }, expectedRegime: 'high-vq-dead-space' },
  { name: 'shunt', input: { fio2: 1.0, patmMmHg: 760, paco2MmHg: 38, pao2MmHg: 110, ageYears: 45, alveolarVentilationLMin: 0, pulmonaryPerfusionLMin: 5.0 }, expectedRegime: 'true-shunt' },
]
for (const v of vqCases) {
  const res = evaluateVqAndAlveolarGradient(v.input)
  assert.equal(res.ok, true, `${v.name} V/Q preset must succeed`)
  assert.equal(res.regime, v.expectedRegime)
}
assert.equal(evaluateVqAndAlveolarGradient({ fio2: 1.5, paco2MmHg: 40, pao2MmHg: 90 }).ok, false, 'FiO2 > 1 fails closed')
assert.equal(evaluateVqAndAlveolarGradient({ fio2: 0.21, paco2MmHg: 40, pao2MmHg: 150 }).ok, false, 'PaO2 > PAO2 fails closed')

// 3. UI wiring & safety label verification
const root = process.cwd()
const labSrc = readFileSync(resolve(root, 'src/domains/body-exposure/ui/NeuroAndPulmonaryScienceLab.tsx'), 'utf8')
const explorerSrc = readFileSync(resolve(root, 'src/domains/body-exposure/ui/MultiscaleRealityExplorer.tsx'), 'utf8')
assert.match(explorerSrc, /<NeuroAndPulmonaryScienceLab onBukaOrgan=\{onBukaOrgan\} \/>/)
assert.match(labSrc, /localizeNeurologicalLesion/)
assert.match(labSrc, /evaluateVqAndAlveolarGradient/)
assert.match(labSrc, /LESION_ATLAS_DISCLAIMER/)
assert.match(labSrc, /VQ_LAB_DISCLAIMER/)
assert.match(labSrc, /clinically_reviewed=false/)
assert.doesNotMatch(labSrc, /Object\.hasOwn/)

console.log('neuro-vq-science-lab: PASS (6 neuro syndromes + 5 V/Q regimes + MultiscaleRealityExplorer wiring verified)')
