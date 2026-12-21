// Exercise the runtime glTF + Meshopt decoder on shipped surface buffers.
// This checks geometry readability, not anatomic fidelity or watertightness.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Box3, Vector3 } from 'three'

const read = name => readFileSync(new URL('../../public/bodyexposure/' + name, import.meta.url))
const matrix = JSON.parse(read('body_matrix.json'))
const shipped = readdirSync(new URL('../../public/bodyexposure/', import.meta.url))
  .filter(name => name.endsWith('.glb') && name.includes('.surface.'))
test('every shipped surface belongs to the matrix', () => {
  assert.ok(shipped.length > 0)
  for (const file of shipped) assert.ok(matrix.files.includes(file.split('.surface.')[0] + '.surface'), file)
})
const decoder = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

for (const key of matrix.files.filter(key => key.endsWith('.surface'))) {
  const tag = key.split('.')[0]
  const files = new Set([key + '.LOD2.glb', key + '.' + (matrix.light_lod?.[tag] ?? 'LOD3') + '.glb'])
  for (const name of shipped) if (name.startsWith(key + '.')) files.add(name)
  for (const file of files) {
    test('decode surface geometry · ' + file, async t => {
      const data = read(file)
      const { scene } = await decoder.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
      scene.updateMatrixWorld(true)
      const box = new Box3()
      const point = new Vector3()
      let triangles = 0
      let vertices = 0
      let boundaryEdges = 0
      let overusedEdges = 0
      scene.traverse(mesh => {
        if (!mesh.isMesh) return
        const { index, attributes: { position } } = mesh.geometry
        assert.equal(position.itemSize, 3)
        const count = index?.count ?? position.count
        assert.ok(count >= 3 && count % 3 === 0)
        for (let i = 0; i < position.count; i++) {
          point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
          if (![point.x, point.y, point.z].every(Number.isFinite)) assert.fail('invalid world vertex ' + i)
          box.expandByPoint(point)
        }
        if (index) {
          for (let i = 0; i < index.count; i++) {
            const j = index.getX(i)
            if (!Number.isInteger(j) || j < 0 || j >= position.count) assert.fail('invalid triangle index ' + j)
          }
        }
        // Per-primitive undirected index topology only. Split vertices at UV or
        // normal seams also create boundaries. Never treat this as a watertightness verdict.
        const uses = new Map()
        const at = i => index ? index.getX(i) : i
        const edge = (a, b) => {
          const id = Math.min(a, b) + ':' + Math.max(a, b)
          uses.set(id, (uses.get(id) ?? 0) + 1)
        }
        for (let i = 0; i < count; i += 3) {
          const a = at(i), b = at(i + 1), c = at(i + 2)
          edge(a, b)
          edge(b, c)
          edge(c, a)
        }
        for (const n of uses.values()) {
          if (n === 1) boundaryEdges++
          if (n > 2) overusedEdges++
        }
        triangles += count / 3
        vertices += position.count
        mesh.geometry.dispose()
        mesh.material.dispose()
      })
      const size = box.getSize(point).toArray()
      assert.ok(triangles > 0 && size.every(x => Number.isFinite(x) && x > 0))
      t.diagnostic(JSON.stringify({ file, vertices, triangles, boundaryEdges, overusedEdges, worldExtent: size }))
    })
  }
}
