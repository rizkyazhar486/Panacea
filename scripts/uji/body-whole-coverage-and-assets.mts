// Verification gate for multi-system BodyParts3D 4.0 GLB assets, whole-body 13-system x 10-scale
// coverage registry, sex/age honesty, scientific quantum schematics, and citation-ledger compliance.
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { barisAsal, catatanModel, daftarModelRujukan, jalurModel, modelRujukan } from '../../src/lib/organModels.ts'
import {
  MULTISCALE_PATH_RUNGS,
  QUANTUM_REPRESENTATIONS,
  SEX_AGE_COHORT_COVERAGE,
  WHOLE_BODY_SYSTEM_COVERAGE,
  summarizeWholeBodyCoverage,
} from '../../src/domains/body-exposure/engine/wholeBodyCoverageRegistry.ts'
import { REFERENCE_ORGAN_FACTS, factForSelectedPart } from '../../src/domains/body-exposure/data/referenceOrganFacts.ts'

const NEW_PACKS = [
  { id: 'pancreas-ducts', expectedNodes: 8, focusKey: 'pancreas' },
  { id: 'brainstem-limbic', expectedNodes: 18, focusKey: null },
  { id: 'intestinal-tract', expectedNodes: 62, focusKey: 'small-intestine' },
  { id: 'thymus', expectedNodes: 2, focusKey: null },
  { id: 'male-reproductive', expectedNodes: 8, focusKey: null },
] as const

const credits = readFileSync(new URL('../../public/organs-atlas/CREDITS.txt', import.meta.url), 'utf8')
const ledgerRaw = JSON.parse(readFileSync(new URL('../../governance/LITERATURE_CITATION_LEDGER.json', import.meta.url), 'utf8'))
const ledgerPmids = new Set<string>((ledgerRaw.entries ?? ledgerRaw).map((e: { pmid?: string }) => String(e.pmid ?? '')))

const allRef = daftarModelRujukan()
assert.equal(allRef.some((m) => m.sumber === 'ai'), false, 'reference list must never include AI approximations')
assert.equal(modelRujukan('pancreas')?.id, 'pancreas-ducts')
assert.equal(modelRujukan('small-intestine')?.id, 'intestinal-tract')

for (const pack of NEW_PACKS) {
  const model = modelRujukan(pack.id)
  assert.ok(model, `missing modelRujukan(${pack.id})`)
  assert.equal(model.sumber, 'bodyparts3d')
  assert.equal(model.jumlahBagian, pack.expectedNodes)
  assert.match(barisAsal(model), /laki-laki dewasa.*CC BY-SA 2\.1 JP/)
  assert.match(catatanModel(model), /CC BY-SA 2\.1 JP/)
  assert.ok(credits.includes(`${pack.id}.glb`), `CREDITS.txt must list ${pack.id}.glb`)

  const bytes = readFileSync(new URL(`../../public/${jalurModel(model)}`, import.meta.url))
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', `${pack.id}: magic`)
  assert.equal(bytes.readUInt32LE(8), bytes.length, `${pack.id}: byte length`)
  const glb = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  assert.equal(glb.asset.extras.license, 'https://creativecommons.org/licenses/by-sa/2.1/jp/')
  assert.equal(glb.nodes.length, pack.expectedNodes)
  assert.equal(glb.meshes.length, pack.expectedNodes)

  for (const node of glb.nodes) {
    assert.match(node.extras.sourceId, /^FJ\d+M?$/)
    assert.match(node.extras.concept, /^FMA\d+$/)
    assert.match(node.extras.representation, /^BP\d+$/)
    assert.match(node.extras.sha256, /^[a-f0-9]{64}$/)
    if (node.extras.inferredSide) {
      const posIdx = glb.meshes[node.mesh].primitives[0].attributes.POSITION
      const acc = glb.accessors[posIdx]
      const cx = (acc.min[0] + acc.max[0]) / 2
      assert.ok(node.extras.inferredSide === 'left' ? cx >= 0 : cx < 0, `${pack.id}:${node.extras.sourceId} side sign`)
    }
  }
}

