// Jalur ginjal Your Body dan matriks cakupan sistem × skala.
// Menjaga: urutan sembilan langkah, korteks dan nefron terpisah; langkah 'tersedia' menunjuk aset yang benar-benar dikirim dan cocok dengan
// CREDITS; langkah 'kosong' tidak pernah mendapat spesimen organ lain; klaim "atlas tubuh tidak punya korteks/nefron"
// diperiksa terhadap visceral.glb; setiap PMID di paragraf ada di ledger sitasi; penyebut matriks eksplisit.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import {
  RENAL_PARAGRAPH, RENAL_PATH, isRenalRegionStep, isRenalStructure, renalPathCounts, renalStepForLevel,
} from '../../src/domains/body-exposure/engine/scale/renalPath.ts'
import { REGION_SPECIMENS, REGION_STYLE, classOfNode, classStyle } from '../../src/domains/body-exposure/engine/scale/regionSpecimens.ts'
import { SPECIMENS, provenanceLine, specimenFor } from '../../src/domains/body-exposure/engine/scale/scaleLadder.ts'
import { buildBodyScaleCoverageMatrix, summarizeBodyScaleCoverage } from '../../src/domains/body-exposure/multiscale/bodyScaleCoverageMatrix.ts'
import { computeMultiscaleCoverageLedger } from '../../src/domains/body-exposure/multiscale/universalMultiscaleVerticals.ts'

// 1. Urutan langkah sesuai kontrak: tubuh → sistem urinaria → ginjal → korteks → nefron → jaringan → sel → organel → molekul.
assert.deepEqual(RENAL_PATH.map((s) => s.id), ['tubuh', 'sistem-urinaria', 'ginjal', 'korteks', 'nefron', 'jaringan', 'sel', 'organel', 'molekul'])
const counts = renalPathCounts()
assert.deepEqual(counts, { total: 9, tersedia: 7, kosong: 2 })
for (const step of RENAL_PATH) {
  assert.ok(step.note.trim().length > 20, `${step.id}: catatan wajib`)
  assert.equal(step.truth, 'referensi', `${step.id}: jalur ini hanya referensi; pengukuran dan simulasi tidak ditampilkan sebagai langkah`)
}

// 2. Struktur yang membuka jalur ginjal.
for (const yes of ['Kidney', 'Kidney.l', 'Renal pelvis', 'Renal sinus.j']) assert.ok(isRenalStructure(yes), yes)
for (const no of ['Intrarenal arteries of left kidney', 'Intrarenal veins of right kidney', 'Suprarenal gland', 'Renal impression of liver', 'Ureter', 'Liver', null, '']) assert.ok(!isRenalStructure(no), String(no))

// 3. Spesimen per tingkat. Langkah kosong tidak meminjam hati/makrofag; langkah tersedia memakai aset ginjal.
for (const step of RENAL_PATH.filter((s) => s.action.kind === 'skala')) {
  const level = step.action.kind === 'skala' ? step.action.level : 'body'
  const spec = specimenFor(level, 'Kidney')
  if (step.status === 'kosong') assert.equal(spec, null, `${step.id}: harus kosong, bukan ${spec?.id}`)
  else {
    assert.ok(spec, `${step.id}: harus ada spesimen`)
    const file = `public${spec.url}`
    assert.ok(existsSync(file), `${step.id}: berkas ${file} tidak ada`)
    assert.equal(renalStepForLevel(level)?.id, step.id)
  }
}
assert.equal(specimenFor('tissue', 'Kidney')?.id, 'tissue-kidney')
assert.equal(specimenFor('organelle', 'Kidney')?.id, 'organelle-kidney-cortex')
assert.equal(specimenFor('molecule', 'Kidney')?.id, 'atp')
assert.equal(specimenFor('molecule', 'Kidney', 'hemoglobin')?.id, 'hemoglobin', 'pilihan molekul orang tetap dihormati')
// Kontrol negatif: organ lain tetap seperti sebelumnya.
assert.equal(specimenFor('tissue', 'Liver')?.id, 'tissue-liver')
assert.equal(specimenFor('cell', 'Liver')?.id, 'cell-macrophage')
assert.equal(specimenFor('tissue', null)?.id, 'tissue-liver')

