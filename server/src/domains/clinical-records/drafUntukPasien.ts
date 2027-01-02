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
// - anamnesis dan pemeriksaan fisik (data teramati, bukan penilaian) tidak ditahan; keduanya punya cap asal sendiri;
// - lembar edukasi dan temuan spasial buatan klinisi mengikuti aturan yang sama (bagian bawah berkas ini).
// Murni: tanpa jam, acak atau I/O.

/** Kolom penilaian klinis di tingkat atas rekam. Penulisnya dicap di asalIsian oleh rekamKlinis.ts. */
export const KOLOM_PENILAIAN = ['primaryDiagnosis', 'prognosis', 'labEkgInterpretation', 'supportive', 'surgery', 'aiExamDraft', 'anthropometry', 'references'] as const
/** careEpisodes menyalin judul dan kode diagnosis utama, jadi ia ditahan bersama diagnosisnya. */
export const DAFTAR_BUTIR = ['problems', 'plan', 'careEpisodes'] as const

export const rekamBertandaTangan = (r: any): boolean => Boolean(r?.signedAt && r?.signedById)

export const kunciButir = (d: string, id: unknown) => `${d}:${String(id)}`
/** Isi klinis butir tanpa status dan cap server: menyimpan ulang butir yang sama tidak mengganti penulisnya. */
export function isiButir(b: any): Record<string, unknown> {
  const { source: _s, status: _t, verifiedById: _i, verifiedAt: _a, safetyOverride: _o, ...isi } = b ?? {}
  return isi
}

const daftar = (x: unknown): any[] => (Array.isArray(x) ? x : [])

/** Ada jejak orang selain pembaca pernah menulis, memverifikasi atau menandatangani versi rekam ini. */
export function adaPenulisLain(r: any, pembacaId: string): boolean {
  const lain = (id: unknown) => Boolean(id) && id !== pembacaId
  return Object.values(r?.asalIsian ?? {}).some((c: any) => lain(c?.olehId))
    || lain(r?.signedById) || Boolean(r?.signedBy) || lain(r?.physicalExam?.verifiedById) || r?.physicalExam?.doctorVerified === true
    || r?.primaryDiagnosis?.source === 'Dokter'
    || [...daftar(r?.problems), ...daftar(r?.plan)].some((b) => b?.source === 'Dokter' || lain(b?.verifiedById))
}

/** Konteks pembaca: versi bertanda tangan, dan apakah isi TANPA cap penulis boleh dianggap milik pembaca. */
interface Konteks { pembacaId: string; tertanda: readonly any[]; tanpaCapMilikPembaca: boolean }

/**
 * Data lama tanpa cap gagal tertutup: hanya dianggap tulisan pembaca bila ini rekam DIRI-nya dan tidak ada jejak
 * penulis lain, baik di rekam sekarang maupun di versi mana pun di riwayat.
 */
function konteks(r: any, pembacaId: string, riwayat: readonly any[], rekamDiri: boolean): Konteks {
  const versi = riwayat.filter((v) => v?.recordId === r?.id || v?.id === r?.id)
  return {
    pembacaId, tertanda: versi.filter(rekamBertandaTangan),
    tanpaCapMilikPembaca: rekamDiri && ![r, ...versi].some((v) => adaPenulisLain(v, pembacaId)),
  }
}

function ditulisOrangLain(r: any, kunci: string, k: Konteks): boolean {
  const oleh = r?.asalIsian?.[kunci]?.olehId
  return oleh ? oleh !== k.pembacaId : !k.tanpaCapMilikPembaca
}

function kolomDitahan(r: any, k: string, ktx: Konteks): boolean {
  if (r?.[k] === undefined || r[k] === null || r[k] === '' || (Array.isArray(r[k]) && !r[k].length)) return false
  return ditulisOrangLain(r, k, ktx) && !ktx.tertanda.some((v) => isDeepStrictEqual(v?.[k], r[k]))
}

function butirDitahan(r: any, b: any, d: string, ktx: Konteks): boolean {
  // Disalin server dari kunjungan bertanda tangan; begitu isinya diubah ia punya cap penulis baru.
  if (b?.carriedFrom && !r?.asalIsian?.[kunciButir(d, b?.id)]) return false
  if (d === 'plan' && b?.status === 'diverifikasi' && b?.verifiedById) return false
  return ditulisOrangLain(r, kunciButir(d, b?.id), ktx) && !ktx.tertanda.some((v) => daftar(v?.[d]).some((x) => isDeepStrictEqual(x, b)))
}

