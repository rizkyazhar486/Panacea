// Ikatan kovalen dan keterbenaman atom dari koordinat eksperimen — untuk MENGGAMBAR struktur, bukan mengukurnya.
//
// Rujukan:
// - Cordero B et al. Dalton Trans 2008:2832-2838 — jari-jari kovalen ikatan tunggal (Fe, Mn, Co spin rendah).
// - Di dalam asam amino standar ikatan diambil dari templat residu (nama atom wwPDB Chemical Component
//   Dictionary); di luar itu (ikatan peptida, disulfida, haem, ligan, DNA) dari jarak.
// - Dua atom dianggap berikatan bila jaraknya ≤ jumlah jari-jari kovalen + 0,45 Å; di bawah 0,4 Å keduanya
//   adalah posisi alternatif (altLoc) atom yang sama, bukan ikatan.
// - Keterbenaman: jumlah tetangga berbobot dalam cangkang 10 Å, dinormalkan per struktur. Ini isyarat bayangan
//   untuk mata (ambient occlusion), bukan luas permukaan terakses pelarut — itu `sasa` di validasi.ts.

export const JARI_KOVALEN_A: Readonly<Record<string, number>> = {
  H: 0.31, C: 0.76, N: 0.71, O: 0.66, F: 0.57, P: 1.07, S: 1.05, Se: 1.2, Br: 1.2, I: 1.39,
  Fe: 1.32, Zn: 1.22, Cu: 1.32, Mn: 1.39, Co: 1.26, Ni: 1.24,
}
/** Ion yang terikat oleh muatan, bukan pasangan elektron bersama: tidak pernah digambar sebagai batang. */
const ION = new Set(['Na', 'K', 'Ca', 'Mg', 'Cl', 'Li', 'Sr', 'Ba', 'Cs', 'Rb'])
const TOLERANSI = 0.45
const ALTLOC = 0.4
/** Unsur yang tidak ada di tabel diperlakukan seperti karbon. */
const JARI_LAIN = 0.76

/** Simbol unsur dalam bentuk kanonik (FE → Fe), seperti kunci tabel unsur. */
const kanonik = (e: string) => e.charAt(0).toUpperCase() + e.slice(1).toLowerCase()

/** Sel kubus bersisi `sisi` Å; `sekitar` mengunjungi setiap atom j > i di 27 sel di sekitar atom i. */
function kisi(xyz: ArrayLike<number>, sisi: number) {
  const n = xyz.length / 3
  const sel = new Map<number, number[]>()
  const koordinat = new Int32Array(n * 3)
  const kunci = (x: number, y: number, z: number) => ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024)
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) koordinat[i * 3 + k] = Math.floor(xyz[i * 3 + k] / sisi)
    const key = kunci(koordinat[i * 3], koordinat[i * 3 + 1], koordinat[i * 3 + 2])
    const isi = sel.get(key)
    if (isi) isi.push(i); else sel.set(key, [i])
  }
  return {
    n,
    sekitar(i: number, kunjungi: (j: number, d2: number) => void) {
      const [cx, cy, cz] = [koordinat[i * 3], koordinat[i * 3 + 1], koordinat[i * 3 + 2]]
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        for (const j of sel.get(kunci(cx + dx, cy + dy, cz + dz)) ?? []) {
          if (j <= i) continue
          const ex = xyz[i * 3] - xyz[j * 3], ey = xyz[i * 3 + 1] - xyz[j * 3 + 1], ez = xyz[i * 3 + 2] - xyz[j * 3 + 2]
          kunjungi(j, ex * ex + ey * ey + ez * ez)
        }
      }
    },
  }
}

/**
 * Ikatan atom berat di dalam tiap asam amino standar, menurut nama atom wwPDB Chemical Component Dictionary.
 * Rantai samping permukaan pada endapan lama kerap terdistorsi (Lys CE–NZ 2,6 Å di 4HHB); kimia residunya
 * tetap sama, jadi di dalam residu standar ikatan diambil dari sini, bukan dari jarak.
 */
