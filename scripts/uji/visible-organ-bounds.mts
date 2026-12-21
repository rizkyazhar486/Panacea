import assert from 'node:assert/strict'
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from 'three'
import { visibleOrganBounds } from '../../src/components/digital-twin/visibleOrganBounds.ts'

const scene = new Group()
scene.position.x = 12
const selected = new Mesh(new BoxGeometry(2, 2, 2))
selected.position.x = 2
selected.scale.x = 2
const filtered = new Mesh(selected.geometry)
filtered.position.x = 100
filtered.visible = false
const hiddenParent = new Group()
hiddenParent.visible = false
const hiddenChild = new Mesh(selected.geometry)
hiddenChild.position.x = -100
hiddenParent.add(hiddenChild)
scene.add(selected, filtered, hiddenParent)

assert.ok(new Box3().setFromObject(scene).getSize(new Vector3()).x > 100,
  'previous full-scene bounds include distant hidden structures')
assert.deepEqual(visibleOrganBounds(scene).getCenter(new Vector3()).toArray(), [14, 0, 0])
assert.deepEqual(visibleOrganBounds(scene).getSize(new Vector3()).toArray(), [4, 2, 2])
selected.visible = false
assert.equal(visibleOrganBounds(scene).isEmpty(), true)
selected.geometry.dispose()
console.log('Organ framing excludes hidden meshes and ancestors, preserving source transforms.')
