// Build multi-system educational GLB cuts directly from unmodified BodyParts3D 4.0 OBJ files.
// Preserves original triangle topology, mm->m axis transform (x, z, -y), exact FMA & FJ provenance,
// and raw OBJ SHA-256 digests under CC BY-SA 2.1 Japan.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC = process.argv[2]
if (!SRC) throw new Error('Usage: node scripts/atlas/buildBp3dReferenceCuts.mjs <isa_BP3D_4.0_obj_99_dir>')

const OUT_DIR = new URL('../../public/organs-atlas/', import.meta.url).pathname
mkdirSync(OUT_DIR, { recursive: true })

const COPYRIGHT = 'BodyParts3D, (c) The Database Center for Life Science licensed under CC Attribution-Share Alike 2.1 Japan'
const ASSET_EXTRAS = {
  license: 'https://creativecommons.org/licenses/by-sa/2.1/jp/',
  source: 'BodyParts3D 4.0 is_a',
  transform: 'mm to m, (x,z,-y)',
}

const CUTS = {
  'renal-vascular': [
    'FJ3147.obj', 'FJ3145.obj', 'FJ3146.obj', 'FJ3144.obj',
    'FJ2038.obj', 'FJ2046.obj', 'FJ3577.obj', 'FJ3477.obj',
    'FJ2042.obj', 'FJ2043.obj', 'FJ2045.obj', 'FJ2052.obj', 'FJ2049.obj', 'FJ2053.obj',
  ],
  'hepatobiliary-tree': [
    'FJ2816.obj', 'FJ2817.obj', 'FJ3079.obj', 'FJ3080.obj', 'FJ3096.obj', 'FJ3094.obj',
    'FJ1883.obj', 'FJ3071.obj', 'FJ3072.obj', 'FJ3088.obj', 'FJ3089.obj', 'FJ3103.obj', 'FJ3104.obj', 'FJ3108.obj', 'FJ3109.obj',
    'FJ1853.obj', 'FJ1893.obj', 'FJ1913.obj', 'FJ1914.obj', 'FJ3124.obj',
    'FJ3078.obj', 'FJ3081.obj', 'FJ3095.obj', 'FJ3117.obj', 'FJ1874.obj', 'FJ1924.obj', 'FJ1916.obj', 'FJ3077.obj',
    'FJ3075.obj', 'FJ3076.obj', 'FJ3091.obj', 'FJ3092.obj', 'FJ3106.obj', 'FJ3107.obj', 'FJ3114.obj', 'FJ3115.obj',
    'FJ2414.obj', 'FJ2415.obj', 'FJ2416.obj', 'FJ1867.obj', 'FJ3083.obj', 'FJ3084.obj', 'FJ3097.obj', 'FJ3098.obj', 'FJ3101.obj', 'FJ3118.obj', 'FJ3119.obj', 'FJ3121.obj',
  ],
  'endocrine-axis': [
    'FJ1795.obj', 'FJ1796.obj', 'FJ3130.obj', 'FJ3129.obj',
    'FJ2629.obj', 'FJ2630.obj',
    'FJ2209.obj', 'FJ2210.obj', 'FJ3467.obj', 'FJ3472.obj', 'FJ3584.obj', 'FJ3480.obj', 'FJ3580.obj',
  ],
  'cerebral-arteries': [
    'FJ1654.obj', 'FJ1654M.obj', 'FJ1655.obj', 'FJ1713.obj', 'FJ1713M.obj',
    'FJ1660.obj', 'FJ1660M.obj', 'FJ1658.obj', 'FJ1658M.obj',
    'FJ1723.obj', 'FJ1723M.obj', 'FJ1714.obj', 'FJ1714M.obj', 'FJ1721.obj', 'FJ1721M.obj',
    'FJ1672.obj', 'FJ1725.obj', 'FJ1725M.obj', 'FJ1726.obj', 'FJ1726M.obj',
    'FJ1683.obj', 'FJ1683M.obj', 'FJ1688.obj', 'FJ1688M.obj',
    'FJ1657.obj', 'FJ1657M.obj', 'FJ1656M.obj',
  ],
  'thymus-spleen': ['FJ2561.obj', 'FJ3150.obj', 'FJ3151.obj'],
}

const srgbToLinear = (hex) => [1, 3, 5].map((i) => Number(Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2).toFixed(4)))

function colorForName(name) {
  if (/arter|aorta/i.test(name)) return '#d94848'
  if (/portal vein/i.test(name)) return '#6e5bd6'
  if (/vein|tributary of.*vein/i.test(name)) return '#3e7cc9'
  if (/biliary|bile|duct|gallbladder/i.test(name)) return '#6ba34e'
  if (/kidney|ureter/i.test(name)) return '#b86858'
  if (/adrenal|pituitary|pineal|pancreas/i.test(name)) return '#e29e44'
  if (/spleen/i.test(name)) return '#9b4f78'
  if (/thymus/i.test(name)) return '#4da394'
  return '#c77d6f'
}

