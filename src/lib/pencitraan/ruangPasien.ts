// Ruang pasien sebuah volume: dari indeks voksel (i kolom, j baris, k irisan)
// ke milimeter dalam sistem koordinat pasien DICOM (LPS: +x kiri pasien,
// +y posterior, +z superior), dan kembali.
//
// Sumbernya hanya tag yang memang tercatat di berkas:
//   - Image Position (Patient) irisan pertama = pusat voksel (0,0,0);
//   - Image Orientation (Patient) = arah i (baris piksel) dan arah j (kolom piksel);
//   - selisih posisi irisan pertama dan terakhir = arah dan jarak k. Selisih
//     itu dipakai apa adanya, bukan normal bidang, supaya irisan bergeser
//     (gantry miring) tetap jatuh di tempat yang benar alih-alih diluruskan diam-diam.
// Bila posisi/orientasi tidak lengkap, ruangnya 'lokal': sumbu voksel saja,
// tanpa huruf anatomi, karena arah kiri-kanan tidak bisa diketahui.
import type { VolumeMpr } from '../dicomMpr'

export type V3 = [number, number, number]

export interface RuangPasien {
  /** Posisi pusat voksel (0,0,0) dalam mm. */
  asal: V3
  /** Satu langkah indeks i, j, k dalam mm (arah DAN jarak). */
  langkahI: V3
  langkahJ: V3
  langkahK: V3
  dim: V3
  /** 'dicom' = dari IPP/IOP; 'lokal' = sumbu voksel tanpa makna anatomi. */
  orientasi: 'dicom' | 'lokal'
  /** Jarak antar-voksel boleh dipakai untuk angka milimeter. */
  mmSah: boolean
  /** Sudut (derajat) antara arah k dan normal bidang; >0,5 = irisan bergeser (gantry miring). */
  geserIrisDerajat: number
}

export const tambah = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const kurang = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const kali = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
export const titik = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const silang = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const panjang = (a: V3) => Math.hypot(a[0], a[1], a[2])
export function satuan(a: V3): V3 {
  const l = panjang(a)
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]
}

export function buatRuangPasien(v: VolumeMpr): RuangPasien {
  const dim: V3 = [v.kolom, v.baris, v.kedalaman]
  const a = v.asalSpasi
  const mmSah = a != null && a.baris === 'dicom' && a.kolom === 'dicom' && a.iris !== 'asumsi'
  const pertama = v.irisan[0]?.posisiPasien
  const terakhir = v.irisan[v.irisan.length - 1]?.posisiPasien
  const o = v.orientasiPasien
  if (o && pertama && terakhir && v.kedalaman > 1) {
    const arahI = satuan([o[0], o[1], o[2]])
    const arahJ = satuan([o[3], o[4], o[5]])
    const langkahK = kali(kurang(terakhir, pertama), 1 / (v.kedalaman - 1))
    const normal = satuan(silang(arahI, arahJ))
    const cos = Math.min(1, Math.abs(titik(satuan(langkahK), normal)))
    return {
      asal: [...pertama] as V3,
      langkahI: kali(arahI, v.jarakKolomMm),
      langkahJ: kali(arahJ, v.jarakBarisMm),
      langkahK,
      dim,
      orientasi: 'dicom',
      mmSah,
      geserIrisDerajat: (Math.acos(cos) * 180) / Math.PI,
    }
  }
  return {
    asal: [0, 0, 0],
    langkahI: [v.jarakKolomMm, 0, 0],
    langkahJ: [0, v.jarakBarisMm, 0],
    langkahK: [0, 0, v.jarakIrisMm],
    dim,
    orientasi: 'lokal',
    mmSah,
    geserIrisDerajat: 0,
  }
}

/** Indeks voksel (boleh pecahan) → mm. */
export function indeksKePasien(r: RuangPasien, i: number, j: number, k: number): V3 {
  return [
    r.asal[0] + i * r.langkahI[0] + j * r.langkahJ[0] + k * r.langkahK[0],
    r.asal[1] + i * r.langkahI[1] + j * r.langkahJ[1] + k * r.langkahK[1],
    r.asal[2] + i * r.langkahI[2] + j * r.langkahJ[2] + k * r.langkahK[2],
  ]
}