/** Salinan rekam yang boleh dilihat pembaca pasien. Rekam bertanda tangan dikembalikan apa adanya. `rekamDiri`: id rekam ini id diri pembaca. */
export function rekamUntukPasien(r: any, pembacaId: string, riwayat: readonly any[] = [], rekamDiri = false): any {
  if (!r || typeof r !== 'object' || rekamBertandaTangan(r)) return r
  const ktx = konteks(r, pembacaId, riwayat, rekamDiri)
  const keluar: any = { ...r }
  const ditahan: string[] = []
  for (const k of KOLOM_PENILAIAN) if (kolomDitahan(r, k, ktx)) {
    if (Array.isArray(r[k])) keluar[k] = []; else delete keluar[k] // klien membaca .length pada daftar
    ditahan.push(k)
  }
  for (const d of DAFTAR_BUTIR) {
    if (!Array.isArray(r[d])) continue
    const boleh = r[d].filter((b: any) => !butirDitahan(r, b, d, ktx))
    if (boleh.length !== r[d].length) { keluar[d] = boleh; ditahan.push(d) }
  }
  return ditahan.length ? { ...keluar, menungguTandaTangan: ditahan } : r
}

/** Butir yang dipertahankan kembali ke nilai server, dalam urutan server; butir baru dari pasien menyusul di belakang. */
function gabungButir(server: any[], kirimanPasien: any[], pertahankan: ReadonlySet<string>): any[] {
  const kiriman = new Map(kirimanPasien.map((b) => [String(b?.id), b]))
  const urut: any[] = []
  for (const b of server) {
    const id = String(b?.id)
    if (pertahankan.has(id)) urut.push(structuredClone(b))
    else if (kiriman.has(id)) urut.push(kiriman.get(id))
    kiriman.delete(id)
  }
  return [...urut, ...kiriman.values()]
}
const kosong = (x: unknown) => x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length)

/**
 * Pasien menyimpan dari salinan yang dimuat SEBELUM dokter menandatangani. Penandanya menyebut bagian yang tidak pernah ia
 * lihat; yang hilang di sana bukan penghapusan. Salinan yang dimuat sesudah tanda tangan tidak membawa penanda.
 */
function pulihkanYangTakTerlihat(lama: any, r: any, penanda: unknown, pembacaId: string): any {
  const ditahan = new Set(daftar(penanda))
  for (const k of KOLOM_PENILAIAN) if (ditahan.has(k) && kosong(r[k]) && !kosong(lama[k])) r[k] = structuredClone(lama[k])
  for (const d of DAFTAR_BUTIR) if (ditahan.has(d)) {
    const ada = new Set(daftar(r[d]).map((b) => String(b?.id)))
    const hilang = daftar(lama[d]).filter((b) => !ada.has(String(b?.id)) && lama.asalIsian?.[kunciButir(d, b?.id)]?.olehId !== pembacaId)
    if (hilang.length) r[d] = gabungButir(daftar(lama[d]), daftar(r[d]), new Set(hilang.map((b) => String(b?.id))))
  }
  return r
}

/** Simpanan pasien di atas draf yang ditahan: bagian yang ditahan selalu kembali ke nilai server. */
export function pulihkanYangDitahan(lama: any | undefined, baru: any, pembacaId: string, riwayat: readonly any[] = [], rekamDiri = false): any {
  const { menungguTandaTangan: penanda, ...r } = baru ?? {}
  if (!lama) return r
  if (rekamBertandaTangan(lama)) return pulihkanYangTakTerlihat(lama, r, penanda, pembacaId)
  const ktx = konteks(lama, pembacaId, riwayat, rekamDiri)
  for (const k of KOLOM_PENILAIAN) if (kolomDitahan(lama, k, ktx)) r[k] = structuredClone(lama[k])
  for (const d of DAFTAR_BUTIR) {
    const tahan = new Set(daftar(lama[d]).filter((b) => butirDitahan(lama, b, d, ktx)).map((b) => String(b?.id)))
    if (tahan.size) r[d] = gabungButir(daftar(lama[d]), daftar(r[d]), tahan)
  }
  return r
}

