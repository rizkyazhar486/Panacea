// Builds public/anatomy/sensory.glb: the sense organs of the head (eye, ear, nose, throat) lifted out of the
// system atlas files, so the atlas can keep them on the stage at every depth without downloading whole systems.
//
// Nothing is modelled here. Every triangle is copied from the Z-Anatomy derived GLBs in public/anatomy
// (CC BY-SA 4.0, see CREDITS.txt); only three things change, each stated below:
//   1. Conceptual shells drawn over the eye ("Anterior segment of eyeball", equator, meridians, axes) are left
//      out. They are regions, not tissue, and as opaque surfaces they hid the iris behind a white ball.
//   2. The clear media of the eye (cornea, aqueous chamber, lens, vitreous) are made see-through, so the iris
//      and pupil are visible through the cornea as they are in life. Colours stay those of the source files.
//   3. Each node records the system file it came from (extras.source), so a tap still reports that system.
//
// Run: node scripts/bangun/ekstrak-organ-indera.mjs   (deterministic; re-running rewrites the same bytes)

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { MeshoptEncoder } from 'meshoptimizer'

const ANATOMY = fileURLToPath(new URL('../../public/anatomy/', import.meta.url))
const OUT = `${ANATOMY}sensory.glb`

/** Source file -> node names (side suffix ".l"/".r" optional) whose whole subtree is a sense organ. */
const PICK = {
  nervous: [
    'Cornea', 'Iris', 'Lens', 'Vitreous body', 'Retina', 'Sclera', 'Anterior chamber of eyeball',
    'Suspensory ligament of eyeball',
    'Lacrimal gland', 'Lacrimal sac', 'Lacrimal canaliculus', 'Ampulla of lacrimal canaliculus', 'Nasolacrimal duct',
    'Cochlea', 'Vestibule', 'Tympanic membrane', 'Auditory tube',
  ],
  surface: [
    'Helix', 'Antihelix', 'Crura of antihelix', 'Fossa antihelica', 'Scapha', 'Eminentia scaphae', 'Triangular fossa',
    'Eminentia fossae triangularis', 'Tragus', 'Antitragus', 'Anterior notch of auricle', 'Apex of auricle',
    'Auricular tubercle', 'Concha of auricle', 'Cavity of concha', 'Cymba conchae', 'Eminentia conchae',
    'Lobule of auricle', 'Posterior auricular groove',
  ],
  visceral: [
    'Mucosa of nasal cavity', 'Nasopharynx', 'Oropharynx', 'Laryngopharynx', 'Soft palate', 'Uvula of palate',
    'Tongue', 'Epiglottis',
  ],
  lymphoid: ['Palatine tonsil'],
}
/** Regions drawn over the globe, not tissue (change 1). Their children (e.g. the aqueous chamber) are kept. */
const SHELL = /^(Anterior segment|Posterior segment|Equator|Meridians|External axis|Internal axis) of eyeball/
/** Clear media of the eye and how much of the surface stays visible (change 2). */
// Both faces of each surface are drawn and the cornea catches the studio lights, so even 8% left a white film over
// the iris in the browser; these values were chosen by looking at the rendered eye, not measured. The lens and
// vitreous sit behind the pupil, which is dark in life: kept faint so the pupil does not read as a white disc.
const CLEAR = [
  [/^Cornea/, 0.04],
  [/^Anterior chamber of eyeball/, 0.02],
  [/^Lens/, 0.06],
  [/^Vitreous body/, 0.04],
]

/** Steps per mesh along its longest side: 4095 keeps a 10 cm part under 25 µm per step and packs tightly. */
const STEPS = 4095

const baseName = (n) => n.replace(/\.[lr]$/, '')

async function load(file) {
  const bytes = readFileSync(`${ANATOMY}${file}.glb`)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  const nodes = gltf.parser.json.nodes
  gltf.scene.traverse((o) => {
    const i = gltf.parser.associations.get(o)?.nodes
    if (i !== undefined && nodes[i]?.name) o.userData.originalName = nodes[i].name
  })
  gltf.scene.updateMatrixWorld(true)
  return gltf.scene
}