/** Matriks balikan 3x3 (baris-mayor) dari kolom langkahI, langkahJ, langkahK; null bila singular. */
export function balikanRuang(r: RuangPasien): number[] | null {
  const [a, b, c] = [r.langkahI, r.langkahJ, r.langkahK]
  // Kolom matriks = a, b, c. Balikan = adj / det, dengan baris = silang kolom.
  const bc = silang(b, c), ca = silang(c, a), ab = silang(a, b)
  const det = titik(a, bc)
  if (!(Math.abs(det) > 1e-12)) return null
  return [...kali(bc, 1 / det), ...kali(ca, 1 / det), ...kali(ab, 1 / det)]
}

/** mm → indeks voksel pecahan, memakai balikan yang sudah dihitung. */
export function pasienKeIndeks(r: RuangPasien, inv: readonly number[], p: V3): V3 {
  const d = kurang(p, r.asal)
  return [
    inv[0] * d[0] + inv[1] * d[1] + inv[2] * d[2],
    inv[3] * d[0] + inv[4] * d[1] + inv[5] * d[2],
    inv[6] * d[0] + inv[7] * d[1] + inv[8] * d[2],
  ]
}

/** mm → voksel bulat terdekat; null bila titik jatuh di luar volume. */
export function pasienKeVoksel(r: RuangPasien, inv: readonly number[], p: V3): { x: number; y: number; z: number } | null {
  const [i, j, k] = pasienKeIndeks(r, inv, p).map(Math.round)
  if (i < 0 || j < 0 || k < 0 || i >= r.dim[0] || j >= r.dim[1] || k >= r.dim[2]) return null
  return { x: i, y: j, z: k }
}

/** Sisi kotak volume terpanjang (mm): bidang pandang awal yang tidak didominasi area kosong. */
export function sisiTerpanjangMm(r: RuangPasien): number {
  return Math.max(panjang(r.langkahI) * r.dim[0], panjang(r.langkahJ) * r.dim[1], panjang(r.langkahK) * r.dim[2])
}

/** Jarak voksel terkecil (mm): langkah wajar untuk mendorong bidang. */
export function langkahTerkecilMm(r: RuangPasien): number {
  return Math.min(panjang(r.langkahI), panjang(r.langkahJ), panjang(r.langkahK))
}

/** Pusat geometris volume dalam mm. */
export function pusatVolume(r: RuangPasien): V3 {
  return indeksKePasien(r, (r.dim[0] - 1) / 2, (r.dim[1] - 1) / 2, (r.dim[2] - 1) / 2)
}

/** Panjang diagonal kotak volume dalam mm: bidang miring mana pun muat di dalamnya. */
export function diagonalMm(r: RuangPasien): number {
  const [ni, nj, nk] = r.dim
  return panjang(tambah(tambah(kali(r.langkahI, ni), kali(r.langkahJ, nj)), kali(r.langkahK, nk)))
}

/** Konversi koordinat atau vektor arah dari NIfTI RAS (+X Kanan, +Y Anterior, +Z Superior) ke DICOM LPS (+X Kiri, +Y Posterior, +Z Superior). */
export const rasKeLps = (v: V3): V3 => [-v[0], -v[1], v[2]]

/** Konversi balik dari DICOM LPS ke NIfTI RAS (involusi diagonal (-1, -1, +1)). */
export const lpsKeRas = (v: V3): V3 => [-v[0], -v[1], v[2]]

const HURUF: [string, string][] = [['L', 'R'], ['P', 'A'], ['S', 'I']]

/**
 * Huruf orientasi untuk sebuah arah LPS, mis. 'L', 'LP', 'SA'. Komponen di bawah
 * 0,2 tidak disebut supaya bidang yang nyaris aksial tidak berlabel tiga huruf.
 * Ruang 'lokal' tidak punya huruf: arah kiri-kanan tidak diketahui.
 */
export function hurufArah(r: RuangPasien, arah: V3): string {
  if (r.orientasi !== 'dicom') return ''
  const s = satuan(arah)
  return [0, 1, 2]
    .filter((i) => Math.abs(s[i]) >= 0.2)
    .sort((a, b) => Math.abs(s[b]) - Math.abs(s[a]))
    .map((i) => (s[i] > 0 ? HURUF[i][0] : HURUF[i][1]))
    .join('')
}
