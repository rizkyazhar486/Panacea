import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

function assertValidGlbGeometry(fileUrl, rel) {
  const buf = readFileSync(fileUrl)
  assert.ok(buf.byteLength >= 28, `GLB truncated: public/${rel}`)
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `Invalid glTF magic: public/${rel}`)
  assert.equal(buf.readUInt32LE(4), 2, `Unsupported glTF version: public/${rel}`)
  const totalLen = buf.readUInt32LE(8)
  assert.equal(totalLen, buf.byteLength, `GLB header length mismatch: public/${rel}`)
  const jsonLen = buf.readUInt32LE(12)
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `Missing JSON chunk: public/${rel}`)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const binHdr = 20 + jsonLen
  const binLen = buf.readUInt32LE(binHdr)
  assert.equal(buf.readUInt32LE(binHdr + 4), 0x004e4942, `Missing BIN chunk: public/${rel}`)
  assert.ok(binHdr + 8 + binLen <= buf.byteLength, `BIN chunk out of bounds: public/${rel}`)
  const binStart = binHdr + 8
  let totalTris = 0
  let meshNodes = 0
  for (const node of gltf.nodes ?? []) {
    if (node.mesh === undefined) continue
    const mesh = gltf.meshes?.[node.mesh]
    assert.ok(mesh?.primitives?.length > 0, `Empty mesh in public/${rel}`)
    meshNodes += 1
    for (const prim of mesh.primitives) {
      const pa = gltf.accessors?.[prim.attributes?.POSITION]
      assert.ok(pa && pa.count >= 3, `Missing POSITION accessor in public/${rel}`)
      const pbv = gltf.bufferViews?.[pa.bufferView]
      const po = binStart + (pbv.byteOffset ?? 0) + (pa.byteOffset ?? 0)
      assert.ok(po + pa.count * 12 <= binStart + binLen, `POSITION overflow in public/${rel}`)
      const pos = new Float32Array(buf.buffer.slice(buf.byteOffset + po, buf.byteOffset + po + pa.count * 12))
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < pos.length; i += 3) {
        for (let k = 0; k < 3; k += 1) {
          assert.ok(Number.isFinite(pos[i + k]), `Non-finite vertex in public/${rel}`)
          if (pos[i + k] < mn[k]) mn[k] = pos[i + k]
          if (pos[i + k] > mx[k]) mx[k] = pos[i + k]
        }
      }
      assert.ok(mx[0] > mn[0] && mx[1] > mn[1] && mx[2] > mn[2], `Degenerate 0-thickness bounds in public/${rel}`)
      if (prim.indices !== undefined) {
        const ia = gltf.accessors?.[prim.indices]
        assert.ok(ia && ia.count >= 3, `Empty indices in public/${rel}`)
        totalTris += ia.count / 3
      } else {
        totalTris += pa.count / 3
      }
    }
  }
  assert.ok(meshNodes >= 1 && totalTris >= 200, `Insufficient geometry (${meshNodes} meshes, ${totalTris} tris) in public/${rel}`)
  return { gltf, totalTris, meshNodes }
}