const TULANG_PUNGGUNG = ['N-CA', 'CA-C', 'C-O', 'C-OXT', 'CA-CB']
const RANTAI_SAMPING: Readonly<Record<string, readonly string[]>> = {
  ALA: [], GLY: [],
  ARG: ['CB-CG', 'CG-CD', 'CD-NE', 'NE-CZ', 'CZ-NH1', 'CZ-NH2'],
  ASN: ['CB-CG', 'CG-OD1', 'CG-ND2'],
  ASP: ['CB-CG', 'CG-OD1', 'CG-OD2'],
  CYS: ['CB-SG'],
  GLN: ['CB-CG', 'CG-CD', 'CD-OE1', 'CD-NE2'],
  GLU: ['CB-CG', 'CG-CD', 'CD-OE1', 'CD-OE2'],
  HIS: ['CB-CG', 'CG-ND1', 'CG-CD2', 'ND1-CE1', 'CD2-NE2', 'CE1-NE2'],
  ILE: ['CB-CG1', 'CB-CG2', 'CG1-CD1'],
  LEU: ['CB-CG', 'CG-CD1', 'CG-CD2'],
  LYS: ['CB-CG', 'CG-CD', 'CD-CE', 'CE-NZ'],
  MET: ['CB-CG', 'CG-SD', 'SD-CE'],
  PHE: ['CB-CG', 'CG-CD1', 'CG-CD2', 'CD1-CE1', 'CD2-CE2', 'CE1-CZ', 'CE2-CZ'],
  PRO: ['CB-CG', 'CG-CD', 'CD-N'],
  SER: ['CB-OG'],
  THR: ['CB-OG1', 'CB-CG2'],
  TRP: ['CB-CG', 'CG-CD1', 'CG-CD2', 'CD1-NE1', 'NE1-CE2', 'CD2-CE2', 'CD2-CE3', 'CE2-CZ2', 'CE3-CZ3', 'CZ2-CH2', 'CZ3-CH2'],
  TYR: ['CB-CG', 'CG-CD1', 'CG-CD2', 'CD1-CE1', 'CD2-CE2', 'CE1-CZ', 'CE2-CZ', 'CZ-OH'],
  VAL: ['CB-CG1', 'CB-CG2'],
}
/** Pasangan templat lebih jauh dari ini dianggap atom yang salah tempat di berkas, bukan ikatan. */
const TEMPLAT_MAKS = 3

/** Identitas residu per atom; tanpa ini setiap ikatan ditentukan dari jarak saja. */
export interface ResiduPerAtom {
  residue: readonly string[]
  atomName: readonly string[]
  /** Satu karakter per atom, seperti berkas spesimen (`'AAAB…'`), atau larik. */
  chain: string | readonly string[]
  resSeq: readonly number[]
  /** Kode sisipan per atom (satu karakter), bila penomoran deposit memakainya. */
  iCode?: string
}

/** Pasangan atom berikatan kovalen, rata [a0, b0, a1, b1, …] dengan a < b. Koordinat dalam ångström. */
export function ikatanKovalen(elemen: readonly string[], xyz: ArrayLike<number>, residu?: ResiduPerAtom): Uint32Array {
  const r = elemen.map((e) => (ION.has(kanonik(e)) ? 0 : JARI_KOVALEN_A[kanonik(e)] ?? JARI_LAIN))
  const kunci = (i: number) => (residu ? `${residu.chain[i]}:${residu.resSeq[i]}${residu.iCode?.[i] ?? ''}:${residu.residue[i]}` : '')
  const bertemplat = (i: number) => Boolean(residu && residu.residue[i] in RANTAI_SAMPING)
  const g = kisi(xyz, 2 * Math.max(JARI_LAIN, ...r) + TOLERANSI)
  const pasangan: number[] = []
  for (let i = 0; i < g.n; i++) {
    if (!r[i]) continue
    g.sekitar(i, (j, d2) => {
      // Di dalam satu asam amino standar, templat yang berlaku.
      if (bertemplat(i) && kunci(i) === kunci(j)) return
      const batas = r[i] + r[j] + TOLERANSI
      if (r[j] && d2 <= batas * batas && d2 >= ALTLOC * ALTLOC) pasangan.push(i, j)
    })
  }
  if (residu) {
    const perResidu = new Map<string, Map<string, number>>()
    for (let i = 0; i < elemen.length; i++) {
      if (!bertemplat(i)) continue
      const atom = perResidu.get(kunci(i)) ?? new Map<string, number>()
      atom.set(residu.atomName[i], i)
      perResidu.set(kunci(i), atom)
    }
    for (const [key, atom] of perResidu) {
      for (const ikatan of [...TULANG_PUNGGUNG, ...RANTAI_SAMPING[key.split(':')[2]]]) {
        const [a, b] = ikatan.split('-').map((nama) => atom.get(nama))
        if (a === undefined || b === undefined) continue
        const d = Math.hypot(xyz[a * 3] - xyz[b * 3], xyz[a * 3 + 1] - xyz[b * 3 + 1], xyz[a * 3 + 2] - xyz[b * 3 + 2])
        if (d <= TEMPLAT_MAKS) pasangan.push(Math.min(a, b), Math.max(a, b))
      }
    }
  }
  return Uint32Array.from(pasangan)
}

/** 0 untuk atom paling terbuka, 1 untuk yang paling terbenam di struktur ini (persentil 5–95, agar satu inti padat atau satu ion lepas tidak meratakan sisanya). */
export function keterbenaman(xyz: ArrayLike<number>, cangkang = 10): Float32Array {
  const g = kisi(xyz, cangkang)
  const skor = new Float32Array(g.n)
  for (let i = 0; i < g.n; i++) {
    g.sekitar(i, (j, d2) => {
      if (d2 >= cangkang * cangkang) return
      const w = 1 - Math.sqrt(d2) / cangkang
      skor[i] += w
      skor[j] += w
    })
  }
  const urut = Float32Array.from(skor).sort()
  const bawah = urut[Math.floor(0.05 * (g.n - 1))] ?? 0
  const atas = urut[Math.floor(0.95 * (g.n - 1))] ?? 0
  const rentang = atas - bawah || 1
  return skor.map((s) => Math.min(1, Math.max(0, (s - bawah) / rentang)))
}
