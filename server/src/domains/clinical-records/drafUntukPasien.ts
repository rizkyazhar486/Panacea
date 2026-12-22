import { isDeepStrictEqual } from 'node:util'
// Gerbang MD (Draft -> Reviewed -> Signed) di sisi PEMBACA pasien.
//
// Tanda tangan sudah tidak bisa dipalsukan (rekamKlinis.ts), tetapi draf yang ditulis klinisi atau pipeline AI di
// sesi klinisi tetap terkirim ke akun pasien sebelum ditandatangani. Aturan di sini:
// - selama rekam belum bertanda tangan server, diagnosis, rencana, tata laksana, prognosis dan rekomendasi operasi
//   yang ditulis ORANG LAIN ditahan dari pembaca pasien, dan pasien diberi tahu bahwa ada draf yang menunggu;
// - tulisan pasien sendiri, butir rencana yang sudah diverifikasi klinisi, dan isi yang sudah pernah ditandatangani
//   (identik dengan versi bertanda tangan di riwayat) tetap terlihat;
// - simpanan dari pasien tidak dapat menghapus atau mengubah bagian yang ditahan: nilainya dikembalikan dari server.
// Murni: tanpa jam, acak atau I/O.

/** Kolom penilaian klinis di tingkat atas rekam. Penulisnya dicap di asalIsian oleh rekamKlinis.ts. */
export const KOLOM_PENILAIAN = ['primaryDiagnosis', 'prognosis', 'labEkgInterpretation', 'supportive', 'surgery', 'aiExamDraft'] as const
export const DAFTAR_BUTIR = ['problems', 'plan'] as const

export const rekamBertandaTangan = (r: any): boolean => Boolean(r?.signedAt && r?.signedById)

export const kunciButir = (d: string, id: unknown) => `${d}:${String(id)}`
/** Isi klinis butir tanpa status dan cap server: menyimpan ulang butir yang sama tidak mengganti penulisnya. */
export function isiButir(b: any): Record<string, unknown> {
  const { source: _s, status: _t, verifiedById: _i, verifiedAt: _a, safetyOverride: _o, ...isi } = b ?? {}
  return isi
}

const daftar = (x: unknown): any[] => (Array.isArray(x) ? x : [])

/** Cap penulis bila ada. Data lama tanpa cap: gagal tertutup bila ada tanda klinisi/orang lain pernah menulis rekam ini. */
function ditulisOrangLain(r: any, kunci: string, sumber: unknown, pembacaId: string): boolean {
  const oleh = r?.asalIsian?.[kunci]?.olehId
  if (oleh) return oleh !== pembacaId
  return sumber === 'Dokter' || Object.values(r?.asalIsian ?? {}).some((c: any) => c?.olehId && c.olehId !== pembacaId)
}

function kolomDitahan(r: any, k: string, pembacaId: string, tertanda: readonly any[]): boolean {
  if (r?.[k] === undefined || r[k] === null || r[k] === '') return false
  return ditulisOrangLain(r, k, r[k]?.source, pembacaId) && !tertanda.some((v) => isDeepStrictEqual(v?.[k], r[k]))
}

function butirDitahan(r: any, b: any, d: string, pembacaId: string, tertanda: readonly any[]): boolean {
  // Disalin server dari kunjungan bertanda tangan; begitu isinya diubah ia punya cap penulis baru.
  if (b?.carriedFrom && !r?.asalIsian?.[kunciButir(d, b?.id)]) return false
  if (d === 'plan' && b?.status === 'diverifikasi' && b?.verifiedById) return false
  return ditulisOrangLain(r, kunciButir(d, b?.id), b?.source, pembacaId) && !tertanda.some((v) => daftar(v?.[d]).some((x) => isDeepStrictEqual(x, b)))
}

const versiTertanda = (r: any, riwayat: readonly any[]) =>
  riwayat.filter((v) => rekamBertandaTangan(v) && (v?.recordId === r?.id || v?.id === r?.id))

/** Salinan rekam yang boleh dilihat pembaca pasien. Rekam bertanda tangan dikembalikan apa adanya. */
export function rekamUntukPasien(r: any, pembacaId: string, riwayat: readonly any[] = []): any {
  if (!r || typeof r !== 'object' || rekamBertandaTangan(r)) return r
  const tertanda = versiTertanda(r, riwayat)
  const keluar: any = { ...r }
  const ditahan: string[] = []
  for (const k of KOLOM_PENILAIAN) if (kolomDitahan(r, k, pembacaId, tertanda)) { delete keluar[k]; ditahan.push(k) }
  for (const d of DAFTAR_BUTIR) {
    if (!Array.isArray(r[d])) continue
    const boleh = r[d].filter((b: any) => !butirDitahan(r, b, d, pembacaId, tertanda))
    if (boleh.length !== r[d].length) { keluar[d] = boleh; ditahan.push(d) }
  }
  return ditahan.length ? { ...keluar, menungguTandaTangan: ditahan } : r
}

/** Simpanan pasien di atas draf yang ditahan: bagian yang ditahan selalu kembali ke nilai server. */
export function pulihkanYangDitahan(lama: any | undefined, baru: any, pembacaId: string, riwayat: readonly any[] = []): any {
  const { menungguTandaTangan: _penanda, ...r } = baru ?? {}
  if (!lama || rekamBertandaTangan(lama)) return r
  const tertanda = versiTertanda(lama, riwayat)
  for (const k of KOLOM_PENILAIAN) if (kolomDitahan(lama, k, pembacaId, tertanda)) r[k] = structuredClone(lama[k])
  for (const d of DAFTAR_BUTIR) {
    const tahan = new Set(daftar(lama[d]).filter((b) => butirDitahan(lama, b, d, pembacaId, tertanda)).map((b) => String(b?.id)))
    if (!tahan.size) continue
    // Urutan server dipertahankan; butir baru dari pasien menyusul di belakang.
    const kiriman = new Map(daftar(r[d]).map((b) => [String(b?.id), b]))
    const urut: any[] = []
    for (const b of daftar(lama[d])) {
      const id = String(b?.id)
      if (tahan.has(id)) urut.push(structuredClone(b))
      else if (kiriman.has(id)) urut.push(kiriman.get(id))
      kiriman.delete(id)
    }
    r[d] = [...urut, ...kiriman.values()]
  }
  return r
}

/** Terapkan rekamUntukPasien pada setiap tabel rekam milik pasien yang dibaca sebagai pasien (bukan klinisi). */
export function klinisUntukPasien<C extends { records: Record<string, any>; recordEncounters?: Record<string, any[]>; recordHistory?: Record<string, any[]> }>(
  c: C, pembacaId: string, dibacaSebagaiPasien: (patientId: string) => boolean,
): C {
  const riwayat = (pid: string) => (c.recordHistory && Object.prototype.hasOwnProperty.call(c.recordHistory, pid) ? c.recordHistory[pid] : [])
  const satu = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).map(([pid, r]) => [pid, dibacaSebagaiPasien(pid) ? rekamUntukPasien(r, pembacaId, riwayat(pid)) : r]))
  const banyak = (o: Record<string, any[]> | undefined) => o && Object.fromEntries(Object.entries(o).map(([pid, rs]) => [pid, dibacaSebagaiPasien(pid) ? daftar(rs).map((r) => rekamUntukPasien(r, pembacaId, riwayat(pid))) : rs]))
  return { ...c, records: satu(c.records), recordEncounters: banyak(c.recordEncounters), recordHistory: banyak(c.recordHistory) } as C
}