test('CompleteOrganAtlasStage wires 34 real shipped GLB cuts (Eye, Ear, ENT, Thyroid, Organs, HRA Skin/Lymphoid/Respiratory/Reproductive incl. Ovaries) existing on disk', () => {
  const src = readFileSync(new URL('../../src/pages/bodyhub/CompleteOrganAtlasStage.tsx', import.meta.url), 'utf8')
  const matches = [...src.matchAll(/berkas:\s*'([^']+\.glb)'/g)].map((m) => m[1])
  assert.equal(matches.length, 34, `Expected 34 GLB entries, found ${matches.length}`)
  for (const required of ['atlas/mata.glb', 'atlas/telinga.glb', 'atlas/tht.glb', 'atlas/tiroid.glb', 'atlas/imunologi.glb', 'atlas/lymph-node-male.glb', 'atlas/lymph-node-hra-female.glb', 'atlas/tonsil-left-male.glb', 'atlas/sternum-female.glb', 'atlas/thymus-hra-female.glb', 'atlas/spleen-hra-female.glb', 'atlas/endokrin.glb', 'atlas/jantung-ruang.glb', 'atlas/paru-hra-female.glb', 'atlas/trakea-hra-female.glb', 'atlas/laring-hra-female.glb', 'atlas/paru.glb', 'atlas/bilier.glb', 'atlas/nefrologi.glb', 'atlas/kulit-hra-vh-female.glb', 'atlas/uterus-hra-female.glb', 'atlas/ovary-hra-female-left.glb', 'atlas/ovary-hra-female-right.glb', 'atlas/fallopian-tube-hra-female-left.glb']) {
    assert.ok(matches.includes(required), `Missing required organ GLB ${required}`)
  }
  for (const rel of matches) {
    const fileUrl = new URL(`../../public/${rel}`, import.meta.url)
    assert.equal(existsSync(fileUrl), true, `Missing GLB file on disk: public/${rel}`)
    assertValidGlbGeometry(fileUrl, rel)
  }
  // Verify anatomical left/right orientation of HRA ovaries (patient-left = +X, patient-right = -X)
  const leftOv = assertValidGlbGeometry(new URL('../../public/atlas/ovary-hra-female-left.glb', import.meta.url), 'atlas/ovary-hra-female-left.glb')
  const rightOv = assertValidGlbGeometry(new URL('../../public/atlas/ovary-hra-female-right.glb', import.meta.url), 'atlas/ovary-hra-female-right.glb')
  assert.ok(leftOv.gltf.accessors[leftOv.gltf.meshes[0].primitives[0].attributes.POSITION].min[0] > 0, 'Left ovary must sit on patient-left (+X)')
  assert.ok(rightOv.gltf.accessors[rightOv.gltf.meshes[0].primitives[0].attributes.POSITION].max[0] < 0, 'Right ovary must sit on patient-right (-X)')
  assert.match(leftOv.gltf.asset?.copyright ?? '', /CC BY 4\.0/)
  assert.match(rightOv.gltf.asset?.copyright ?? '', /CC BY 4\.0/)
  assert.match(src, /data-complete-organ-atlas="v1"/)
  assert.match(src, /clinically_reviewed=false/)
})

test('CellularImmunology3DViewport renders 10 3D cellular/immune/antibody/cytokine/lipid specimens safely', () => {
  const src = readFileSync(new URL('../../src/pages/bodyhub/CellularImmunology3DViewport.tsx', import.meta.url), 'utf8')
  for (const id of ['erythrocyte', 'neutrophil', 'lymphocyte', 'macrophage', 'platelet', 'antibody_igg', 'cytokine_cascade', 'neuron', 'myocyte', 'lipid_bilayer']) {
    assert.ok(src.includes(`id: '${id}'`), `Missing cellular specimen ${id}`)
  }
  assert.match(src, /buatRendererAman/)
  assert.match(src, /mulaiLoopTerjaga/)
  assert.match(src, /renderer\.dispose\(\)/)
  assert.match(src, /data-cellular-immunology-3d="v1"/)
  assert.match(src, /clinically_reviewed=false/)
  assert.doesNotMatch(src, /\bctx\.filter\b/)
  assert.doesNotMatch(src, /\blocalStorage\b/)
  assert.doesNotMatch(src, /\bas any\b/)
})

test('CellLab, SemanticMicroscopeStage, MolecularChemistryStage & Projector connect all scales interactively', () => {
  const cellLab = readFileSync(new URL('../../src/pages/bodyhub/CellLab.tsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../../src/pages/bodyhub/SemanticMicroscopeStage.tsx', import.meta.url), 'utf8')
  const chem = readFileSync(new URL('../../src/pages/bodyhub/MolecularChemistryStage.tsx', import.meta.url), 'utf8')
  const proj = readFileSync(new URL('../../src/pages/bodyhub/UnifiedHumanSimulationProjector.tsx', import.meta.url), 'utf8')

  assert.match(cellLab, /CellularImmunology3DViewport/)
  assert.match(cellLab, /useState<Tab>\('atlas-sel'\)/)
  assert.match(cellLab, /cell-slice-depth/)
  assert.match(stage, /CompleteOrganAtlasStage/)
  assert.match(stage, /if \(scale === 'organ'\)/)
  assert.match(chem, /DNA Double Helix/)
  assert.match(chem, /setSelectedId\('cholesterol'\)/)
  assert.match(chem, /setSelectedId\('atp'\)/)
  assert.match(proj, /microscopic \|\| semanticZoom\.scale === 'organ'/)
  assert.match(proj, /microscopeAlreadyShowsDomain/)
  assert.match(proj, /detailStageRef/)
})

