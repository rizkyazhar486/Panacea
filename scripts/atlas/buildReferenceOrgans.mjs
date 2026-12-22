// Reproducible BodyParts3D 4.0 is_a OBJ -> glTF 2.0 binary (.glb) packager.
// Preserves Float32 metre coords (x/1000, z/1000, -y/1000), topology, FMA/Rep IDs, and OBJ SHA-256.
// Usage: node scripts/atlas/buildReferenceOrgans.mjs <path-to-isa_BP3D_4.0_obj_99>
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const srcDir = process.argv[2]
if (!srcDir) throw new Error('Expected BodyParts3D 4.0 is_a OBJ directory as argv[2]')

const CC_BY_SA_21_JP = 'https://creativecommons.org/licenses/by-sa/2.1/jp/'
const COPYRIGHT = 'BodyParts3D, (c) The Database Center for Life Science licensed under CC Attribution-Share Alike 2.1 Japan'
const lin = (hex) => [0, 2, 4].map((o) => Number(Math.pow(parseInt(hex.slice(o + 1, o + 3), 16) / 255, 2.2).toFixed(4))).concat(1)

const P = Object.fromEntries([
  ['pancreas', '#d69c4a'], ['duct', '#26b38f'], ['gallbladder', '#489143'], ['stomach', '#c9685c'],
  ['duodenum', '#cf735e'], ['colon', '#b0584e'], ['ileum', '#cc7968'], ['jejunum', '#d68772'],
  ['esophagus', '#bd5e59'], ['appendix', '#9e484d'], ['brainstem', '#caa890'], ['cerebellum', '#b3746b'],
  ['limbic', '#845ec2'], ['thalamus', '#a66e8e'], ['neuroendocrine', '#e89b2d'], ['thymus', '#c98d64'],
  ['prostate', '#ba636c'], ['vesicle', '#cf8c54'], ['testis', '#c47568'], ['epididymis', '#8f6299'], ['urethra', '#b57c62'],
].map(([k, h]) => [k, lin(h)]))

const RULES = {
  'pancreas-ducts': [[/duct/i, 'duct'], [/gallbladder/i, 'gallbladder'], [/duodenum/i, 'duodenum'], [/./, 'pancreas']],
  'brainstem-limbic': [[/hypothalamus|pituitary|pineal/i, 'neuroendocrine'], [/hippocampus|amygdala/i, 'limbic'], [/thalamus/i, 'thalamus'], [/cerebellum/i, 'cerebellum'], [/./, 'brainstem']],
  'intestinal-tract': [[/esophagus/i, 'esophagus'], [/stomach/i, 'stomach'], [/duodenum/i, 'duodenum'], [/jejunum/i, 'jejunum'], [/ileum/i, 'ileum'], [/appendix/i, 'appendix'], [/./, 'colon']],
  thymus: [[/./, 'thymus']],
  'male-reproductive': [[/prostate/i, 'prostate'], [/urethra/i, 'urethra'], [/seminal/i, 'vesicle'], [/epididymis/i, 'epididymis'], [/./, 'testis']],
}
const colorFor = (packId, name) => P[(RULES[packId].find(([re]) => re.test(name)) ?? [null, 'testis'])[1]]

function parseObj(filePath) {
  const bytes = readFileSync(filePath), text = bytes.toString('utf8')
  if (!text.includes('Creative Commons Attribution-Share Alike 2.1 Japan')) throw new Error(`Missing CC BY-SA 2.1 JP header in ${filePath}`)
  const field = (k) => text.match(new RegExp(`^# ${k} : (.*)$`, 'm'))?.[1]?.trim() ?? ''
  const v = [], idx = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const [, xs, ys, zs] = line.trim().split(/\s+/)
      const x = Math.fround(Number(xs) / 1000), y = Math.fround(Number(zs) / 1000), z = Math.fround(-Number(ys) / 1000)
      v.push(x, y, z)
      if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x
      if (y < min[1]) min[1] = y; if (y > max[1]) max[1] = y
      if (z < min[2]) min[2] = z; if (z > max[2]) max[2] = z
    } else if (line.startsWith('f ')) {
      const f = line.trim().split(/\s+/).slice(1)
      if (f.length !== 3) throw new Error(`Non-triangle face in ${filePath}`)
      for (const tok of f) idx.push(Number(tok.split('/')[0]) - 1)
    }
  }
  return {
    sourceId: field('File ID'), representation: field('Representation ID'), concept: field('Concept ID'), name: field('English name'),
    sha256: createHash('sha256').update(bytes).digest('hex'), positions: new Float32Array(v),
    indices: v.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), min, max,
  }
}

const pad4 = (buf) => (buf.length % 4 === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4))]))

