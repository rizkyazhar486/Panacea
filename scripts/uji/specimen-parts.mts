// Bagian spesimen yang bisa dipegang tangan (Q/W/E/R): setiap nama yang tampil harus berasal dari berkas nyata —
// rantai + nomor residu persis seperti dideposit di PDB, nomor segmen persis seperti di dataset EM — dan keempat
// gerakan hanya mengubah tampilan. Diuji pada molekul hemoglobin 4HHB yang dibundel, bukan data karangan.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ABILITIES, abilityForKey, describeAtom, explodeOffset, formatSize, groupResidues, partName, residueKey, residueName, segmentId,
  type AtomRecord,
} from '../../src/domains/body-exposure/engine/scale/specimenParts.ts'

const gagal = (nama: string, f: () => void) => { try { f() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) } }

gagal('empat-gerakan-dengan-tombol-unik', () => {
  assert.deepEqual(ABILITIES.map((a) => a.key), ['Q', 'W', 'E', 'R'])
  assert.equal(new Set(ABILITIES.map((a) => a.id)).size, 4)
  assert.equal(abilityForKey('e')?.id, 'explode')
  assert.equal(abilityForKey('x'), undefined)
})

gagal('residu-hemoglobin-dari-berkas-nyata', () => {
  const m = JSON.parse(readFileSync('public/scale/hemoglobin-4hhb.json', 'utf8')) as AtomRecord
  assert.equal(m.resSeq?.length, m.element.length, 'setiap atom punya nomor residu')
  assert.equal(m.atomName?.length, m.element.length, 'setiap atom punya nama atom')
  const groups = groupResidues(m)
  // Tiap atom masuk tepat satu residu.
  assert.equal([...groups.values()].reduce((n, g) => n + g.length, 0), m.element.length)
  // 4HHB: empat rantai globin, masing-masing dengan satu haem.
  const haem = [...groups.keys()].filter((k) => m.residue[groups.get(k)![0]] === 'HEM')
  assert.equal(haem.length, 4)
  // Valin 1 rantai A adalah residu pertama rantai alfa.
  const i = [...m.chain].findIndex((c, j) => c === 'A' && m.resSeq![j] === 1)
  assert.ok(i >= 0)
  assert.equal(residueKey(m, i), 'A:1')
  assert.equal(describeAtom(m, i, 'Nitrogen').title, 'Valine 1 · chain A')
})

gagal('kode-tak-dikenal-tetap-kodenya', () => {
  assert.equal(residueName('HEM'), 'Haem')
  assert.equal(residueName('ZZZ'), 'ZZZ')
})

gagal('nama-segmen-dan-ukuran-terukur', () => {
  assert.equal(segmentId('mito_seg.380'), '380')
  assert.equal(segmentId('nucleus_seg'), null)
  assert.equal(partName('mito_seg', 'mito_seg.380'), 'Mitochondrion #380')
  assert.equal(partName('unknown_seg', 'unknown_seg'), 'unknown_seg')
  assert.equal(formatSize([4.42, 1.31, 12.6]), '4.4 × 1.3 × 13 µm')
  assert.equal(formatSize([0.123, 0.5, 2]), '0.12 × 0.50 × 2.0 µm')
})

gagal('tarik-terpisah-menjauh-dari-pusat', () => {
  assert.deepEqual(explodeOffset([2, 0, -1], [0, 0, 0], 0.5), [1, 0, -0.5])
  assert.deepEqual(explodeOffset([3, 3, 3], [3, 3, 3], 1), [0, 0, 0])
})

console.log('specimen-parts: OK')
