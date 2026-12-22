import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { barisAsal, catatanModel, daftarModelRujukan, jalurModel, modelRujukan } from '../../src/lib/organModels.ts'

const lambung = modelRujukan('stomach')
assert.equal(lambung?.id, 'stomach')
assert.equal(lambung?.sumber, 'bodyparts3d')
assert.equal(jalurModel(lambung!), 'organs-atlas/stomach.glb')

const jantung = modelRujukan('heart')
assert.equal(jantung?.id, 'jantung-ruang')
assert.equal(jantung?.berkas, 'atlas/jantung-ruang.glb')
assert.equal(jantung?.sumber, 'hubmap')
assert.equal(jalurModel(jantung!), 'atlas/jantung-ruang.glb')
assert.equal(modelRujukan('jantung-ruang')?.focusKey, 'heart')
assert.match(catatanModel(jantung!), /Visible Human female heart/)
assert.doesNotMatch(catatanModel(jantung!), /BodyParts3D 4\.0/)
assert.doesNotMatch(jalurModel(jantung!), /organs\/heart/)

const paru = modelRujukan('lungs')
assert.equal(paru?.berkas, 'atlas/paru.glb')
assert.equal(paru?.sumber, 'z-anatomy')
assert.match(catatanModel(paru!), /Z-Anatomy/)
assert.equal(barisAsal(paru!), '13 structures · Z-Anatomy · not this person · revision unpinned')
assert.doesNotMatch(barisAsal(paru!), /CC BY/)
assert.doesNotMatch(catatanModel(paru!), /AI-generated/)

const hati = modelRujukan('liver')
assert.equal(hati?.id, 'bilier')
assert.equal(hati?.label, 'Liver & biliary')
assert.match(catatanModel(hati!), /liver, biliary tree and pancreas/)
assert.doesNotMatch(jalurModel(hati!), /gastro/)

assert.equal(modelRujukan(''), undefined)
assert.equal(modelRujukan('not-an-organ'), undefined)
assert.equal(modelRujukan('brain'), undefined, 'the nerve module is not a brain')

const daftar = daftarModelRujukan()
assert.deepEqual(daftar.slice(0, 3).map((m) => m.label), ['Heart', 'Lungs', 'Liver & biliary'])
assert.equal(daftar.find((m) => m.focusKey === 'kidneys')?.label, 'Kidney & urinary tract')
assert.equal(modelRujukan('skin')?.berkas, 'atlas/kulit.glb')
assert.equal(modelRujukan('breast')?.berkas, 'atlas/payudara.glb')
assert.ok(daftar.some((m) => m.id === 'stomach'))
assert.ok(daftar.some((m) => m.id === 'obgin'))
assert.equal(daftar.some((m) => m.sumber === 'ai'), false)
assert.match(catatanModel(daftar.find((m) => m.id === 'obgin')!), /female pelvis/)

const layar = readFileSync(new URL('../../src/pages/bodyhub/BodyExplorer.tsx', import.meta.url), 'utf8')
assert.match(layar, /id="organ-dekat"/, 'the organ close-up row sits above the atlas viewer')
assert.match(layar, /Organ close-up/)
assert.match(layar, /Whole body/, 'the organ view can return to the same body')
assert.match(layar, /modelDekat \?/, 'the organ mesh replaces the body only after an organ with a reference cut is chosen')
assert.match(layar, /barisAsal\(modelDekat\)/, 'the first screen keeps provenance to one line')
assert.match(readFileSync(new URL('../../src/components/digital-twin/OrganModel3D.tsx', import.meta.url), 'utf8'), /computeVertexNormals/, 'close-up shading follows the mesh instead of flat facets')

console.log('model-rujukan: heart, lungs and liver use shipped atlas cuts; AI meshes do not')

// The dental cut is the direct OBJ adaptation, with its own ShareAlike terms.
const teeth = modelRujukan('dentition')
assert.equal(teeth?.sumber, 'bodyparts3d')
assert.equal(teeth?.jumlahBagian, 30)
assert.match(barisAsal(teeth!), /laki-laki dewasa/)
assert.match(catatanModel(teeth!), /CC BY-SA 2.1 JP/)
const file = readFileSync(new URL('../../public/' + jalurModel(teeth!), import.meta.url))
assert.equal(file.toString('ascii', 0, 4), 'glTF')
assert.equal(file.readUInt32LE(8), file.length)
const glb = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
assert.equal(glb.asset.extras.license, 'https://creativecommons.org/licenses/by-sa/2.1/jp/')
assert.equal(glb.nodes.length, 30)
assert.equal(glb.meshes.length, 30)
for (const [i, part] of glb.nodes.entries()) {
  assert.equal(part.extras.sourceId, 'FJ' + (1252 + i))
  assert.match(part.extras.concept, /^FMA\d+$/)
  assert.match(part.extras.sha256, /^[a-f0-9]{64}$/)
  assert.match(part.name, i < 2 ? /^Gingiva of (upper|lower) jaw$/ : / tooth$/)
  assert.equal(part.mesh, i)
}

const orbit = modelRujukan('orbital-nerves')
assert.equal(orbit?.jumlahBagian, 28)
assert.match(barisAsal(orbit!), /laki-laki dewasa/)
const data = readFileSync(new URL('../../public/' + jalurModel(orbit!), import.meta.url))
const atlas = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
assert.equal(atlas.asset.extras.license, glb.asset.extras.license)
assert.equal(atlas.nodes.length, 28)
const concepts = new Set<string>()
const sides = new Set<string>()
const inferred: string[][] = []
for (const node of atlas.nodes) {
  if (node.extras.concept === 'FMA7041') {
    inferred.push([node.extras.sourceId, node.extras.inferredSide])
    assert.equal(node.name, 'Short ciliary nerve')
    assert.equal(node.extras.representation, 'BP6623')
    assert.match(node.extras.sideBasis, /X sign/)
    const position = atlas.meshes[node.mesh].primitives[0].attributes.POSITION
    const bounds = atlas.accessors[position]
    assert.ok(node.extras.inferredSide === 'left' ? bounds.min[0] > 0 : bounds.max[0] < 0)
    continue
  }
  assert.equal(node.extras.inferredSide, undefined)
  assert.match(node.name, /left|right/i)
  const left = /left/i.test(node.name)
  sides.add(node.name)
  assert.match(node.extras.concept, /^FMA\d+$/)
  concepts.add(node.extras.concept)
  const position = atlas.meshes[node.mesh].primitives[0].attributes.POSITION
  const bounds = atlas.accessors[position]
  assert.ok(left ? bounds.min[0] > 0 : bounds.max[0] < 0)
}
assert.deepEqual(inferred.sort(),
  [['FJ1319', 'left'], ['FJ1370', 'right']])
assert.equal(concepts.size, 26)
assert.equal(sides.size, 26)
for (const name of sides) {
  const opposite = name.replace(/left|right/gi, side =>
    ({ Left: 'Right', Right: 'Left', left: 'right', right: 'left' })[side as 'Left' | 'Right' | 'left' | 'right'])
  assert.ok(sides.has(opposite), opposite)
}