/** Every mesh of the picked subtrees, with the anatomical name of the node that owns it. */
function collect(scene, source, names, shells) {
  const wanted = new Set(names)
  const out = []
  const visit = (obj, inside) => {
    const name = obj.userData.originalName
    if (name !== undefined && SHELL.test(name)) shells.add(name)
    const picked = inside || (name !== undefined && wanted.has(baseName(name)))
    if (picked && obj.isMesh) {
      let owner = obj
      while (owner && owner.userData.originalName === undefined) owner = owner.parent
      const ownerName = owner?.userData.originalName
      if (ownerName && !SHELL.test(ownerName)) out.push({ mesh: obj, name: ownerName, source })
    }
    for (const child of obj.children) visit(child, picked)
  }
  visit(scene, false)
  return out
}

/** World-space float positions/normals and triangle indices, winding fixed for mirrored (".l") nodes. */
function bake({ mesh }) {
  const g = mesh.geometry
  const pos = g.attributes.position
  const nrm = g.attributes.normal
  const world = mesh.matrixWorld
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(world)
  const p = new Float32Array(pos.count * 3)
  const n = new Float32Array(pos.count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(world)
    p.set([v.x, v.y, v.z], i * 3)
    if (nrm) v.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize()
    else v.set(0, 1, 0)
    n.set([v.x, v.y, v.z], i * 3)
  }
  const index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: pos.count }, (_, i) => i)
  if (world.determinant() < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
  }
  return { p, n, index, count: pos.count }
}

function materialKey(part) {
  const m = Array.isArray(part.mesh.material) ? part.mesh.material[0] : part.mesh.material
  const clear = CLEAR.find(([re]) => re.test(part.name))
  const alpha = clear ? clear[1] : 1
  const c = m.color ?? new THREE.Color(1, 1, 1)
  const round = (x) => Math.round(x * 1e4) / 1e4
  return {
    key: [c.r, c.g, c.b, alpha, m.roughness ?? 1, m.metalness ?? 0].map(round).join(','),
    def: {
      name: clear ? `Clear_${baseName(part.name).replace(/\W+/g, '_')}` : (m.name || 'Tissue'),
      doubleSided: true,
      ...(alpha < 1 ? { alphaMode: 'BLEND' } : {}),
      pbrMetallicRoughness: {
        baseColorFactor: [round(c.r), round(c.g), round(c.b), alpha],
        roughnessFactor: round(m.roughness ?? 1),
        metallicFactor: round(m.metalness ?? 0),
      },
    },
  }
}

