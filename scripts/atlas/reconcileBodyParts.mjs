// Offline audit. Run from repository root with the two extracted OBJ directories.
// Output contains asset IDs and public atlas identifiers only.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const folders = process.argv.slice(2)
if (folders.length !== 2) throw Error('Expected is_a and part_of OBJ directories')
const concepts = new Map()
const names = new Map()
const geometries = new Map()
function record(index, key, value) {
  if (!key) return
  if (!index.has(key)) index.set(key, new Set())
  index.get(key).add(value)
}
const normalize = name => name?.replaceAll('_', ' ').trim().toLowerCase()
const fma = id => /^FMA:?\d+$/.test(id) ? id.replace(':', '') : ''
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

// Absolute Float32 coordinates in metres. Ignore vertex order, face order and winding.
// No alignment, rescaling or fuzzy anatomical inference.
function signature(vertices, indices) {
  if (!indices.length || indices.length % 3) throw Error('Expected triangles')
  const faces = []
  for (let i = 0; i < indices.length; i += 3) {
    const face = [vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]]]
    if (face.includes(undefined)) throw Error('Invalid index')
    faces.push(face.sort().join(';'))
  }
  return digest(faces.sort().join('|'))
}
function point(x, y, z) {
  if (![x, y, z].every(Number.isFinite)) throw Error('Invalid coordinate')
  return [x, y, z].map(Math.fround).join(',')
}

const rows = []
const counts = new Set()
for (const folder of folders) {
  for (const file of readdirSync(folder).filter(f => /^FJ\d+M?\.obj$/.test(f)).sort()) {
    const bytes = readFileSync(join(folder, file))
    const text = bytes.toString()
    const field = key => text.match(new RegExp('^# ' + key + ' : (.*)$', 'm'))?.[1]?.trim()
    const vertices = []
    const indices = []
    for (const line of text.split('\n')) {
      if (line.startsWith('v ')) {
        const [, x, y, z] = line.trim().split(/\s+/)
        vertices.push(point(x / 1000, z / 1000, -y / 1000))
      } else if (line.startsWith('f ')) {
        const face = line.trim().split(/\s+/).slice(1)
        if (face.length !== 3) throw Error('Nontriangle in ' + file)
        indices.push(...face.map(s => Number(s.split('/')[0]) - 1))
      }
    }
    counts.add(indices.length)
    rows.push({ file, logic: field('Build-up logic'), name: field('English name'),
      id: fma(field('Concept ID')), sha256: digest(bytes), triangles: indices.length / 3,
      geometry: signature(vertices, indices) })
  }
}
console.error(rows.length, 'OBJ')
const body = 'public/bodyexposure'
for (const file of readdirSync(body).filter(f => /^ontology\..*\.json$/.test(f))) {
  const ontology = JSON.parse(readFileSync(join(body, file)))
  for (const [key, entry] of Object.entries(ontology.map)) {
    record(concepts, fma(entry.fma) || fma(entry.id), key)
    record(names, normalize(entry.label), key)
  }
}
// An ontology reference alone does not establish a rendered structure.
const relations = JSON.parse(readFileSync('src/domains/body-exposure/data/uberonAnatomyRelations.json'))
for (const target of Object.values(relations.targets)) {
  for (const term of target.terms) record(concepts, fma(term.fma), term.id)
  for (const edge of target.relations) {
    record(concepts, fma(edge.fromFma), edge.from)
    record(concepts, fma(edge.toFma), edge.to)
  }
}
const review = JSON.parse(readFileSync(join(body, 'adult_male.review.json')))
for (const row of review.rows) {
  const source = review.sources[row.at(-1)]
  const match = source?.match(/concept (FMA\d+)$/)
  if (match) record(concepts, match[1], row[0])
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
let files = 0
let meshes = 0
for (const dir of [body, 'public/anatomy', 'public/atlas', 'public/organs-atlas', 'public/cardio']) {
  for (const file of readdirSync(dir).filter(f => f.endsWith('.glb')).sort()) {
    const path = join(dir, file)
    const bytes = readFileSync(path)
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
    files++
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse(obj => {
      if (!obj.isMesh) return
      meshes++
      const index = gltf.parser.associations.get(obj)?.nodes
      const node = gltf.parser.json.nodes[index]
      const key = node?.extras?.panacea_structure_id || path + '#' + index
      record(concepts, fma(node?.extras?.concept), key)
      record(names, normalize(node?.name), key)
      record(names, normalize(node?.extras?.canonical_name), key)
      const geo = obj.geometry
      const pos = geo.attributes.position
      if (!counts.has(geo.index?.count ?? pos.count)) return
      const vertices = []
      const v = new Vector3()
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld)
        vertices.push(point(v.x, v.y, v.z))
      }
      const indices = geo.index?.array ?? vertices.map((_, i) => i)
      record(geometries, signature(vertices, indices), key)
    })
  }
}
console.error(files, 'GLB', meshes, 'mesh instances')
for (const row of rows) {
  console.log(JSON.stringify({ ...row, fmaHits: [...concepts.get(row.id) ?? []],
    geometryHits: [...geometries.get(row.geometry) ?? []], labelHits: [...names.get(normalize(row.name)) ?? []] }))
}
