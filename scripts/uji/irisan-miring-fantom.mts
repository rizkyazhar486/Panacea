// Irisan miring 6-DoF diuji terhadap fantom geometris yang jawabannya diketahui:
// bola 30 mm di voksel anisotropik, penanda di sisi KIRI pasien, dan penyimpanan
// baris terbalik — supaya orientasi, jarak, interpolasi, dan arah kiri-kanan
// diperiksa dengan angka, bukan dengan kemiripan gambar.
import assert from 'node:assert/strict'
import type { Citra } from '../../src/lib/dicom.ts'
import { buatVolumeMpr, type VolumeMpr } from '../../src/lib/dicomMpr.ts'
import { balikanRuang, buatRuangPasien, indeksKePasien, pasienKeIndeks, pusatVolume, type V3 } from '../../src/lib/pencitraan/ruangPasien.ts'
import { bidangDariPose, dipertahankanBidang, poseDariJson, proyeksiKeBidang, type PoseIris } from '../../src/lib/pencitraan/bidangIris.ts'
import { irisMiring, jarakPadaIris, pikselKePasien, sampelTrilinear } from '../../src/lib/pencitraan/irisMiring.ts'

const silang = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

interface Fantom { dim: V3; jarak: V3; iop: [number, number, number, number, number, number]; asal: V3; bentuk: (p: V3) => number }

/** Fantom SINTETIS (bukan pasien, bukan anatomi) langsung sebagai Citra[]. */
function buatFantom(f: Fantom): Citra[] {
  const [nx, ny, nz] = f.dim, [dx, dy, dz] = f.jarak
  const X: V3 = [f.iop[0], f.iop[1], f.iop[2]], Y: V3 = [f.iop[3], f.iop[4], f.iop[5]], N = silang(X, Y)
  return Array.from({ length: nz }, (_, k) => {
    const ipp: V3 = [f.asal[0] + N[0] * dz * k, f.asal[1] + N[1] * dz * k, f.asal[2] + N[2] * dz * k]
    const nilai = new Float32Array(nx * ny)
    let minimum = Infinity, maksimum = -Infinity
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p: V3 = [ipp[0] + X[0] * dx * i + Y[0] * dy * j, ipp[1] + X[1] * dx * i + Y[1] * dy * j, ipp[2] + X[2] * dx * i + Y[2] * dy * j]
      const v = f.bentuk(p)
      nilai[j * nx + i] = v
      minimum = Math.min(minimum, v); maksimum = Math.max(maksimum, v)
    }
    return {
      baris: ny, kolom: nx, bingkai: 1, modalitas: 'OT', nilai, minimum, maksimum, terbalik: false,
      jarakPiksel: [dy, dx], tebalIrisMm: dz, nomorIris: k + 1, posisiPasien: ipp, orientasiPasien: f.iop,
      seriesInstanceUid: '2.25.42', frameOfReferenceUid: '2.25.43', deskripsiSeri: 'SYNTHETIC GEOMETRIC PHANTOM - NOT ANATOMY',
    }
  })
}

const PUSAT_BOLA: V3 = [10, -20, 35], R = 30
const bentuk = (p: V3) => {
  const d = Math.hypot(p[0] - PUSAT_BOLA[0], p[1] - PUSAT_BOLA[1], p[2] - PUSAT_BOLA[2])
  if (d <= R) return 1000
  // Penanda kubus 10 mm di sisi KIRI pasien (+x LPS), setinggi pusat bola.
  if (Math.abs(p[0] - (PUSAT_BOLA[0] + 45)) <= 5 && Math.abs(p[1] - PUSAT_BOLA[1]) <= 5 && Math.abs(p[2] - PUSAT_BOLA[2]) <= 5) return 500
  return 0
}

function volume(f: Fantom): VolumeMpr {
  const h = buatVolumeMpr(buatFantom(f))
  assert.ok(h.ok, h.ok ? '' : h.alasan)
  return h.volume
}

// Voksel anisotropik 1.2 × 1.2 × 3 mm, aksial standar.
const fAksial: Fantom = { dim: [96, 96, 40], jarak: [1.2, 1.2, 3], iop: [1, 0, 0, 0, 1, 0], asal: [10 - 57, -20 - 57, 35 - 58.5], bentuk }
const vA = volume(fAksial)
const rA = buatRuangPasien(vA)
assert.equal(rA.orientasi, 'dicom')
assert.ok(rA.mmSah, 'jarak dari DICOM harus sah untuk mm')
assert.ok(rA.geserIrisDerajat < 1e-6, 'irisan tegak lurus tidak boleh dilaporkan bergeser')