// Whole-body 13-system x 10-scale x sex/age coverage & quantum schematic integrity
const summary = summarizeWholeBodyCoverage()
assert.equal(summary.systemsTotal, 13, 'must cover all 13 required body systems')
assert.equal(summary.rungsTotal, 10, 'must cover all 10 multiscale rungs (tubuh -> skema kuantum)')
assert.deepEqual(
  MULTISCALE_PATH_RUNGS.map((r) => r.id),
  ['tubuh', 'sistem', 'organ', 'suborgan', 'jaringan', 'sel', 'organel', 'molekul-dna', 'unsur-ion', 'skema-kuantum'],
)
assert.equal(SEX_AGE_COHORT_COVERAGE.find((c) => c.id === 'pregnant')?.status, 'kosong', 'pregnant gap must remain explicit')
assert.equal(SEX_AGE_COHORT_COVERAGE.find((c) => c.id === 'pediatric-toddler')?.status, 'kosong', 'toddler gap must remain explicit')
assert.ok(SEX_AGE_COHORT_COVERAGE.find((c) => c.id === 'adult-female')?.structures! > 800, 'female cohort backed by HuBMAP')

for (const q of QUANTUM_REPRESENTATIONS) {
  assert.equal(q.truthClass, 'scientific-schematic')
  assert.match(q.boundaryNote, /bukan/i)
  assert.ok(ledgerPmids.has(q.citationPmid), `quantum PMID ${q.citationPmid} must be verified in ledger`)
}

for (const fact of Object.values(REFERENCE_ORGAN_FACTS)) {
  assert.ok(fact.lokasi && fact.fungsi && fact.caraKerja && fact.skalaAtas && fact.skalaBawah && fact.batasModel, fact.organId)
  assert.ok(fact.sitasi.length > 0, `${fact.organId} must include citations`)
  for (const c of fact.sitasi) assert.ok(ledgerPmids.has(c.pmid), `${fact.organId}: PMID ${c.pmid} not in ledger`)
}
// These two existing models are reused byte-for-byte. A registry entry alone does
// not establish that its guided structure is actually present in the shipped GLB.
for (const [id, name, hash, tab] of [
  ['nefrologi', 'Left renal artery', '51f1713db106b995cdea404a4763b4388fa5f2e8298bceccfece4ba1ab81a865', 'nefron'],
  ['paru', 'Superior lobe of left lung', 'bbf2f32ec218422c58a27df941f4e5a00f5fdd5246bc56a5cb057f98811fdcf2', 'gas-alveolar'],
] as const) {
  const data = readFileSync('public/' + jalurModel(modelRujukan(id)!))
  assert.equal(createHash('sha256').update(data).digest('hex'), hash)
  const glb = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString())
  assert.ok(glb.nodes.some((n: { name: string }) => n.name === name))
  assert.equal(REFERENCE_ORGAN_FACTS[id].scaleDrillTarget.tab, tab)
  assert.match(REFERENCE_ORGAN_FACTS[id].sourceUrl!, /^https:\/\/www\.(?:niddk|nhlbi)\.nih\.gov\//)
  assert.notEqual(factForSelectedPart(name, id)?.fungsi, REFERENCE_ORGAN_FACTS[id].fungsi)
}
assert.equal(factForSelectedPart('Urethra', 'nefrologi'), null)
assert.equal(factForSelectedPart('Pleura', 'paru'), null)
assert.ok(factForSelectedPart('Pancreatic duct tree', 'pancreas-ducts')?.fungsi.includes('bikarbonat'))
assert.ok(factForSelectedPart('Hypothalamus', 'brainstem-limbic')?.fungsi.includes('neuroendokrin'))
assert.ok(factForSelectedPart('Left lobe of thymus', 'thymus')?.fungsi.includes('limfosit T'))

console.log('body-whole-coverage-and-assets: 5 multi-system GLBs (96 meshes), 13 systems, 10 scales, sex/age gaps, quantum schematics & verified PMIDs PASS')
