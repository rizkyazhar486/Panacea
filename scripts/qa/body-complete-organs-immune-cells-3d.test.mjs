import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'

test('CompleteOrganAtlasStage wires 20 real shipped GLB cuts (Eye, Ear, ENT, Thyroid, Organs) existing on disk', () => {
  const src = readFileSync(new URL('../../src/pages/bodyhub/CompleteOrganAtlasStage.tsx', import.meta.url), 'utf8')
  const matches = [...src.matchAll(/berkas:\s*'([^']+\.glb)'/g)].map((m) => m[1])
  assert.equal(matches.length, 20, `Expected 20 GLB entries, found ${matches.length}`)
  for (const required of ['atlas/mata.glb', 'atlas/telinga.glb', 'atlas/tht.glb', 'atlas/tiroid.glb', 'atlas/imunologi.glb', 'atlas/endokrin.glb', 'atlas/jantung-ruang.glb', 'atlas/paru.glb', 'atlas/bilier.glb', 'atlas/nefrologi.glb']) {
    assert.ok(matches.includes(required), `Missing required organ GLB ${required}`)
  }
  for (const rel of matches) {
    const fileUrl = new URL(`../../public/${rel}`, import.meta.url)
    assert.equal(existsSync(fileUrl), true, `Missing GLB file on disk: public/${rel}`)
    assert.ok(statSync(fileUrl).size > 50_000, `GLB file unexpectedly tiny: public/${rel}`)
  }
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