async function main() {
  await MeshoptEncoder.ready
  const parts = []
  const shells = new Set()
  for (const [source, names] of Object.entries(PICK)) parts.push(...collect(await load(source), source, names, shells))
  parts.sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name))

  const baked = parts.map(bake)

  const json = {
    asset: { version: '2.0', generator: 'Panaceamed scripts/bangun/ekstrak-organ-indera.mjs', copyright: 'Z-Anatomy / BodyParts3D, CC BY-SA 4.0' },
    extensionsUsed: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ name: 'Sense organs', nodes: [0] }],
    // The viewer hides these nodes in the system files while this asset is on the stage, so nothing is drawn
    // twice and the shells (change 1) do not cover the eye there either.
    nodes: [{ name: 'Sense organs', children: [], extras: { replaces: [...new Set([...parts.map((p) => p.name), ...shells])].sort() } }],
    meshes: [], materials: [], accessors: [], bufferViews: [],
    buffers: [{ byteLength: 0 }, { byteLength: 0, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  }
  const chunks = []
  let packed = 0
  let virtual = 0
  const view = (raw, count, stride, mode, target, filter) => {
    const encoded = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, mode)
    const pad = (4 - (encoded.length % 4)) % 4
    json.bufferViews.push({
      buffer: 1, byteOffset: virtual, byteLength: raw.length, byteStride: target === 34962 ? stride : undefined, target,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: packed, byteLength: encoded.length, mode, ...(filter ? { filter } : {}), byteStride: stride, count } },
    })
    chunks.push(encoded, new Uint8Array(pad))
    packed += encoded.length + pad
    virtual += raw.length + ((4 - (raw.length % 4)) % 4)
    return json.bufferViews.length - 1
  }

  const materialIndex = new Map()
  parts.forEach((part, k) => {
    const src = baked[k]
    // Positions are whole steps inside the mesh's own box; its node carries the step and origin back to metres.
    const box = new THREE.Box3()
    for (let i = 0; i < src.p.length; i += 3) box.expandByPoint(new THREE.Vector3(src.p[i], src.p[i + 1], src.p[i + 2]))
    const step = Math.max(...box.getSize(new THREE.Vector3()).toArray(), 1e-6) / STEPS
    const [remap, unique] = MeshoptEncoder.reorderMesh(src.index, true, true)
    const positions = new Uint16Array(unique * 4)
    const normals = new Float32Array(unique * 4)
    for (let i = 0; i < src.count; i++) {
      const j = remap[i]
      if (j === 0xffffffff) continue
      for (let a = 0; a < 3; a++) {
        positions[j * 4 + a] = Math.round((src.p[i * 3 + a] - box.min.getComponent(a)) / step)
        normals[j * 4 + a] = src.n[i * 3 + a]
      }
    }
    const wide = unique > 65535
    const indices = wide ? new Uint32Array(src.index.length) : new Uint16Array(src.index.length)
    src.index.forEach((i, t) => { indices[t] = remap[i] })

    const lo = [0, 1, 2].map((a) => Math.min(...Array.from({ length: unique }, (_, i) => positions[i * 4 + a])))
    const hi = [0, 1, 2].map((a) => Math.max(...Array.from({ length: unique }, (_, i) => positions[i * 4 + a])))
    const accessor = (def) => json.accessors.push(def) - 1
    const pv = view(new Uint8Array(positions.buffer), unique, 8, 'ATTRIBUTES', 34962)
    // Normals as 8-bit octahedral pairs, the same filter the source files use.
    const nv = view(MeshoptEncoder.encodeFilterOct(normals, unique, 4, 8), unique, 4, 'ATTRIBUTES', 34962, 'OCTAHEDRAL')
    const iv = view(new Uint8Array(indices.buffer), indices.length, wide ? 4 : 2, 'TRIANGLES', 34963)
    const POSITION = accessor({ bufferView: pv, componentType: 5123, count: unique, type: 'VEC3', min: lo, max: hi })
    const NORMAL = accessor({ bufferView: nv, componentType: 5120, normalized: true, count: unique, type: 'VEC3' })
    const index = accessor({ bufferView: iv, componentType: wide ? 5125 : 5123, count: indices.length, type: 'SCALAR' })

    const { key, def } = materialKey(part)
    if (!materialIndex.has(key)) materialIndex.set(key, json.materials.push(def) - 1)
    json.meshes.push({ name: baseName(part.name), primitives: [{ attributes: { POSITION, NORMAL }, indices: index, material: materialIndex.get(key), mode: 4 }] })
    json.nodes[0].children.push(json.nodes.push({
      name: part.name, mesh: json.meshes.length - 1, translation: box.min.toArray(), scale: [step, step, step],
      extras: { source: part.source },
    }) - 1)
  })
  for (const v of json.bufferViews) if (v.byteStride === undefined) delete v.byteStride
  json.buffers[0].byteLength = packed
  json.buffers[1].byteLength = virtual

  const bin = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)))
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8)
  const chunk = (type, data) => {
    const h = Buffer.alloc(8)
    h.writeUInt32LE(data.length, 0)
    h.writeUInt32LE(type, 4)
    return Buffer.concat([h, data])
  }
  writeFileSync(OUT, Buffer.concat([header, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]))
  const tally = Object.fromEntries(Object.keys(PICK).map((s) => [s, parts.filter((p) => p.source === s).length]))
  console.log(`sensory.glb ${Buffer.byteLength(readFileSync(OUT))} bytes, ${parts.length} meshes`, tally)
}

await main()
