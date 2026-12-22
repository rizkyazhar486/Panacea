// Bagian spesimen yang bisa dipegang tangan (Q/W/E/R): setiap nama yang tampil harus berasal dari berkas nyata —
// rantai + nomor residu persis seperti dideposit di PDB, nomor segmen persis seperti di dataset EM — dan keempat
// gerakan hanya mengubah tampilan. Diuji pada molekul hemoglobin 4HHB yang dibundel, bukan data karangan.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ABILITIES, abilityForKey, declaredUnit, describeAtom, explodeOffset, formatDistance, formatSize, groupResidues, partName, residueKey, residueName, segmentId, toggleSpecimenPointerTool,
  type AtomRecord,
} from '../../src/domains/body-exposure/engine/scale/specimenParts.ts'

const gagal = (nama: string, f: () => void) => { try { f() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) } }

gagal('enam-gerakan-dengan-tombol-unik', () => {
  assert.deepEqual(ABILITIES.map((a) => a.key), ['Q', 'W', 'E', 'R', 'D', 'F'])
  assert.equal(new Set(ABILITIES.map((a) => a.id)).size, 6)
  assert.equal(abilityForKey('f')?.id, 'grab')
  assert.equal(abilityForKey('d')?.id, 'measure')
  assert.equal(abilityForKey('e')?.id, 'explode')
  assert.equal(abilityForKey('x'), undefined)
})

gagal('grab-dan-measure-bergantian-menggunakan-pointer', () => {
  const grab = toggleSpecimenPointerTool(null, 'grab')
  assert.equal(grab, 'grab')
  const measure = toggleSpecimenPointerTool(grab, 'measure')
  assert.equal(measure, 'measure')
  assert.equal(toggleSpecimenPointerTool(measure, 'grab'), 'grab')
  assert.equal(toggleSpecimenPointerTool(measure, 'measure'), null)
  assert.equal(toggleSpecimenPointerTool(grab, 'grab'), null)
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
  assert.equal(formatSize([75.71, 106.5, 82.4], 'mm'), '76 × 107 × 82 mm')
  assert.equal(partName('renal pyramid', 'VH_M_renal_pyramid_L_a'), 'Renal pyramid')
})

gagal('tarik-terpisah-menjauh-dari-pusat', () => {
  assert.deepEqual(explodeOffset([2, 0, -1], [0, 0, 0], 0.5), [1, 0, -0.5])
  assert.deepEqual(explodeOffset([3, 3, 3], [3, 3, 3], 1), [0, 0, 0])
})

gagal('jarak-dalam-satuan-berkas-tiga-angka-penting', () => {
  assert.equal(formatDistance(2.137, 'Å'), '2.14 Å')
  assert.equal(formatDistance(11.522, 'Å'), '1.15 nm')
  assert.equal(formatDistance(4.6512, 'µm'), '4.65 µm')
  assert.equal(formatDistance(0.0421, 'µm'), '42.1 nm')
  assert.equal(formatDistance(125.4, 'µm'), '125 µm')
  assert.equal(formatDistance(12.34, 'mm'), '12.3 mm')
  assert.equal(formatDistance(1, 'mm'), '1.00 mm')
  assert.equal(formatDistance(0.5, 'mm'), '500 µm')
})

gagal('satuan-hanya-bila-berkas-menyatakannya', () => {
  assert.equal(declaredUnit({ unit: 'micrometre' }), 'µm')
  assert.equal(declaredUnit({}), null)
  assert.equal(declaredUnit(null), null)
  // Setiap mesh yang dibundel menyatakan satuannya di extras adegan, jadi Measure tersedia di semuanya.
  for (const f of ['tissue-liver', 'cell-macrophage', 'mitochondrion']) {
    const b = readFileSync(`public/scale/${f}.glb`)
    const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { scenes: { extras?: unknown }[] }
    assert.equal(declaredUnit(json.scenes[0].extras), 'µm', f)
  }
})

gagal('besi-haem-berjarak-ikatan-dari-histidin-proksimal', () => {
  // Uji kewarasan satuan ångström pada berkas nyata: tiap Fe haem duduk ~2 Å dari NE2 histidin proksimal
  // (His87 pada rantai alfa A/C, His92 pada rantai beta B/D).
  const m = JSON.parse(readFileSync('public/scale/hemoglobin-4hhb.json', 'utf8')) as AtomRecord & { xyz: number[] }
  const at = (i: number) => m.xyz.slice(i * 3, i * 3 + 3)
  for (const [ch, his] of [['A', 87], ['B', 92], ['C', 87], ['D', 92]] as const) {
    const fe = m.element.findIndex((e, i) => e === 'Fe' && m.chain[i] === ch)
    const ne = m.element.findIndex((_, i) => m.chain[i] === ch && m.resSeq![i] === his && m.atomName![i] === 'NE2')
    assert.ok(fe >= 0 && ne >= 0, ch)
    const d = Math.hypot(...at(fe).map((v, k) => v - at(ne)[k]))
    assert.ok(d > 1.9 && d < 2.4, `${ch}: ${formatDistance(d, 'Å')}`)
  }
})

console.log('specimen-parts: OK')
