// Irisan miring dihitung dari voksel asli — bukan gambar jadi, bukan tekstur 8-bit.
//
// Setiap piksel keluaran adalah satu titik di bidang (mm, ruang pasien). Titik
// itu dibalik ke indeks voksel pecahan lalu diinterpolasi trilinear dari nilai
// Float32 asli (HU untuk CT). Titik di luar volume menjadi NaN: tidak ada nilai
// yang dikarang untuk tempat yang tidak dipindai.
//
// Slab tebal (MIP / MinIP / rata-rata) mengambil sampel sepanjang normal dengan
// langkah setengah jarak voksel terkecil, di dalam tebal yang diminta.
import type { VolumeMpr } from '../dicomMpr'
import { titikPadaBidang, type BidangIris } from './bidangIris'
import { balikanRuang, hurufArah, kali, langkahTerkecilMm, pasienKeIndeks, type RuangPasien, type V3 } from './ruangPasien'

export type ModeSlab = 'tunggal' | 'mip' | 'minip' | 'rata'

export interface OpsiIris {
  /** Jumlah piksel keluaran per sisi (bujur sangkar). */
  piksel: number
  /** Lebar bidang pandang dalam mm; piksel isotropik = fovMm / piksel. */
  fovMm: number
  slab?: { tebalMm: number; mode: ModeSlab }
}

export interface HasilIris {
  nilai: Float32Array
  lebar: number
  tinggi: number
  mmPerPiksel: number
  /** Huruf orientasi di tepi kanan/kiri/atas/bawah; kosong bila ruang lokal. */
  tepi: { kanan: string; kiri: string; atas: string; bawah: string }
  /** Pecahan piksel yang jatuh di dalam volume. */
  cakupan: number
  sampelPerPiksel: number
}

/** Nilai trilinear di indeks pecahan; NaN di luar kotak voksel (±½ voksel dari pusat tepi). */
export function sampelTrilinear(v: VolumeMpr, i: number, j: number, k: number): number {
  const nx = v.kolom, ny = v.baris, nz = v.kedalaman
  if (!(i >= -0.5 && i <= nx - 0.5 && j >= -0.5 && j <= ny - 0.5 && k >= -0.5 && k <= nz - 0.5)) return Number.NaN
  const ci = Math.min(nx - 1, Math.max(0, i)), cj = Math.min(ny - 1, Math.max(0, j)), ck = Math.min(nz - 1, Math.max(0, k))
  // Sel interpolasi terakhir dimulai di n-2, supaya tetangga +1 selalu ada.
  const i0 = Math.min(Math.max(0, nx - 2), Math.floor(ci))
  const j0 = Math.min(Math.max(0, ny - 2), Math.floor(cj))
  const k0 = Math.min(Math.max(0, nz - 2), Math.floor(ck))
  const i1 = Math.min(nx - 1, i0 + 1), j1 = Math.min(ny - 1, j0 + 1), k1 = Math.min(nz - 1, k0 + 1)
  const fx = ci - i0, fy = cj - j0, fz = ck - k0
  const a = v.irisan[k0].nilai, b = v.irisan[k1].nilai
  const r0 = j0 * nx, r1 = j1 * nx
  const c00 = a[r0 + i0] * (1 - fx) + a[r0 + i1] * fx
  const c10 = a[r1 + i0] * (1 - fx) + a[r1 + i1] * fx
  const c01 = b[r0 + i0] * (1 - fx) + b[r0 + i1] * fx
  const c11 = b[r1 + i0] * (1 - fx) + b[r1 + i1] * fx
  return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz
}