// 3b. Korteks dan nefron: dua langkah dengan ID ontologi masing-masing. Korteks membuka model acuan HRA yang dikirim;
// nefron tetap celah, dan model korteks memang tidak memuat nefron.
const byId = new Map(RENAL_PATH.map((s) => [s.id, s]))
const korteks = byId.get('korteks')!, nefron = byId.get('nefron')!
assert.deepEqual(korteks.ontology.map((o) => o.id), ['UBERON:0001225'])
assert.deepEqual(nefron.ontology.map((o) => o.id), ['UBERON:0001285'])
assert.deepEqual([nefron.status, nefron.action], ['kosong', { kind: 'celah' }])
assert.deepEqual(RENAL_PATH.filter((s) => isRenalRegionStep(s.id)).map((s) => s.id), ['korteks', 'nefron'])
assert.equal(isRenalRegionStep(null), false)
assert.deepEqual([korteks.status, korteks.action], ['tersedia', { kind: 'spesimen', specimen: 'region-kidney-cortex' }])
const cortex = REGION_SPECIMENS['region-kidney-cortex']!
const cortexGlb = readFileSync(`public${cortex.url}`)
const cortexNodes = (JSON.parse(cortexGlb.subarray(20, 20 + cortexGlb.readUInt32LE(12)).toString('utf8')) as {
  nodes: { name?: string; mesh?: number; translation?: number[]; scale?: number[]; extras?: { label?: string } }[]
  meshes: { primitives: { attributes: { POSITION: number } }[] }[]; accessors: { min?: number[]; max?: number[] }[]
})
const drawn = cortexNodes.nodes.filter((n) => n.mesh !== undefined)
// Setiap bagian yang digambar punya kelas legenda, dan setiap kelas legenda ada di berkas.
assert.deepEqual([...new Set(drawn.map((n) => classOfNode(n.extras ?? {})))].sort(), [...cortex.classes!].sort())
for (const c of [...cortex.classes!, ...cortex.startHidden!]) assert.ok(classStyle(c), `gaya ${c}`)
assert.ok(cortex.classes!.includes('outer cortex of kidney') && !cortex.startHidden!.includes('outer cortex of kidney'), 'korteks tampil sejak awal')
assert.ok(!cortexNodes.nodes.some((n) => /nephron|glomerul|tubule/i.test(`${n.name} ${n.extras?.label}`)), 'model korteks kini memuat nefron: perbarui langkah nefron')
// Berkas dalam meter: kotak batasnya, dalam milimeter, sama dengan ukuran yang ditulis di kartu.
const boxes = drawn.map((n) => cortexNodes.accessors[cortexNodes.meshes[n.mesh!]!.primitives[0]!.attributes.POSITION]!)
const mm = [0, 1, 2].map((a) => Math.round((Math.max(...boxes.map((b) => b.max![a]!)) - Math.min(...boxes.map((b) => b.min![a]!))) * 1000))
assert.equal(cortex.fileUnit, 'metre')
assert.ok(cortex.extent.startsWith(`≈${mm.join(' × ')} mm`), `ukuran berkas ${mm.join(' × ')} mm, kartu: ${cortex.extent}`)
assert.ok(drawn.every((n) => !n.translation && !n.scale), 'bagian tanpa transformasi sendiri, jadi skala ke milimeter tidak menggeser apa pun')
// Asal: sidik tercatat, dan model acuan tidak pernah disebut sampel nyata.
const atlasCredits = readFileSync('public/atlas/CREDITS.txt', 'utf8')
assert.ok(atlasCredits.includes(createHash('sha256').update(cortexGlb).digest('hex')), 'sha256 model korteks tidak tercatat di public/atlas/CREDITS.txt')
assert.equal(provenanceLine(cortex), 'Reference model, not this body · Human (adult male, Visible Human) · CC BY 4.0')
assert.ok(provenanceLine(SPECIMENS['tissue-liver']!).startsWith('Real sample'), 'spesimen mikroskop tetap sampel nyata')
// Kelas mikroskop tidak tertukar dengan label HRA; label asing tidak mendapat gaya.
assert.equal(classOfNode({ class: 'mito_seg', label: 'renal column' }), 'mito_seg')
assert.equal(classOfNode({ label: 'liver' }), ''); assert.equal(classOfNode({}), ''); assert.equal(classStyle(''), undefined)
assert.ok(!Object.keys(REGION_STYLE).some((k) => k.endsWith('_seg')))

