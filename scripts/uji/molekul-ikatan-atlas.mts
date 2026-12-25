import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ikatanKovalen, keterbenaman } from '../../src/lib/molekul/ikatan.ts'
import { groupResidues } from '../../src/domains/body-exposure/engine/scale/specimenParts.ts'
import { keFasta, parsePdb, residuStandar } from '../../src/lib/molekul/struktur.ts'

// Batang yang digambar penampil atom harus sesuai kimia yang sudah diketahui dari struktur endapan itu sendiri:
// disulfida insulin, koordinasi besi haem, gugus fosfat DNA. Aturan jarak yang salah gagal di sini, bukan di layar.

const muat = (nama: string) => JSON.parse(readFileSync(`public/scale/${nama}.json`, 'utf8')) as {
  element: string[]; residue: string[]; atomName: string[]; chain: string; resSeq: number[]; iCode?: string; xyz: number[]
}
const ikatanDari = (m: ReturnType<typeof muat>) => ikatanKovalen(m.element, m.xyz, m)
const pasanganDari = (ikatan: Uint32Array) => Array.from({ length: ikatan.length / 2 }, (_, k) => [ikatan[2 * k], ikatan[2 * k + 1]] as const)
const tetanggaDari = (n: number, ikatan: Uint32Array) => {
  const t = Array.from({ length: n }, () => [] as number[])
  for (const [a, b] of pasanganDari(ikatan)) { t[a].push(b); t[b].push(a) }
  return t
}

// 1. Aturan dasar pada geometri buatan yang jelas.
const dua = (e1: string, e2: string, d: number) => ikatanKovalen([e1, e2], [0, 0, 0, d, 0, 0]).length / 2
assert.equal(dua('C', 'C', 1.54), 1, 'C–C tunggal berikatan')
assert.equal(dua('C', 'C', 3.0), 0, 'C···C 3 Å tidak berikatan')
assert.equal(dua('Fe', 'N', 2.05), 1, 'koordinasi Fe–N haem digambar')
assert.equal(dua('Ca', 'O', 2.4), 0, 'ion kalsium terikat muatan, bukan batang')
assert.equal(dua('C', 'C', 0.2), 0, 'dua posisi altLoc atom yang sama bukan ikatan')
assert.equal(dua('FE', 'N', 2.05), 1, 'simbol huruf besar dari kolom PDB dikenali')

// 2. Insulin manusia (3I40): enam sistein, tiga jembatan disulfida.
const insulin = muat('insulin-3i40')
const ss = pasanganDari(ikatanDari(insulin)).filter(([a, b]) => insulin.element[a] === 'S' && insulin.element[b] === 'S')
assert.equal(ss.length, 3, `insulin: 3 disulfida, didapat ${ss.length}`)

// 3. Hemoglobin deoksi (4HHB): tiap besi haem terikat ke empat N porfirin (dan His proksimal), hanya ke N.
const hb = muat('hemoglobin-4hhb')
const tHb = tetanggaDari(hb.element.length, ikatanDari(hb))
const besi = hb.element.flatMap((e, i) => (e === 'Fe' ? [i] : []))
assert.equal(besi.length, 4)
for (const fe of besi) {
  assert.ok(tHb[fe].length >= 4 && tHb[fe].length <= 5, `Fe ${fe}: ${tHb[fe].length} ikatan`)
  assert.ok(tHb[fe].every((j) => hb.element[j] === 'N'), 'besi haem hanya terikat ke nitrogen')
}
const ikatanPerAtom = pasanganDari(ikatanDari(hb)).length / hb.element.length
assert.ok(ikatanPerAtom > 0.95 && ikatanPerAtom < 1.15, `rantai polimer: ≈1 ikatan per atom, didapat ${ikatanPerAtom.toFixed(3)}`)
const bebas = tHb.filter((t, i) => t.length === 0 && residuStandar(hb.residue[i])).length
assert.equal(bebas, 0, 'tidak ada atom protein yang melayang tanpa ikatan')
// Tanpa templat residu, rantai samping yang terdistorsi di endapan 1984 ini memang terputus: templat yang menyambungnya.
assert.ok(tetanggaDari(hb.element.length, ikatanKovalen(hb.element, hb.xyz)).filter((t, i) => t.length === 0 && residuStandar(hb.residue[i])).length > 0)