function buildGlb(packId, fileIds, sideBasis) {
  const parsed = fileIds.map((id) => parseObj(join(srcDir, `${id}.obj`)))
  const conceptCounts = new Map()
  for (const p of parsed) conceptCounts.set(p.concept, (conceptCounts.get(p.concept) ?? 0) + 1)

  const chunks = [], bufferViews = [], accessors = [], materials = [], matByKey = new Map(), meshes = [], nodes = []
  let byteOffset = 0
  const pushBuf = (arr, target) => {
    const raw = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), padded = pad4(raw), vi = bufferViews.length
    bufferViews.push({ buffer: 0, byteOffset, byteLength: raw.length, target })
    chunks.push(padded); byteOffset += padded.length; return vi
  }

  for (let i = 0; i < parsed.length; i++) {
    const p = parsed[i]
    const posAcc = accessors.push({ bufferView: pushBuf(p.positions, 34962), componentType: 5126, count: p.positions.length / 3, type: 'VEC3', min: p.min, max: p.max }) - 1
    const idxAcc = accessors.push({ bufferView: pushBuf(p.indices, 34963), componentType: p.indices instanceof Uint32Array ? 5125 : 5123, count: p.indices.length, type: 'SCALAR' }) - 1
    const rgba = colorFor(packId, p.name), key = rgba.join(',')
    let matIdx = matByKey.get(key)
    if (matIdx === undefined) {
      matIdx = materials.push({ name: `${packId}_${materials.length}`, pbrMetallicRoughness: { baseColorFactor: rgba, metallicFactor: 0, roughnessFactor: 0.48 }, doubleSided: true }) - 1
      matByKey.set(key, matIdx)
    }
    const extras = { concept: p.concept, sourceId: p.sourceId, representation: p.representation, sha256: p.sha256 }
    if (sideBasis && conceptCounts.get(p.concept) === 2 && !/\b(left|right)\b/i.test(p.name)) {
      extras.inferredSide = (p.min[0] + p.max[0]) / 2 >= 0 ? 'left' : 'right'
      extras.sideBasis = sideBasis
    }
    meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: posAcc }, indices: idxAcc, material: matIdx }] })
    nodes.push({ name: p.name, mesh: i, extras })
  }

  const gltf = {
    asset: { version: '2.0', copyright: COPYRIGHT, extras: { license: CC_BY_SA_21_JP, source: 'BodyParts3D 4.0 is_a', transform: 'mm to m, (x,z,-y)' } },
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength: byteOffset }],
  }
  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8')
  if (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(4 - (jsonBuf.length % 4), 0x20)])
  const binBuf = Buffer.concat(chunks), header = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8)
  header.write('glTF', 0, 'ascii'); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + jsonBuf.length + binBuf.length, 8)
  jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  const out = Buffer.concat([header, jh, jsonBuf, bh, binBuf]), outPath = join('public/organs-atlas', `${packId}.glb`)
  writeFileSync(outPath, out)
  console.log(`${outPath}: ${parsed.length} meshes, ${parsed.reduce((s, p) => s + p.indices.length / 3, 0)} tris, ${out.length} bytes`)
}

const smallIntestineIds = readdirSync(srcDir).filter((f) => /^FJ\d+M?\.obj$/.test(f)).sort().filter((f) => {
  const name = readFileSync(join(srcDir, f), 'utf8').slice(0, 700).match(/^# English name : (.*)$/m)?.[1]?.trim() ?? ''
  return /^(Proximal|Middle|Distal) part of (jejunum|ileum)$/.test(name)
}).map((f) => f.replace(/\.obj$/, ''))

buildGlb('pancreas-ducts', ['FJ2629', 'FJ2630', 'FJ2573', 'FJ2817', 'FJ3079', 'FJ3080', 'FJ3096', 'FJ3123'])
buildGlb('brainstem-limbic', ['FJ1770', 'FJ1817', 'FJ1775', 'FJ1822', 'FJ1769', 'FJ1831', 'FJ1781', 'FJ1830', 'FJ1760', 'FJ1808', 'FJ1782', 'FJ1827', 'FJ1759', 'FJ1807', 'FJ1753', 'FJ1829', 'FJ1795', 'FJ1796'], 'BodyParts3D source X sign against 6 labeled bilateral diencephalon/limbic meshes')
buildGlb('intestinal-tract', ['FJ2563', 'FJ2564', 'FJ2573', ...smallIntestineIds, 'FJ2565', 'FJ2566', 'FJ2572', 'FJ2567', 'FJ2571'])
buildGlb('thymus', ['FJ3150', 'FJ3151'])
buildGlb('male-reproductive', ['FJ3139', 'FJ3148', 'FJ3137', 'FJ3143', 'FJ3136', 'FJ3141', 'FJ3138', 'FJ3142'])