/** Id rekam yang belum bertanda tangan saat lembar disimpan. Dicap server; lembar menunggu tanda tangan pada SEMUANYA. */
export const rekamYangDitunggu = (rekam: readonly any[]): string[] => [...new Set(rekam.filter((r) => r?.id && !rekamBertandaTangan(r)).map((r) => String(r.id)))]

/**
 * Lembar edukasi dibuat dari diagnosis pada draf. Lembar buatan orang lain baru keluar setelah setiap rekam yang masih
 * draf saat lembar itu disimpan ditandatangani, pada atau sesudah waktu simpan. Penunjuk "rekam terakhir" tidak dipakai:
 * menyimpan ulang kunjungan lain yang sudah bertanda tangan tidak boleh melepas lembar. Tanpa cap: gagal tertutup.
 */
export function edukasiBolehDilihatPasien(lembar: any, aktif: readonly any[], riwayat: readonly any[], pembacaId: string, rekamDiri = false): boolean {
  const cap = lembar?.dicatatOleh
  if (cap?.id && cap.id === pembacaId) return true
  const semua = [...aktif, ...riwayat]
  if (!cap?.id && rekamDiri && !semua.some((v) => adaPenulisLain(v, pembacaId))) return true
  if (!Array.isArray(cap?.menungguRekam) || !cap?.pada) return aktif.length > 0 && aktif.every(rekamBertandaTangan)
  // Lembar yang disimpan sebelum ada rekam tidak menunggu apa pun; itu belum berarti dokter pernah menandatangani.
  if (!cap.menungguRekam.length) return semua.some(rekamBertandaTangan)
  return cap.menungguRekam.every((id: string) => semua.some((v) => (v?.id === id || v?.recordId === id || v?.encounterId === id) && rekamBertandaTangan(v) && String(v.signedAt) >= String(cap.pada)))
}

/**
 * Temuan spasial: pasien melihat miliknya sendiri, atau versi yang sudah ditinjau klinisi (diverifikasi/diamandemen)
 * setelah perubahan terakhirnya. Temuan klinisi yang belum ditinjau, ditolak, atau berubah setelah ditinjau ditahan.
 */
export function temuanBolehDilihatPasien(f: any, pembacaId: string): boolean {
  if (f?.createdByUserId === pembacaId && daftar(f?.revisionHistory).every((v) => v?.authorUserId === pembacaId)) return true
  const t = f?.review
  return Boolean(t?.reviewerUserId) && (t.verdict === 'verified' || t.verdict === 'amended')
    && String(t.reviewedAt) >= String(f?.updatedAt ?? f?.createdAt ?? '')
}

/** Terapkan aturan di atas pada setiap tabel milik pasien yang dibaca sebagai pasien (bukan klinisi). */
export function klinisUntukPasien<C extends { records: Record<string, any>; recordEncounters?: Record<string, any[]>; recordHistory?: Record<string, any[]>; encounters?: Record<string, any[]>; education?: Record<string, any> }>(
  c: C, pembacaId: string, dibacaSebagaiPasien: (patientId: string) => boolean, rekamDiri: (patientId: string) => boolean = () => false,
): C {
  const punya = (o: Record<string, any> | undefined, pid: string) => (o && Object.prototype.hasOwnProperty.call(o, pid) ? o[pid] : undefined)
  const riwayat = (pid: string) => daftar(punya(c.recordHistory, pid))
  const aktif = (pid: string) => [punya(c.records, pid), ...daftar(punya(c.recordEncounters, pid))].filter(Boolean)
  const lihat = (pid: string, r: any) => rekamUntukPasien(r, pembacaId, riwayat(pid), rekamDiri(pid))
  const satu = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).map(([pid, r]) => [pid, dibacaSebagaiPasien(pid) ? lihat(pid, r) : r]))
  const banyak = (o: Record<string, any[]> | undefined) => o && Object.fromEntries(Object.entries(o).map(([pid, rs]) => [pid, dibacaSebagaiPasien(pid) ? daftar(rs).map((r) => lihat(pid, r)) : rs]))
  const education = c.education && Object.fromEntries(Object.entries(c.education).filter(([pid, l]) => !dibacaSebagaiPasien(pid) || edukasiBolehDilihatPasien(l, aktif(pid), [...riwayat(pid), ...daftar(punya(c.encounters, pid))], pembacaId, rekamDiri(pid))))
  return { ...c, records: satu(c.records), recordEncounters: banyak(c.recordEncounters), recordHistory: banyak(c.recordHistory), ...(education ? { education } : {}) } as C
}
