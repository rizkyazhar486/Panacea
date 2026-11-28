// sensory.glb (scripts/bangun/ekstrak-organ-indera.mjs) is a set of copies, not new anatomy: every node must name the
// atlas file it came from and exist there by the same name, the viewer must be told which originals it stands in for,
// the eyeball's descriptive shells must stay out, and the clear media must be faint enough that a tap reaches the iris.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { PICK_MIN_OPACITY } from '../../src/domains/body-exposure/engine/atlas-stage/pickPolicy.ts'

interface GltfNode { name?: string; mesh?: number; children?: number[]; extras?: Record<string, unknown> }
interface Gltf {
  nodes: GltfNode[]
  meshes: { primitives: { material?: number }[] }[]
  materials: { name?: string; alphaMode?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }[]
}

function readGltf(file: string): Gltf {
  const bytes = readFileSync(new URL(`../../public/anatomy/${file}`, import.meta.url))
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, `${file} is a binary glTF`)
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as Gltf
}

const SOURCES = ['nervous', 'surface', 'visceral', 'lymphoid'] as const
const SHELL = /^(Anterior segment|Posterior segment|Equator|Meridians|External axis|Internal axis) of eyeball/
const CLEAR = /^(Cornea|Lens|Anterior chamber of eyeball|Vitreous body)/
const BYTE_BUDGET = 1_000_000

const sense = readGltf('sensory.glb')
const root = sense.nodes[0]
assert.equal(root.name, 'Sense organs')
const replaces = root.extras?.replaces
assert.ok(Array.isArray(replaces) && replaces.every((n) => typeof n === 'string'), 'root lists the originals it replaces')
const replaced = new Set(replaces as string[])

const sourceNames = new Map(SOURCES.map((key) => [key, new Set(readGltf(`${key}.glb`).nodes.map((n) => n.name))]))
const members = (root.children ?? []).map((i) => sense.nodes[i])
assert.ok(members.length >= 80, `expected the full eye/ear/nose/throat set, got ${members.length}`)

const perSource = new Map<string, number>()
for (const node of members) {
  const name = node.name ?? ''
  const source = node.extras?.source as string
  assert.ok(sourceNames.has(source as never), `${name}: extras.source "${source}" is one of ${SOURCES.join(', ')}`)
  assert.ok(sourceNames.get(source as never)!.has(name), `${name} exists by that name in ${source}.glb`)
  assert.ok(replaced.has(name), `${name} is listed in replaces, so the original is hidden while the copy shows`)
  assert.ok(!SHELL.test(name), `${name} is a descriptive shell of the eyeball, not a structure`)
  assert.equal(typeof node.mesh, 'number', `${name} carries geometry`)
  perSource.set(source, (perSource.get(source) ?? 0) + 1)

  if (CLEAR.test(name)) {
    for (const primitive of sense.meshes[node.mesh!].primitives) {
      const material = sense.materials[primitive.material!]
      const alpha = material.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1
      assert.equal(material.alphaMode, 'BLEND', `${name} is drawn see-through`)
      assert.ok(alpha < PICK_MIN_OPACITY, `${name} alpha ${alpha} lets a tap pass to what lies behind`)
    }
  }
}

for (const key of SOURCES) assert.ok((perSource.get(key) ?? 0) > 0, `some structure comes from ${key}.glb`)
for (const required of ['Iris.l', 'Iris.r', 'Cornea.l', 'Cochlea.l', 'Helix.l', 'Tongue', 'Epiglottis', 'Nasopharynx']) {
  assert.ok(members.some((n) => n.name === required), `${required} is in the set`)
}

const size = statSync(new URL('../../public/anatomy/sensory.glb', import.meta.url)).size
assert.ok(size <= BYTE_BUDGET, `sensory.glb ${size} bytes is within ${BYTE_BUDGET}`)

console.log(`atlas sense organs: ${members.length} copies from ${[...perSource].map(([k, v]) => `${k} ${v}`).join(', ')}, ${size} bytes`)