// 1. Pulang-pergi indeks → mm → indeks.
const inv = balikanRuang(rA)!
for (const ijk of [[0, 0, 0], [95, 95, 39], [12.25, 70.5, 17.75]] as V3[]) {
  const kembali = pasienKeIndeks(rA, inv, indeksKePasien(rA, ...ijk))
  kembali.forEach((x, q) => assert.ok(Math.abs(x - ijk[q]) < 1e-9, `pulang-pergi koordinat meleset di sumbu ${q}`))
}

// 2. Irisan aksial yang sejajar grid = irisan sumber, nilai demi nilai.
{
  const kTengah = 20
  const pusat = pusatVolume(rA)
  const z = indeksKePasien(rA, 0, 0, kTengah)[2]
  const pose: PoseIris = { dasar: 'aksial', sudut: [0, 0, 0], geserMm: [0, 0, z - pusat[2]] }
  const b = bidangDariPose(pose, pusat)
  const h = irisMiring(vA, rA, b, { piksel: 96, fovMm: 96 * 1.2 })
  let selisih = 0
  for (let j = 0; j < 96; j++) for (let i = 0; i < 96; i++) selisih = Math.max(selisih, Math.abs(h.nilai[j * 96 + i] - vA.irisan[kTengah].nilai[j * 96 + i]))
  assert.ok(selisih < 1e-3, `irisan aksial sejajar grid berbeda dari sumber (maks selisih ${selisih})`)
  assert.equal(h.cakupan, 1)
}

// 3. Bidang miring sembarang melalui pusat bola → cakram berjari-jari 30 mm (luas πR²).
function luasCakram(v: VolumeMpr, pose: PoseIris, pusatAcuan: V3) {
  const r = buatRuangPasien(v)
  const b = bidangDariPose(pose, pusatAcuan)
  const h = irisMiring(v, r, b, { piksel: 256, fovMm: 160 })
  let px = 0
  for (const x of h.nilai) if (x > 500 && x <= 1000 + 1e-3) px++
  return { mm2: px * h.mmPerPiksel ** 2, h, b, r }
}
for (const sudut of [[0, 0, 0], [35, 0, 0], [20, -50, 15], [80, 30, 0], [-60, 75, 120]] as V3[]) {
  for (const dasar of ['aksial', 'koronal', 'sagital'] as const) {
    const { mm2 } = luasCakram(vA, { dasar, sudut, geserMm: [0, 0, 0] }, PUSAT_BOLA)
    const ideal = Math.PI * R * R
    assert.ok(Math.abs(mm2 - ideal) / ideal < 0.05, `${dasar} ${sudut}: luas cakram ${mm2.toFixed(0)} mm² vs ${ideal.toFixed(0)} mm²`)
  }
}
// Didorong 18 mm sepanjang normal → jari-jari √(30²−18²) = 24 mm.
{
  const { mm2 } = luasCakram(vA, { dasar: 'koronal', sudut: [25, 40, 0], geserMm: [0, 0, 18] }, PUSAT_BOLA)
  const ideal = Math.PI * (R * R - 18 * 18)
  assert.ok(Math.abs(mm2 - ideal) / ideal < 0.06, `bidang yang didorong 18 mm: ${mm2.toFixed(0)} vs ${ideal.toFixed(0)} mm²`)
}

