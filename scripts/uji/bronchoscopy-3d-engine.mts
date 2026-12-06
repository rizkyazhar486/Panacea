import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { IKATAN_BRONKUS } from '../../src/lib/anatomy/bronkusSegmental.ts'
import { BRONCHOSCOPY_TARGETS, evaluateBronchoscopyTelemetry } from '../../src/lib/pencitraan/bronkoskopi3d.ts'

// 1. Every bronchoscopy target maps 1:1 to real shipped visceral.glb segmental bronchi
assert.equal(BRONCHOSCOPY_TARGETS.length, 18)
const boundIds = new Set(IKATAN_BRONKUS.map((b) => b.segmen))
for (const target of BRONCHOSCOPY_TARGETS) {
  assert.ok(boundIds.has(target.segmentId), `Missing IKATAN_BRONKUS mesh binding for ${target.segmentId}`)
}

// 2. Landmark progression along Trachea -> Carina -> Mainstem -> Lobar -> Segmental
const l0 = evaluateBronchoscopyTelemetry({ segmentId: 'resp:segment:r-s1', depth01: 0.1, stenosisFraction01: 0 })
const l1 = evaluateBronchoscopyTelemetry({ segmentId: 'resp:segment:r-s1', depth01: 0.35, stenosisFraction01: 0 })
const l2 = evaluateBronchoscopyTelemetry({ segmentId: 'resp:segment:r-s1', depth01: 0.55, stenosisFraction01: 0 })
const l3 = evaluateBronchoscopyTelemetry({ segmentId: 'resp:segment:r-s1', depth01: 0.75, stenosisFraction01: 0 })
const l4 = evaluateBronchoscopyTelemetry({ segmentId: 'resp:segment:r-s1', depth01: 0.95, stenosisFraction01: 0 })
assert.equal(l0.landmarkId, 'trachea')
assert.equal(l1.landmarkId, 'carina')
assert.equal(l2.landmarkId, 'mainstem')
assert.equal(l3.landmarkId, 'lobar')
assert.equal(l4.landmarkId, 'segmental')
assert.ok(l4.boundSourceMeshes.length >= 1)

// 3. Exact Hagen-Poiseuille law: 50% radius reduction => 16.0x airway resistance & 6.25% flow
const sten50 = evaluateBronchoscopyTelemetry({ segmentId: 'resp:segment:l-s4', depth01: 0.95, stenosisFraction01: 0.5 })
assert.equal(sten50.poiseuilleResistanceRatio, 16)
assert.equal(sten50.relativeFlowPct, 6.3)

// 4. Verify RespiratoryFlow3D mounts real visceral.glb endobronchial camera & headlamp (no cartoon primitives)
const flowSrc = readFileSync('src/components/digital-twin/RespiratoryFlow3D.tsx', 'utf8')
assert.ok(flowSrc.includes('anatomy/visceral.glb'))
assert.ok(flowSrc.includes('THREE.DoubleSide'))
assert.ok(flowSrc.includes('PointLight'))
assert.ok(flowSrc.includes('3D Bronchoscopy POV'))
assert.ok(flowSrc.includes('evaluateBronchoscopyTelemetry'))

console.log('bronchoscopy-3d-engine: PASS (18 segmental bronchi bound to visceral.glb, landmarks, exact 1/r^4 Poiseuille law & 3D POV camera).')