function parseObj(file) {
  const bytes = readFileSync(join(SRC, file))
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const text = bytes.toString('utf8')
  const field = (k) => text.match(new RegExp(`^# ${k} : (.*)$`, 'm'))?.[1]?.trim() ?? ''
  const rawConcept = field('Concept ID')
  const concept = /^FMA:?\d+$/.test(rawConcept) ? rawConcept.replace(':', '') : rawConcept
  const representation = field('Representation ID')
  const name = field('English name')
  const pos = []
  const idx = []
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/)
      pos.push(Math.fround(Number(x) / 1000), Math.fround(Number(z) / 1000), Math.fround(-Number(y) / 1000))
    } else if (line.startsWith('f ')) {
      const face = line.trim().split(/\s+/).slice(1)
      if (face.length !== 3) throw new Error(`Non-triangle face in ${file}`)
      idx.push(...face.map((s) => Number(s.split('/')[0]) - 1))
    }
  }
  return {
    sourceId: file.replace(/\.obj$/i, ''),
    concept,
    representation,
    name,
    sha256,
    pos: new Float32Array(pos),
    idx: new Uint32Array(idx),
  }
}

function writeCutGlb(cutId, parts) {
  const chunks = []
  const bufferViews = []
  const accessors = []
  const meshes = []
  const nodes = []
  const materials = []
  let offset = 0

  const appendView = (typed, target) => {
    const pad = (4 - (offset % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad }
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)
    chunks.push(buf)
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target })
    offset += buf.length
    return bufferViews.length - 1
  }

  for (const part of parts) {
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < part.pos.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        const v = part.pos[i + a]
        if (v < min[a]) min[a] = v
        if (v > max[a]) max[a] = v
      }
    }
    const posAcc = accessors.push({
      bufferView: appendView(part.pos, 34962),
      componentType: 5126,
      count: part.pos.length / 3,
      type: 'VEC3',
      min,
      max,
    }) - 1
    const idxAcc = accessors.push({
      bufferView: appendView(part.idx, 34963),
      componentType: 5125,
      count: part.idx.length,
      type: 'SCALAR',
    }) - 1
    const matIdx = materials.push({
      name: part.name,
      pbrMetallicRoughness: {
        baseColorFactor: [...srgbToLinear(colorForName(part.name)), 1],
        metallicFactor: 0,
        roughnessFactor: 0.45,
      },
      doubleSided: true,
    }) - 1
    const meshIdx = meshes.push({
      name: part.name,
      primitives: [{ attributes: { POSITION: posAcc }, indices: idxAcc, material: matIdx }],
    }) - 1
    nodes.push({
      name: part.name,
      mesh: meshIdx,
      extras: {
        concept: part.concept,
        sourceId: part.sourceId,
        representation: part.representation,
        sha256: part.sha256,
      },
    })
  }

  const bin = Buffer.concat(chunks)
  const json = {
    asset: { version: '2.0', generator: 'panacea buildBp3dReferenceCuts', copyright: COPYRIGHT, extras: ASSET_EXTRAS },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
    materials,
  }
  let jb = Buffer.from(JSON.stringify(json), 'utf8')
  if (jb.length % 4) jb = Buffer.concat([jb, Buffer.alloc(4 - (jb.length % 4), 0x20)])
  const bb = bin.length % 4 ? Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))]) : bin
  const hdr = Buffer.alloc(12)
  hdr.writeUInt32LE(0x46546c67, 0)
  hdr.writeUInt32LE(2, 4)
  hdr.writeUInt32LE(12 + 8 + jb.length + 8 + bb.length, 8)
  const jHdr = Buffer.alloc(8)
  jHdr.writeUInt32LE(jb.length, 0)
  jHdr.writeUInt32LE(0x4e4f534a, 4)
  const bHdr = Buffer.alloc(8)
  bHdr.writeUInt32LE(bb.length, 0)
  bHdr.writeUInt32LE(0x004e4942, 4)
  const out = Buffer.concat([hdr, jHdr, jb, bHdr, bb])
  writeFileSync(join(OUT_DIR, `${cutId}.glb`), out)
  return { cutId, parts: nodes.length, bytes: out.length, tris: parts.reduce((s, p) => s + p.idx.length / 3, 0) }
}

const summary = []
for (const [cutId, files] of Object.entries(CUTS)) {
  const parts = files.map(parseObj)
  summary.push(writeCutGlb(cutId, parts))
}
console.table(summary)
