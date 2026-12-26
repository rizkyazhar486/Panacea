// Jalur ginjal Your Body dan matriks cakupan sistem × skala.
// Menjaga: urutan delapan langkah; langkah 'tersedia' menunjuk aset yang benar-benar dikirim dan cocok dengan
// CREDITS; langkah 'kosong' tidak pernah mendapat spesimen organ lain; klaim "atlas tidak punya korteks/nefron"
// diperiksa terhadap visceral.glb; setiap PMID di paragraf ada di ledger sitasi; penyebut matriks eksplisit.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import {
  RENAL_PARAGRAPH, RENAL_PATH, isRenalStructure, renalPathCounts, renalStepForLevel,
} from '../../src/domains/body-exposure/engine/scale/renalPath.ts'
import { SPECIMENS, specimenFor } from '../../src/domains/body-exposure/engine/scale/scaleLadder.ts'
import { buildBodyScaleCoverageMatrix, summarizeBodyScaleCoverage } from '../../src/domains/body-exposure/multiscale/bodyScaleCoverageMatrix.ts'
import { computeMultiscaleCoverageLedger } from '../../src/domains/body-exposure/multiscale/universalMultiscaleVerticals.ts'

// 1. Urutan langkah sesuai kontrak: tubuh → sistem urinaria → ginjal → korteks/nefron → jaringan → sel → organel → molekul.
assert.deepEqual(RENAL_PATH.map((s) => s.id), ['tubuh', 'sistem-urinaria', 'ginjal', 'korteks-nefron', 'jaringan', 'sel', 'organel', 'molekul'])
const counts = renalPathCounts()
assert.deepEqual(counts, { total: 8, tersedia: 6, kosong: 2 })
for (const step of RENAL_PATH) {
  assert.ok(step.note.trim().length > 20, `${step.id}: catatan wajib`)
  assert.equal(step.truth, 'referensi', `${step.id}: jalur ini hanya referensi; pengukuran dan simulasi tidak ditampilkan sebagai langkah`)
}

// 2. Struktur yang membuka jalur ginjal.
for (const yes of ['Kidney', 'Kidney.l', 'Renal pelvis', 'Renal sinus.j']) assert.ok(isRenalStructure(yes), yes)
for (const no of ['Suprarenal gland', 'Renal impression of liver', 'Ureter', 'Liver', null, '']) assert.ok(!isRenalStructure(no), String(no))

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
assert.deepEqual(inner, [], `atlas kini punya mesh dalam ginjal (${inner.join(', ')}): perbarui langkah korteks-nefron`)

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
assert.equal(summary.counts.teruji, 0, 'tidak ada sel yang boleh disebut teruji tanpa bukti browser nyata pada SHA yang tercatat')
assert.deepEqual(computeMultiscaleCoverageLedger().viewableSystemScale.counts, summary.counts)

console.log(`jalur ginjal: ${counts.tersedia}/${counts.total} langkah beraset, ${counts.kosong} kosong dengan alasan`)
console.log(`matriks sistem × skala: ${summary.systems} × ${summary.columns} = ${summary.denominator} sel ${JSON.stringify(summary.counts)}`)