export function irisMiring(v: VolumeMpr, r: RuangPasien, b: BidangIris, o: OpsiIris): HasilIris {
  const n = Math.max(8, Math.min(1024, Math.round(o.piksel)))
  const mm = Math.max(1e-6, o.fovMm) / n
  const inv = balikanRuang(r)
  const nilai = new Float32Array(n * n).fill(Number.NaN)
  const tepi = {
    kanan: hurufArah(r, b.u), kiri: hurufArah(r, kali(b.u, -1)),
    bawah: hurufArah(r, b.v), atas: hurufArah(r, kali(b.v, -1)),
  }
  if (!inv) return { nilai, lebar: n, tinggi: n, mmPerPiksel: mm, tepi, cakupan: 0, sampelPerPiksel: 0 }

  // Offset sepanjang normal untuk slab; satu sampel di bidang untuk mode tunggal.
  const mode = o.slab && o.slab.tebalMm > 0 && o.slab.mode !== 'tunggal' ? o.slab.mode : 'tunggal'
  const offset: number[] = [0]
  if (mode !== 'tunggal' && o.slab) {
    const step = Math.max(0.05, langkahTerkecilMm(r) / 2)
    const jumlah = Math.max(1, Math.min(256, Math.ceil(o.slab.tebalMm / step) + 1))
    offset.length = 0
    for (let q = 0; q < jumlah; q++) offset.push(jumlah === 1 ? 0 : -o.slab.tebalMm / 2 + (q * o.slab.tebalMm) / (jumlah - 1))
  }

  // Indeks pecahan berubah linear terhadap (s, t, d): hitung titik awal dan tiga langkahnya sekali.
  const awal = pasienKeIndeks(r, inv, titikPadaBidang(b, -o.fovMm / 2 + mm / 2, -o.fovMm / 2 + mm / 2))
  // Perubahan indeks untuk satu langkah mm ke arah tertentu (titik dari asal, jadi asal saling hapus).
  const delta = (arah: V3, s: number): V3 =>
    pasienKeIndeks(r, inv, [r.asal[0] + arah[0] * s, r.asal[1] + arah[1] * s, r.asal[2] + arah[2] * s])
  const du = delta(b.u, mm), dv = delta(b.v, mm), dn = delta(b.n, 1)

  let dalam = 0
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const bi = awal[0] + x * du[0] + y * dv[0]
      const bj = awal[1] + x * du[1] + y * dv[1]
      const bk = awal[2] + x * du[2] + y * dv[2]
      let hasil = Number.NaN, jumlah = 0, total = 0
      for (const d of offset) {
        const s = sampelTrilinear(v, bi + d * dn[0], bj + d * dn[1], bk + d * dn[2])
        if (Number.isNaN(s)) continue
        if (mode === 'mip') hasil = jumlah === 0 || s > hasil ? s : hasil
        else if (mode === 'minip') hasil = jumlah === 0 || s < hasil ? s : hasil
        else { total += s; hasil = s }
        jumlah++
      }
      if (jumlah === 0) continue
      nilai[y * n + x] = mode === 'rata' ? total / jumlah : hasil
      dalam++
    }
  }
  return { nilai, lebar: n, tinggi: n, mmPerPiksel: mm, tepi, cakupan: dalam / (n * n), sampelPerPiksel: offset.length }
}

/** Piksel keluaran → titik mm di bidang (untuk crosshair, ukur, dan sinkron 3D). */
export function pikselKePasien(b: BidangIris, h: Pick<HasilIris, 'lebar' | 'tinggi' | 'mmPerPiksel'>, x: number, y: number): V3 {
  const s = (x + 0.5 - h.lebar / 2) * h.mmPerPiksel
  const t = (y + 0.5 - h.tinggi / 2) * h.mmPerPiksel
  return titikPadaBidang(b, s, t)
}

/** Jarak dua piksel pada irisan, mm; null bila jarak voksel tidak sah untuk angka mm. */
export function jarakPadaIris(r: RuangPasien, h: Pick<HasilIris, 'mmPerPiksel'>, a: [number, number], c: [number, number]): number | null {
  if (!r.mmSah) return null
  return Math.hypot(c[0] - a[0], c[1] - a[1]) * h.mmPerPiksel
}
