// Mengubah konformer 3D PubChem (SDF V2000, domain publik NCBI) yang sudah ada di public/molecules menjadi JSON atom
// untuk level Molekul di tangga skala Body, dalam bentuk yang sama dengan keluaran ekstrak-molekul-pdb.mjs.
// Tidak mengunduh apa pun: membaca berkas lokal yang dibuat scripts/bangun/ambil-molekul-pubchem.mjs.
// Pemakaian: node scripts/bangun/sdf-ke-skala.mjs <masukan.sdf> <CID> <judul> <keluaran.json>
import { readFileSync, writeFileSync } from 'node:fs'

const [masukan, cid, judul, keluaran] = process.argv.slice(2)
if (!masukan || !cid || !judul || !keluaran) throw new Error('pemakaian: <masukan.sdf> <CID> <judul> <keluaran.json>')
const baris = readFileSync(masukan, 'utf8').split('\n')
const jumlah = Number(baris[3].slice(0, 3))
if (!Number.isInteger(jumlah) || jumlah <= 0) throw new Error(`baris hitungan V2000 tidak terbaca: "${baris[3]}"`)
const unsur = [], xyz = [], namaAtom = []
for (let i = 0; i < jumlah; i += 1) {
  const l = baris[4 + i]
  xyz.push(Number(l.slice(0, 10)), Number(l.slice(10, 20)), Number(l.slice(20, 30)))
  const e = l.slice(31, 34).trim()
  unsur.push(e)
  namaAtom.push(`${e}${i + 1}`)
}
const c = [0, 1, 2].map((a) => { let t = 0; for (let i = a; i < xyz.length; i += 3) t += xyz[i]; return t / jumlah })
const pusat = xyz.map((v, i) => Math.round((v - c[i % 3]) * 100) / 100)
writeFileSync(keluaran, JSON.stringify({
  source: `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`, licence: 'Public domain (NCBI PubChem, US Government work)', pubchemCid: Number(cid),
  title: judul, organism: [], method: 'Computed 3D conformer (PubChem)', resolutionAngstrom: null, unit: 'angstrom',
  element: unsur, chain: 'A'.repeat(jumlah), residue: Array(jumlah).fill(judul.slice(0, 3).toUpperCase()), resSeq: Array(jumlah).fill(1), atomName: namaAtom, xyz: pusat,
}))
console.log(`${keluaran}: CID ${cid} ${jumlah} atom — ${judul}`)
