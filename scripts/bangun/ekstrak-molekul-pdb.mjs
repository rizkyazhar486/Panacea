// Mengubah struktur PDB nyata (RCSB, CC0 1.0) menjadi JSON ringkas untuk level Molekul di tangga skala Body.
// Air dibuang; atom berat dan ligan (mis. heme) dipertahankan apa adanya, koordinat dalam ångström.
// Pemakaian: node scripts/bangun/ekstrak-molekul-pdb.mjs <ID PDB> <keluaran.json> [--rantai=C] [--berkas=unduhan.pdb]
//   --rantai  hanya rantai ini (bila kristal memuat beberapa salinan molekul yang sama)
//   --berkas  baca berkas PDB lengkap yang sudah diunduh, mis. dari arsip resmi wwPDB di AWS (pdbsnapshots)
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const [id, keluaran, ...opsi] = process.argv.slice(2)
if (!id || !keluaran) throw new Error('pemakaian: <ID PDB> <keluaran.json> [--rantai=C] [--berkas=unduhan.pdb]')
const nilai = (nama) => opsi.find((o) => o.startsWith(`--${nama}=`))?.slice(nama.length + 3)
const hanya = nilai('rantai')
const unduh = async () => {
  const res = await fetch(`https://files.rcsb.org/download/${id}.pdb`)
  if (!res.ok) throw new Error(`${res.status} ${id}`)
  return res.text()
}
const teks = nilai('berkas') ? readFileSync(nilai('berkas'), 'utf8') : await unduh()
if (!new RegExp(`^HEADER.{56}${id}`, 'mi').test(teks)) throw new Error(`berkas bukan ${id}`)

const judul = teks.split('\n').filter((l) => l.startsWith('TITLE')).map((l) => l.slice(10).trim()).join(' ').replace(/\s+/g, ' ')
const metode = teks.split('\n').find((l) => l.startsWith('EXPDTA'))?.slice(10).trim() ?? ''
const organisme = [...new Set([...teks.matchAll(/^SOURCE .*ORGANISM_SCIENTIFIC: ([^;]+);?/gm)].map((m) => m[1].trim()))]
const resolusi = /REMARK {3}2 RESOLUTION\.\s+([\d.]+) ANGSTROMS/.exec(teks)?.[1] ?? null

const unsur = [], xyz = [], rantai = [], residu = [], nomorRes = [], namaAtom = [], sisipan = []
for (const l of teks.split('\n')) {
  if (!l.startsWith('ATOM') && !l.startsWith('HETATM')) continue
  const namaRes = l.slice(17, 20).trim()
  if (namaRes === 'HOH' || (hanya && l[21] !== hanya)) continue
  if (l[16] !== ' ' && l[16] !== 'A') continue // konformasi alternatif: hanya A
  const e = (l.slice(76, 78).trim() || l.slice(12, 14).trim()).replace(/^(.)(.*)$/, (_, a, b) => a.toUpperCase() + b.toLowerCase())
  unsur.push(e); rantai.push(l[21]); residu.push(namaRes)
  // Nomor residu (kolom 23–26) dan nama atom (13–16) persis dari berkas, agar memilih satu atom bisa menyebut residunya dengan tepat.
  nomorRes.push(+l.slice(22, 26)); namaAtom.push(l.slice(12, 16).trim())
  // Kode sisipan (kolom 27): residu 159 dan 159A adalah dua residu berbeda.
  sisipan.push(l[26] ?? ' ')
  xyz.push(+l.slice(30, 38), +l.slice(38, 46), +l.slice(46, 54))
}
// Dipusatkan pada titik berat geometris agar kamera penampil berporos di tengah molekul.
const n = unsur.length
const c = [0, 1, 2].map((a) => { let t = 0; for (let i = a; i < xyz.length; i += 3) t += xyz[i]; return t / n })
const pusat = xyz.map((v, i) => Math.round((v - c[i % 3]) * 100) / 100)

writeFileSync(keluaran, JSON.stringify({
  source: `https://www.rcsb.org/structure/${id}`, licence: 'CC0 1.0 (wwPDB)', pdbId: id, title: judul, organism: organisme, method: metode,
  resolutionAngstrom: resolusi === null ? null : Number(resolusi), unit: 'angstrom',
  element: unsur, chain: rantai.join(''), residue: residu, resSeq: nomorRes, atomName: namaAtom, ...(sisipan.some((s) => s !== ' ') && { iCode: sisipan.join('') }), xyz: pusat,
}))
console.log(`${keluaran}: ${id} ${n} atom, ${organisme.join('/') || 'tanpa organisme'}, ${metode} ${resolusi ?? '-'} Å — ${judul}\n  asal sha256 ${createHash('sha256').update(teks).digest('hex')}\n  hasil sha256 ${createHash('sha256').update(readFileSync(keluaran)).digest('hex')}`)
