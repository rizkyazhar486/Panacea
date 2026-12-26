import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const {
  CANONICAL_MEDSTUDY_CURRICULUM_NODES,
  evaluateMedStudyCompetencyPath,
} = await import('../../src/domains/medstudyhub/engine/medStudyCompetencyGraphEngine.ts')

const targetId = 'med-cv-04-acute-hfref-management'

// 1. Fresh learner: only root node unlocked, target blocked
const fresh = evaluateMedStudyCompetencyPath({ targetConceptId: targetId, learnerRecords: [] })
assert.equal(fresh.ok, true)
assert.equal(fresh.isTargetUnlocked, false)
assert.equal(fresh.isTargetMastered, false)
assert.deepEqual(fresh.topologicalStudyOrder, [
  'med-cv-01-sarcomere-ultrastructure',
  'med-cv-02-excitation-contraction-cicr',
  'med-cv-03-frank-starling-pv-loop',
  'med-cv-04-acute-hfref-management',
])

// 2. Mastering all prerequisites unlocks target and reduces remaining study minutes
const ready = evaluateMedStudyCompetencyPath({
  targetConceptId: targetId,
  learnerRecords: [
    { conceptId: 'med-cv-01-sarcomere-ultrastructure', highestScoreFraction: 0.85, verifiedAtIso: 'self-reported' },
    { conceptId: 'med-cv-02-excitation-contraction-cicr', highestScoreFraction: 0.85, verifiedAtIso: 'self-reported' },
    { conceptId: 'med-cv-03-frank-starling-pv-loop', highestScoreFraction: 0.85, verifiedAtIso: 'self-reported' },
  ],
})
assert.equal(ready.ok, true)
assert.equal(ready.isTargetUnlocked, true)
assert.equal(ready.isTargetMastered, false)
assert.equal(ready.remainingStudyMinutes, CANONICAL_MEDSTUDY_CURRICULUM_NODES[targetId].estimatedStudyMinutes)

// 3. UI wiring & account-scoped storage verification
const root = process.cwd()
const panel = readFileSync(resolve(root, 'src/components/medstudy/MedStudyCompetencyDagPanel.tsx'), 'utf8')
const hub = readFileSync(resolve(root, 'src/pages/medstudy/MedStudyHub.tsx'), 'utf8')
assert.match(hub, /<MedStudyCompetencyDagPanel \/>/)
assert.match(panel, /evaluateMedStudyCompetencyPath/)
assert.match(panel, /readToolkitStorage/)
assert.match(panel, /writeToolkitStorage/)
assert.match(panel, /key=\{scope\?\.token \?\? 'anonymous'\}/)
assert.match(panel, /clinically_reviewed=false/)
assert.match(panel, /to="\/tubuh\?node=heart"/)
assert.doesNotMatch(panel, /localStorage\./)
assert.doesNotMatch(panel, /Object\.hasOwn/)

console.log('medstudy-competency-dag-ui: PASS (SKDI × L0-L8 DAG gating + MedStudyHub wiring + account-scoped persistence)')