// 4. Kiri pasien di kanan layar (aksial & koronal), anterior di kiri layar (sagital).
function sisiPenanda(v: VolumeMpr, dasar: PoseIris['dasar']) {
  const { h } = luasCakram(v, { dasar, sudut: [0, 0, 0], geserMm: [0, 0, 0] }, PUSAT_BOLA)
  let sx = 0, n = 0
  h.nilai.forEach((x, idx) => { if (Math.abs(x - 500) < 1) { sx += idx % h.lebar; n++ } })
  return { kolomRata: n ? sx / n : NaN, n, tepi: h.tepi, lebar: h.lebar }
}
{
  const ax = sisiPenanda(vA, 'aksial')
  assert.ok(ax.n > 0 && ax.kolomRata > ax.lebar / 2, 'aksial: penanda kiri pasien tidak di kanan layar')
  assert.deepEqual(ax.tepi, { kanan: 'L', kiri: 'R', atas: 'A', bawah: 'P' })
  const kor = sisiPenanda(vA, 'koronal')
  assert.ok(kor.n > 0 && kor.kolomRata > kor.lebar / 2, 'koronal: penanda kiri pasien tidak di kanan layar')
  assert.deepEqual(kor.tepi, { kanan: 'L', kiri: 'R', atas: 'S', bawah: 'I' })
  assert.deepEqual(sisiPenanda(vA, 'sagital').tepi, { kanan: 'P', kiri: 'A', atas: 'S', bawah: 'I' })
}

// 5. Data yang disimpan terbalik (baris ke kanan pasien, kolom ke anterior, irisan turun)
//    tetap tampil dengan kiri pasien di kanan layar: tidak ada pembalikan kiri-kanan.
{
  const fTerbalik: Fantom = { dim: [96, 96, 40], jarak: [1.2, 1.2, 3], iop: [-1, 0, 0, 0, -1, 0], asal: [10 + 57, -20 + 57, 35 - 58.5], bentuk }
  const vT = volume(fTerbalik)
  const ax = sisiPenanda(vT, 'aksial')
  assert.ok(ax.n > 0 && ax.kolomRata > ax.lebar / 2, 'penyimpanan terbalik membalik kiri-kanan di layar')
  const { mm2 } = luasCakram(vT, { dasar: 'sagital', sudut: [10, 20, 30], geserMm: [0, 0, 0] }, PUSAT_BOLA)
  assert.ok(Math.abs(mm2 - Math.PI * R * R) / (Math.PI * R * R) < 0.05, 'penyimpanan terbalik merusak geometri')
}

// 6. Akuisisi miring (IOP tidak sejajar sumbu pasien) tetap memberi bola yang bulat.
{
  const c = Math.cos(0.5), s = Math.sin(0.5)
  const fMiring: Fantom = { dim: [110, 110, 50], jarak: [1.1, 1.1, 2.4], iop: [c, 0, s, 0, 1, 0], asal: [0, 0, 0], bentuk }
  // Letakkan pusat volume di pusat bola.
  const X: V3 = [c, 0, s], Y: V3 = [0, 1, 0], N = silang(X, Y)
  const setengah = (q: V3, n: number, d: number) => q.map((x) => x * d * (n - 1) / 2) as V3
  const [a, b2, c2] = [setengah(X, 110, 1.1), setengah(Y, 110, 1.1), setengah(N, 50, 2.4)]
  fMiring.asal = [PUSAT_BOLA[0] - a[0] - b2[0] - c2[0], PUSAT_BOLA[1] - a[1] - b2[1] - c2[1], PUSAT_BOLA[2] - a[2] - b2[2] - c2[2]]
  const vM = volume(fMiring)
  for (const dasar of ['aksial', 'koronal', 'sagital'] as const) {
    const { mm2 } = luasCakram(vM, { dasar, sudut: [0, 0, 0], geserMm: [0, 0, 0] }, PUSAT_BOLA)
    assert.ok(Math.abs(mm2 - Math.PI * R * R) / (Math.PI * R * R) < 0.05, `akuisisi miring, bidang ${dasar}: ${mm2.toFixed(0)} mm²`)
  }
}

