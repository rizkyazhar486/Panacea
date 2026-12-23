import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const repoFile = (path: string) => new URL('../../' + path, import.meta.url)
const credits = readFileSync(repoFile('public/atlas/CREDITS.txt'), 'utf8')
const stage = readFileSync(repoFile('src/pages/bodyhub/CompleteOrganAtlasStage.tsx'), 'utf8')
const renderer = readFileSync(repoFile('src/components/digital-twin/OrganModel3D.tsx'), 'utf8')

for (const [sex, prefix, digest] of [
  ['female', 'VH_F', '8ac1228e4db8c07cbf9f6c6dc7ca522c5b8d61f641927233a29ae6609b577403'],
  ['male', 'VH_M', '733eef9ec169796196470e538dc248c4397bce0ff7ed679f7b7eb0bb9f185612'],
]) {
  const binary = readFileSync(repoFile(`public/atlas/renal-cortex-left-${sex}.glb`))
  assert.equal(binary.toString('ascii', 0, 4), 'glTF')
  assert.equal(binary.readUInt32LE(4), 2)
  assert.equal(binary.readUInt32LE(8), binary.length)
  assert.ok(binary.length < 1_600_000, 'bound the on-demand model transfer size')
  assert.equal(createHash('sha256').update(binary).digest('hex'), digest)
  assert.ok(credits.includes(digest))
  const gltf = JSON.parse(binary.toString('utf8', 20, 20 + binary.readUInt32LE(12))) as {
    nodes: { name: string; mesh?: number }[]
    meshes: { primitives: { indices: number; attributes: { POSITION: number } }[] }[]
    accessors: { count: number }[]
  }
  for (const feature of ['outer_cortex_of_kidney_L', 'renal_column_L']) {
    const node = gltf.nodes.find((item) => item.name === prefix + '_' + feature)
    assert.ok(node?.mesh !== undefined, `${sex}: ${feature} must be a source mesh`)
    const mesh = gltf.meshes[node.mesh]
    assert.ok(mesh?.primitives.some((part) => gltf.accessors[part.attributes.POSITION]?.count > 3
      && gltf.accessors[part.indices]?.count > 3))
  }
}
assert.match(credits, /CC BY 4.0/)
assert.match(stage, /visibleSourceNodes:.*outer_cortex_of_kidney_L.*renal_column_L/)
assert.match(stage, /No nephron geometry/)
// Isolation, missing-structure and picking behaviour are exercised on these same files in organ-picking.mts; here we
// only pin that the viewer uses that module and refuses a model with a missing source structure.
assert.match(renderer, /isolateSourceNodes\(group, sourceNodes\)/)
assert.match(renderer, /if \(missingSourceNodes\.length > 0\) \{\s*disposeOwnedObject3DResources\(group\)\s*group = null\s*setFatal\(/)
assert.match(renderer, /firstPickableHit\(raycaster\.intersectObject\(group, true\), clipPlaneRef\.current\)/)
console.log('renal cortex: two pinned HRA GLBs, four indexed cortical meshes, source and scope verified; no browser claim')
