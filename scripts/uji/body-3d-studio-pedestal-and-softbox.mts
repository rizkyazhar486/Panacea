import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tissueShading } from '../../src/domains/body-exposure/engine/tissueShading.ts'

const b3d = readFileSync(new URL('../../src/components/bodyhub/Body3D.tsx', import.meta.url), 'utf8')
const micro = readFileSync(new URL('../../src/pages/bodyhub/SemanticMicroscopeStage.tsx', import.meta.url), 'utf8')

// 1. Studio softbox panels baked into PMREM & grounded studio pedestal properly disposed
assert.ok(b3d.includes('RoomEnvironment'), 'Must retain RoomEnvironment base')
assert.ok(b3d.includes('panacea-studio-pedestal'), 'Must include subtle grounded studio floor pedestal')
assert.ok(b3d.includes('pedestalGeo.dispose()') && b3d.includes('pedestalMat.dispose()'), 'Pedestal GPU resources must dispose cleanly')
assert.ok(b3d.includes('ACESFilmicToneMapping'), 'Must render with ACES Filmic tone mapping')

// 2. Dielectric PBR invariants preserved (metalness always 0, elevated clearcoat & sheen)
for (const mat of ['Biceps muscle', 'Aorta artery', 'Liver organ', 'Skin surface', 'Femur bone']) {
  const s = tissueShading(mat)
  assert.equal(s.metalness, 0, `${mat} must remain dielectric (metalness 0)`)
  assert.ok(s.roughness > 0 && s.roughness <= 1)
}
assert.ok(tissueShading('Heart organ').clearcoat >= 0.7)
assert.ok(tissueShading('Deltoid muscle').sheen >= 0.7)

// 3. Direct bridge from microscope stage to real 3D WebGL tissue/cell stage
assert.ok(micro.includes('data-real-3d-histology-link="true"'))

console.log('body-3d-studio-pedestal-and-softbox: PASS')