// 7. Slab: MIP ≥ tunggal ≥ MinIP; rata-rata di antaranya; tepi bola menebal pada MIP.
{
  const b = bidangDariPose({ dasar: 'aksial', sudut: [0, 0, 0], geserMm: [0, 0, 24] }, PUSAT_BOLA)
  const base = { piksel: 128, fovMm: 140 }
  const t = irisMiring(vA, rA, b, base)
  const mip = irisMiring(vA, rA, b, { ...base, slab: { tebalMm: 20, mode: 'mip' } })
  const minip = irisMiring(vA, rA, b, { ...base, slab: { tebalMm: 20, mode: 'minip' } })
  const rata = irisMiring(vA, rA, b, { ...base, slab: { tebalMm: 20, mode: 'rata' } })
  let lebihLuas = 0, nT = 0
  for (let q = 0; q < t.nilai.length; q++) {
    if (Number.isNaN(t.nilai[q])) continue
    assert.ok(mip.nilai[q] >= t.nilai[q] - 1e-3 && minip.nilai[q] <= t.nilai[q] + 1e-3, 'urutan MIP/tunggal/MinIP salah')
    assert.ok(rata.nilai[q] <= mip.nilai[q] + 1e-3 && rata.nilai[q] >= minip.nilai[q] - 1e-3, 'rata-rata slab di luar MIP..MinIP')
    if (mip.nilai[q] > 500) lebihLuas++
    if (t.nilai[q] > 500) nT++
  }
  assert.ok(lebihLuas > nT * 1.3, 'MIP 20 mm di tepi bola tidak menangkap bagian bola yang lebih lebar')
  assert.ok(mip.sampelPerPiksel > 10 && t.sampelPerPiksel === 1)
}

// 8. Ukur: diameter cakram melalui pusat = 60 mm (±1 piksel); ruang tanpa jarak sah → tanpa angka.
{
  const { h, b, r } = luasCakram(vA, { dasar: 'koronal', sudut: [30, 0, 0], geserMm: [0, 0, 0] }, PUSAT_BOLA)
  const baris = Math.floor(h.tinggi / 2)
  let kiri = -1, kanan = -1
  for (let x = 0; x < h.lebar; x++) if (h.nilai[baris * h.lebar + x] > 500 && h.nilai[baris * h.lebar + x] <= 1000.001) { if (kiri < 0) kiri = x; kanan = x }
  const mm = jarakPadaIris(r, h, [kiri - 0.5, baris], [kanan + 0.5, baris])!
  assert.ok(Math.abs(mm - 2 * R) <= 2 * h.mmPerPiksel, `diameter terukur ${mm.toFixed(1)} mm, harus 60 mm`)
  const p = pikselKePasien(b, h, h.lebar / 2 - 0.5, h.tinggi / 2 - 0.5)
  p.forEach((x, q) => assert.ok(Math.abs(x - PUSAT_BOLA[q]) < 1e-6, 'piksel tengah bukan pusat bidang'))
  assert.equal(jarakPadaIris({ ...r, mmSah: false }, h, [0, 0], [10, 0]), null, 'jarak asumsi tidak boleh menghasilkan mm')
}

// 9. Di luar volume = NaN, bukan nilai karangan; sisi yang dibuang = arah +n.
{
  assert.ok(Number.isNaN(sampelTrilinear(vA, -0.51, 0, 0)) && Number.isNaN(sampelTrilinear(vA, 0, 0, 39.6)))
  const b = bidangDariPose({ dasar: 'aksial', sudut: [0, 0, 0], geserMm: [0, 0, 0] }, pusatVolume(rA))
  const h = irisMiring(vA, rA, b, { piksel: 64, fovMm: 400 })
  assert.ok(h.cakupan > 0 && h.cakupan < 0.5, 'bidang pandang di luar volume harus kosong (NaN)')
  assert.equal(dipertahankanBidang(b, [b.pusat[0], b.pusat[1], b.pusat[2] - 1]), true)
  assert.equal(dipertahankanBidang(b, [b.pusat[0], b.pusat[1], b.pusat[2] + 1]), false)
  assert.equal(Math.round(proyeksiKeBidang(b, [b.pusat[0] + 3, b.pusat[1], b.pusat[2]]).s), 3)
}

// 10. Resep: hanya pose yang sah diterima.
assert.deepEqual(poseDariJson({ dasar: 'sagital', sudut: [1, 2, 3], geserMm: [4, 5, 6] }), { dasar: 'sagital', sudut: [1, 2, 3], geserMm: [4, 5, 6] })
assert.equal(poseDariJson({ dasar: 'oblique', sudut: [1, 2, 3], geserMm: [4, 5, 6] }), null)
assert.equal(poseDariJson({ dasar: 'aksial', sudut: [1, 2], geserMm: [4, 5, 6] }), null)

console.log('irisan-miring-fantom: pulang-pergi koordinat, irisan aksial = sumber, cakram πR² pada 15 pose miring, kiri pasien di kanan layar (juga data terbalik dan akuisisi miring), slab MIP/MinIP/rata, ukur 60 mm, NaN di luar volume')