// 4. B-DNA (1BNA): setiap fosfor adalah fosfat — empat oksigen.
const dna = muat('dna-1bna')
const tDna = tetanggaDari(dna.element.length, ikatanDari(dna))
dna.element.forEach((e, i) => {
  if (e !== 'P') return
  assert.equal(tDna[i].length, 4, `P ${i}: 4 ikatan`)
  assert.ok(tDna[i].every((j) => dna.element[j] === 'O'), 'fosfat hanya terikat ke oksigen')
})

// 4b. Renin manusia (2V0Z) memakai kode sisipan (159, 159A): tiap residu tetap utuh, tidak ada atom protein lepas,
// dan tidak ada residu berbeda yang melebur menjadi satu.
const renin = muat('renin-2v0z')
const tRenin = tetanggaDari(renin.element.length, ikatanDari(renin))
assert.equal(tRenin.filter((t, i) => t.length === 0 && residuStandar(renin.residue[i])).length, 0, 'renin: tidak ada atom protein lepas')
const kelompok = groupResidues(renin)
for (const atom of kelompok.values()) assert.equal(new Set(atom.map((i) => renin.atomName![i])).size, atom.length, 'renin: nama atom unik di dalam satu residu')

// 5. Keterbenaman: rentang 0–1, dan atom paling terbenam memang lebih dekat ke pusat daripada yang paling terbuka.
const b = keterbenaman(hb.xyz)
assert.ok(b.every((v) => v >= 0 && v <= 1))
const n = hb.element.length
const pusat = [0, 1, 2].map((k) => hb.xyz.filter((_, i) => i % 3 === k).reduce((s, v) => s + v, 0) / n)
const jarakPusat = (i: number) => Math.hypot(hb.xyz[3 * i] - pusat[0], hb.xyz[3 * i + 1] - pusat[1], hb.xyz[3 * i + 2] - pusat[2])
const urut = Array.from({ length: n }, (_, i) => i).sort((x, y) => b[x] - b[y])
const rata = (xs: number[]) => xs.reduce((s, i) => s + jarakPusat(i), 0) / xs.length
const terbuka = rata(urut.slice(0, n / 10)), terbenam = rata(urut.slice(-n / 10))
assert.ok(terbenam < terbuka * 0.7, `terbenam ${terbenam.toFixed(1)} Å vs terbuka ${terbuka.toFixed(1)} Å dari pusat`)

assert.equal(residuStandar('HEM'), false)
assert.equal(residuStandar('DA'), true)
assert.equal(residuStandar('VAL'), true)

// Koordinat wwPDB kolom 31–54 harus tersedia. Angka nol yang ditulis sah.
const satuAtom = 'ATOM      1  P    DA A   1       0.000  -0.500   1.250  1.00 20.00           P'
assert.deepEqual(parsePdb(satuAtom).rantai[0].residu[0].atom.map(({ x, y, z }) => [x, y, z]), [[0, -0.5, 1.25]])
for (const kolom of [30, 38, 46]) {
  const hilang = satuAtom.slice(0, kolom) + ' '.repeat(8) + satuAtom.slice(kolom + 8)
  assert.throws(() => parsePdb(hilang), /missing or non-numeric coordinate/)
}
assert.throws(() => parsePdb(satuAtom.slice(0, 54).slice(0, -8)), /missing or non-numeric coordinate/)
for (const [residu, urutan] of [['DA DC DG DT', 'ACGT'], ['A C G U', 'ACGU'], ['ALA GLY TRP VAL', 'AGWV']]) {
  const seqres = 'SEQRES   1 A    4  ' + residu
  assert.equal(keFasta(parsePdb(seqres + '\n' + satuAtom), 'A').trim().split('\n').at(-1), urutan)
}

console.log(`molekul-ikatan-atlas: insulin 3 S–S, 4 Fe haem → N saja, fosfat DNA 4 O, ${ikatanPerAtom.toFixed(2)} ikatan/atom, keterbenaman terbenam ${terbenam.toFixed(1)} Å < terbuka ${terbuka.toFixed(1)} Å`)