// 4. Aset baru cocok dengan sidik di CREDITS.
const credits = readFileSync('public/scale/CREDITS.txt', 'utf8')
for (const id of ['organelle-kidney-cortex', 'atp', 'tissue-pancreas', 'tissue-kidney', 'tissue-meissner']) {
  const file = `public${SPECIMENS[id].url}`
  const sha = createHash('sha256').update(readFileSync(file)).digest('hex')
  const name = file.split('/').pop() ?? ''
  const block = credits.slice(credits.indexOf(`\n${name}\n`))
  assert.ok(block.length > 0 && block.includes(`sha256: ${sha}`), `${name}: sha256 ${sha} tidak tercatat di CREDITS`)
}

// 5. Klaim "atlas hanya memuat permukaan ginjal" diperiksa terhadap berkas atlas.
const glb = readFileSync('public/anatomy/visceral.glb')
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as { nodes: { name?: string }[] }
const names = gltf.nodes.map((n) => n.name ?? '')
assert.ok(names.includes('Kidney.l') && names.includes('Kidney.r'), 'mesh ginjal kiri dan kanan harus ada')
const inner = names.filter((n) => /renal cortex|cortex of kidney|renal medulla|nephron|renal pyramid/i.test(n))
assert.deepEqual(inner, [], `atlas kini punya mesh dalam ginjal (${inner.join(', ')}): perbarui langkah korteks dan nefron`)

// 6. Setiap PMID paragraf terdaftar di ledger sitasi.
const ledger = readFileSync('governance/LITERATURE_CITATION_LEDGER.json', 'utf8')
for (const part of RENAL_PARAGRAPH) assert.ok(ledger.includes(`"pmid": "${part.cite.pmid}"`), `PMID ${part.cite.pmid} belum di ledger`)

// 7. Matriks cakupan: penyebut eksplisit, aset nyata untuk setiap sel yang mengaku ada.
const cells = buildBodyScaleCoverageMatrix()
const summary = summarizeBodyScaleCoverage(cells)
assert.equal(summary.denominator, summary.systems * summary.columns)
assert.equal(Object.values(summary.counts).reduce((a, b) => a + b, 0), summary.denominator)
for (const cell of cells) {
  if (cell.status === 'teruji' || cell.status === 'belum-teruji') {
    assert.ok(cell.assets.length > 0, `${cell.system}/${cell.column}: tanpa aset`)
    for (const a of cell.assets) assert.ok(existsSync(a), `${cell.system}/${cell.column}: ${a} tidak ada`)
  }
}
assert.equal(cells.find((c) => c.system === 'urinary' && c.column === 'jaringan')?.status, 'belum-teruji')
assert.equal(cells.find((c) => c.system === 'urinary' && c.column === 'organel')?.status, 'belum-teruji')
for (const cell of cells.filter((c) => c.status === 'teruji')) assert.match(cell.note, /Uji browser [0-9a-f]{8} \(1440x900 dan 390x844\)/, `${cell.system}/${cell.column}: teruji tanpa SHA uji browser`)
assert.deepEqual(cells.filter((c) => c.status === 'teruji').map((c) => `${c.system}/${c.column}`).sort(), ['digestive/protein', 'musculoskeletal/protein', 'sensory-ent/protein', 'urinary/protein'], 'sel teruji hanya yang dibuka body-organ-proteins-journey')
assert.deepEqual(computeMultiscaleCoverageLedger().viewableSystemScale.counts, summary.counts)

console.log(`jalur ginjal: ${counts.tersedia}/${counts.total} langkah beraset, ${counts.kosong} kosong dengan alasan`)
console.log(`matriks sistem × skala: ${summary.systems} × ${summary.columns} = ${summary.denominator} sel ${JSON.stringify(summary.counts)}`)