test('S-BIAD3785 respiratory GLBs exist with valid glTF headers, named nodes, micrometre units, and CC BY 4.0 provenance', () => {
  const cases = [
    { file: 'scale/cell-at2-pneumocyte-human.glb', nodes: ['AT2_Pneumocyte_HT2_280', 'AT2_Nucleus_DAPI'], maxBytes: 2_500_000 },
    { file: 'scale/tissue-alveolar-human-hpcls.glb', nodes: ['Alveolar_Wall_HT1_56', 'AT2_Cells_HT2_280', 'Alveolar_Nuclei_DAPI'], maxBytes: 3_500_000 },
  ]
  for (const c of cases) {
    const url = new URL(`../../public/${c.file}`, import.meta.url)
    assert.equal(existsSync(url), true, `Missing ${c.file}`)
    const buf = readFileSync(url)
    assert.ok(buf.byteLength > 20_000 && buf.byteLength <= c.maxBytes, `${c.file} size out of bounds: ${buf.byteLength}`)
    assert.equal(buf.readUInt32LE(0), 0x46546c67, `${c.file} invalid GLB magic`)
    const jsonLen = buf.readUInt32LE(12)
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
    assert.equal(gltf.scenes?.[0]?.extras?.unit, 'micrometre')
    assert.match(gltf.asset?.copyright ?? '', /S-BIAD3785.*10\.6019\/S-BIAD3785.*CC BY 4\.0/)
    const nodeNames = (gltf.nodes ?? []).map((n) => n.name)
    for (const req of c.nodes) assert.ok(nodeNames.includes(req), `${c.file} missing node ${req}`)
  }
})

test('Ovary vertices, laterality, scale and source match credited HRA references', () => {
  const credits = readFileSync(new URL('../../public/atlas/CREDITS.txt', import.meta.url), 'utf8')
  for (const [side, id, size] of [
    ['left', 'UBERON:0002119', [12.28, 23.95, 10.53]],
    ['right', 'UBERON:0002118', [12.31, 23.99, 10.63]],
  ]) {
    const file = 'ovary-hra-female-' + side + '.glb'
    const url = new URL('../../public/atlas/' + file, import.meta.url)
    const bytes = readFileSync(url)
    const sha = createHash('sha256').update(bytes).digest('hex')
    assert.ok(credits.split('\n').some(line => line.includes(file) && line.includes(sha) && line.includes(id)))
    const { gltf } = assertValidGlbGeometry(url, file)
    assert.equal(gltf.nodes[0].name, 'VH_F_' + side + '_ovary')
    assert.ok(gltf.asset.copyright.includes(id) && gltf.asset.copyright.includes('CC BY 4.0'))
    const primitive = gltf.meshes[0].primitives[0]
    const position = gltf.accessors[primitive.attributes.POSITION]
    const index = gltf.accessors[primitive.indices]
    const offset = a => 28 + bytes.readUInt32LE(12) + (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0)
    assert.equal(position.componentType, 5126)
    for (let axis = 0; axis < 3; axis++) {
      const coords = Array.from({length: position.count}, (_, i) => bytes.readFloatLE(offset(position) + i * 12 + axis * 4))
      assert.ok(Math.abs((Math.max(...coords) - Math.min(...coords)) * 1000 - size[axis]) < 0.006)
      if (!axis) assert.ok(coords.every(x => side === 'left' ? x > 0 : x < 0))
    }
    assert.ok([5123, 5125].includes(index.componentType))
    const stride = index.componentType === 5123 ? 2 : 4
    for (let i = 0; i < index.count; i++) assert.ok(bytes.readUIntLE(offset(index) + i * stride, stride) < position.count)
  }
})
