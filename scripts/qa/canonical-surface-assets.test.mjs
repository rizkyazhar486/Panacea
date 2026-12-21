// Structural checks for the actual shipped GLBs. No claim of anatomical
// completeness, licensing, Meshopt decode success or rendered pixel coverage.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const read = name => readFileSync(new URL('../../public/bodyexposure/' + name, import.meta.url))
const matrix = JSON.parse(read('body_matrix.json'))
const tags = matrix.files.filter(key => key.endsWith('.surface')).map(key => key.split('.')[0])

function inspect(bytes) {
  assert.equal(bytes.toString('ascii',0,4),'glTF')
  assert.equal(bytes.readUInt32LE(4),2)
  assert.equal(bytes.readUInt32LE(8),bytes.length,'truncated GLB')
  assert.equal(bytes.toString('ascii',16,20),'JSON')
  const end = 20 + bytes.readUInt32LE(12)
  const data = JSON.parse(bytes.toString('utf8',20,end))
  assert.equal(bytes.readUInt32LE(end+4),0x004e4942)
  const size = bytes.readUInt32LE(end)
  assert.equal(end+8+size,bytes.length)
  assert.ok(data.buffers[0].byteLength <= size && !data.buffers[0].uri)
  function accessor(i) {
    const a = data.accessors[i]
    assert.ok(Number.isSafeInteger(a.count) && a.count >= 3)
    const view = data.bufferViews[a.bufferView]
    const source = view.extensions?.EXT_meshopt_compression ?? view
    const offset = source.byteOffset ?? 0
    assert.equal(source.buffer,0)
    assert.ok(offset >= 0 && source.byteLength > 0 && offset+source.byteLength <= data.buffers[0].byteLength)
    return a
  }
  const roots = data.scenes[data.scene ?? 0].nodes
  assert.ok(roots.length > 0)
  const ids = roots.map(index => {
    const node = data.nodes[index]
    const id = node.extras?.panacea_structure_id
    assert.ok(id && id.includes('.SURFACE.'), 'missing pickable surface identity')
    const stack = [index], visited = new Set()
    let triangles = 0
    while (stack.length) {
      const i = stack.pop()
      assert.ok(!visited.has(i))
      visited.add(i)
      const child = data.nodes[i]
      stack.push(...(child.children ?? []))
      if (child.mesh == null) continue
      for (const p of data.meshes[child.mesh].primitives) {
        assert.equal(p.mode ?? 4,4)
        const pos = accessor(p.attributes.POSITION)
        assert.equal(pos.type,'VEC3')
        assert.ok([0,1,2].every(k => Number.isFinite(pos.min[k]) && Number.isFinite(pos.max[k]) && pos.max[k] >= pos.min[k]))
        const count = p.indices == null ? pos.count : accessor(p.indices).count
        assert.equal(count % 3,0)
        triangles += count/3
        const material = data.materials[p.material]
        assert.equal(material.alphaMode ?? 'OPAQUE','OPAQUE')
        assert.equal(material.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1,1)
      }
    }
    assert.ok(triangles > 0,id)
    return id
  })
  assert.equal(new Set(ids).size,ids.length)
  return ids.sort()
}

test('known reference surfaces remain discoverable', () => {
  for (const sex of ['male','female']) {
    for (const prefix of ['adult','icrp_adult','pediatric_neonate','pediatric_infant','pediatric_child_5y','pediatric_child_10y','pediatric_adolescent']) {
      assert.ok(tags.includes(prefix+'_'+sex),prefix+'_'+sex)
    }
  }
})
for (const tag of tags) test('surface identity across detail levels · '+tag, t => {
  const inspectLod = lod => {
    const file = tag+'.surface.'+lod+'.glb'
    const bytes = read(file)
    const ids = inspect(bytes)
    t.diagnostic(file+' · '+ids.length+' roots · sha256 '+createHash('sha256').update(bytes).digest('hex'))
    return ids
  }
  const detail = inspectLod('LOD2')
  assert.deepEqual(inspectLod(matrix.light_lod?.[tag] ?? 'LOD3'),detail)
  if (tag === 'adult_male') assert.ok(detail.length >= 256)
})
test('truncated surface is rejected', () => {
  assert.throws(() => inspect(read('adult_male.surface.LOD2.glb').subarray(0,100)),/truncated GLB/)
})
