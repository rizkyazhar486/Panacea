import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { daftarModelRujukan, modelRujukan } from '../../src/lib/organModels.ts'
import {
  CROSS_SCALE_BRIDGES,
  DEMOGRAPHIC_VARIATION_COVERAGE,
  WHOLE_BODY_SCALE_PATH,
  WHOLE_BODY_SYSTEM_COVERAGE,
  summarizeCoverageMatrix,
} from '../../src/domains/body-exposure/engine/wholeBodyCoverageMatrix.ts'
import { describeStructureKnowledge } from '../../src/domains/body-exposure/engine/structureKnowledge.ts'

const NEW_CUTS = [
  ['renal-vascular', 14, true],
  ['hepatobiliary-tree', 48, false],
  ['endocrine-axis', 13, true],
  ['cerebral-arteries', 27, true],
  ['thymus-spleen', 3, true],
] as const

for (const [id, expectedCount, checkSideX] of NEW_CUTS) {
  const model = modelRujukan(id)
  assert.ok(model, `${id} registered in modelRujukan`)
  assert.equal(model.jumlahBagian, expectedCount)
  const filePath = resolve(`public/organs-atlas/${id}.glb`)
  const size = statSync(filePath).size
  assert.ok(size > 10_000 && size < 1_800_000, `${id}.glb size out of budget: ${size}`)
  const buf = readFileSync(filePath)
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', id)
  assert.equal(buf.readUInt32LE(8), buf.length, id)
  const glb = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)))
  assert.equal(glb.asset.extras.license, 'https://creativecommons.org/licenses/by-sa/2.1/jp/', id)
  assert.equal(glb.nodes.length, expectedCount, id)
  assert.equal(glb.meshes.length, expectedCount, id)
  for (const mat of glb.materials) {
    assert.equal(mat.pbrMetallicRoughness.metallicFactor, 0, `${id} material must be dielectric`)
  }
  for (const node of glb.nodes) {
    assert.match(node.extras.concept, /^FMA\d+$/, `${id}:${node.name}`)
    assert.match(node.extras.sourceId, /^FJ\d+M?$/, `${id}:${node.name}`)
    assert.match(node.extras.sha256, /^[a-f0-9]{64}$/, `${id}:${node.name}`)
    if (checkSideX) {
      const bounds = glb.accessors[glb.meshes[node.mesh].primitives[0].attributes.POSITION]
      if (/\bLeft\b/i.test(node.name)) assert.ok(bounds.max[0] > 0 && bounds.min[0] > -0.02, `${id}:${node.name}`)
      if (/\bRight\b/i.test(node.name)) assert.ok(bounds.min[0] < 0 && bounds.max[0] < 0.02, `${id}:${node.name}`)
    }
  }
}

assert.equal(daftarModelRujukan().some((m) => m.id === 'renal-vascular'), true)
assert.equal(WHOLE_BODY_SYSTEM_COVERAGE.length, 13)
assert.equal(new Set(WHOLE_BODY_SYSTEM_COVERAGE.map((s) => s.id)).size, 13)
assert.deepEqual(
  WHOLE_BODY_SCALE_PATH.map((s) => s.id),
  ['tubuh', 'sistem', 'organ', 'suborgan', 'jaringan', 'sel', 'organel', 'dna_rna_molekul', 'unsur_ion', 'skema_kuantum'],
)
const quantum = WHOLE_BODY_SCALE_PATH.at(-1)!
assert.equal(quantum.status, 'skema')
assert.match(quantum.truthNote, /BUKAN rekaman pasien/)
assert.equal(CROSS_SCALE_BRIDGES.length, 2)
assert.equal(DEMOGRAPHIC_VARIATION_COVERAGE.find((d) => d.id === 'pregnancy')?.status, 'kosong')
assert.equal(DEMOGRAPHIC_VARIATION_COVERAGE.find((d) => d.id === 'toddler_2_3')?.status, 'kosong')
assert.equal(DEMOGRAPHIC_VARIATION_COVERAGE.find((d) => d.id === 'local_unverified_ai')?.status, 'izin_belum_jelas')
const summary = summarizeCoverageMatrix()
assert.equal(summary.totalSystems, 13)
assert.equal(summary.totalScaleSteps, 10)

for (const sample of [
  'Femur.l', 'Rectus femoris muscle.r', 'Left kidney', 'Pituitary gland', 'Spleen',
  'Right anterior cerebral artery', 'Hepatic portal vein', 'Heart', 'Left lung',
  'Stomach', 'Ovary', 'Skin', 'Right cornea',
]) {
  const k = describeStructureKnowledge(sample, null, { concept: 'FMA1', sourceId: 'FJ1' })
  assert.ok(k.location && k.functionSummary && k.mechanismSummary && k.scaleUp && k.citations.length >= 2, sample)
  assert.match(k.reviewStatus, /clinically_reviewed=false/)
}
assert.equal(describeStructureKnowledge('Heart').systemId, 'cardiovascular')
assert.equal(describeStructureKnowledge('Left adrenal gland').systemId, 'endocrine')
assert.equal(describeStructureKnowledge('Unmapped geometry').systemId, 'unknown')
const fallback = describeStructureKnowledge('', 'nervous')
assert.equal(fallback.systemId, 'nervous')

const body3d = readFileSync('src/components/bodyhub/Body3D.tsx', 'utf8')
const organ3d = readFileSync('src/components/digital-twin/OrganModel3D.tsx', 'utf8')
assert.match(body3d, /slicePlane !== 'none' && renderMode !== 'xray' && box/)
assert.match(body3d, /isolated\?: boolean/)
assert.match(body3d, /onRelativeZoomChange/)
assert.match(organ3d, /RoomEnvironment/)
assert.match(organ3d, /tissueShading/)
assert.match(organ3d, /describeStructureKnowledge/)
assert.match(organ3d, /data-organ-knowledge/)

console.log('astra-body-multiscale-and-assets: 5 BP3D GLBs, 13-system x 10-scale matrix, knowledge engine, and viewer polish PASS')
