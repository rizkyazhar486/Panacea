import { isDeepStrictEqual } from 'node:util'
import { DAFTAR_BUTIR, KOLOM_PENILAIAN, adaPenulisLain, isiButir, kunciButir, rekamBertandaTangan } from './drafUntukPasien.js'
// Integritas rekam AI-EMR di server.
//
// Sebelumnya server menyimpan rekam apa adanya dari klien: tanda tangan hanyalah
// nama `signedBy` pilihan klien, dan simpanan berikutnya menimpa rekam yang sudah
// ditandatangani tanpa jejak. Aturan sekarang:
// 1. Hanya klinisi terverifikasi yang dapat menandatangani / memverifikasi
//    pemeriksaan fisik / menetapkan diagnosis bersumber 'Dokter'. Dari pengguna
//    lain, field itu DIBUANG (tidak bisa dipalsukan), kecuali sama persis dengan
//    yang sudah tersimpan.
// 2. Identitas penanda tangan & waktunya dicap SERVER (nama & id pengguna yang
//    login, jam server), bukan nama yang dikirim klien.
// 3. Rekam yang sudah ditandatangani tidak pernah hilang: setiap simpanan yang
//    mengubahnya mengarsipkan versi sebelumnya ke riwayat (append-only), termasuk draf.
/** `pasienSendiri`: sesi milik pasien rekam ini (akun diri atau tertaut). Hanya sesi itu yang dapat memberi persetujuan. */
export interface Penulis { id: string; nama: string; klinisi: boolean; pasienSendiri?: boolean }

// Full-object writes may echo an existing examination, but cannot change its
// content or verification metadata from a non-clinician session. Key order is
// irrelevant; null/absent examinations both mean no examination.
export function pemeriksaanTetapSama(lama: unknown, baru: unknown): boolean {
  const kosong = (value: unknown) => {
    if (value == null) return {}
    if (typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).filter(([key, v]) => v !== '' && v != null && !(key === 'doctorVerified' && v === false)))
  }
  return isDeepStrictEqual(kosong(lama), kosong(baru))
}


const sama = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Persetujuan pasien adalah satu-satunya bagian dari rekam bertanda tangan yang
// boleh berubah tanpa membatalkan cap klinisi. Ia pasien-authored, bukan isi
// klinis yang dokter tandatangani. Semua perubahan lain harus membuat record
// baru kembali unsigned sampai ditinjau dokter lagi.
function tanpaPersetujuanPasien(value: any) {
  const copy = structuredClone(value ?? {})
  if (copy.surgery && typeof copy.surgery === 'object' && !Array.isArray(copy.surgery)) {
    delete copy.surgery.consent
    if (Object.keys(copy.surgery).length === 0) delete copy.surgery
  }
  // Cap asal per kolom adalah metadata server, bukan isi klinis: salinan klien yang
  // basi tidak boleh membatalkan tanda tangan yang sah.
  delete copy.asalIsian
  return copy
}

function isiKlinisTetapSama(lama: any, baru: any) {
  return sama(tanpaPersetujuanPasien(lama), tanpaPersetujuanPasien(baru))
}

function tanpaCapVerifikasiFisik(value: any) {
  const copy = structuredClone(value ?? {})
  delete copy.doctorVerified
  delete copy.verifiedBy
  delete copy.verifiedById
  return copy
}

function isiFisikTetapSama(lama: any, baru: any) {
  return isDeepStrictEqual(tanpaCapVerifikasiFisik(lama), tanpaCapVerifikasiFisik(baru))
}

function tanpaCapKlinis(value: any) {
  const copy = tanpaPersetujuanPasien(value)
  delete copy.signedAt
  delete copy.signedBy
  delete copy.signedById
  if (copy.physicalExam) copy.physicalExam = tanpaCapVerifikasiFisik(copy.physicalExam)
  return copy
}

function isiTertandaTetapSama(lama: any, baru: any) {
  return sama(tanpaCapKlinis(lama), tanpaCapKlinis(baru))
}

// Pengesampingan blokir keamanan (safetyOverride) membuka verifikasi butir yang diblokir CDSS, jadi identitas dan
// waktunya dicap server seperti tanda tangan. Bukan klinisi: klaim baru dibuang. Klaim lama hanya bertahan bila klaim
// dan isi butirnya tidak berubah; isi yang berubah harus ditinjau ulang.
function capPengesampingan(l: any | undefined, b: any, klaim: any, penulis: Penulis, kini: Date): any | undefined {
  if (!klaim || typeof klaim !== 'object') return undefined
  const isiTetap = Boolean(l) && sama(l.text, b.text) && sama(l.category, b.category)
  if (l?.safetyOverride && sama(l.safetyOverride, klaim)) return isiTetap ? klaim : undefined
  if (!penulis.klinisi) return undefined
  return {
    reason: String(klaim.reason ?? ''), by: penulis.nama, byId: penulis.id, at: kini.toISOString(),
    findingIds: Array.isArray(klaim.findingIds) ? klaim.findingIds.map(String) : [],
  }
}

const tanpaPersetujuan = (surgery: any) => { const { consent: _c, ...isi } = surgery ?? {}; return isi }

/**
 * Persetujuan tindakan per tahap. Setuju hanya sah bila (1) diberikan dari sesi pasien rekam ini, dan (2) rekomendasi
 * operasinya persis yang sudah ditandatangani klinisi di server. Waktu dan pemberi dicap server. Isi operasi yang
 * berubah membatalkan persetujuan lama. Menarik persetujuan selalu boleh.
 */
function terapkanPersetujuanOperasi(lama: any | undefined, r: any, penulis: Penulis, kini: Date): void {
  if (!Array.isArray(r?.surgery?.consent)) return
  const tahapLama = new Map<string, any>((Array.isArray(lama?.surgery?.consent) ? lama.surgery.consent : []).map((c: any) => [String(c?.stage), c]))
  const isiTetap = isDeepStrictEqual(tanpaPersetujuan(lama?.surgery), tanpaPersetujuan(r.surgery))
  const bolehBaru = penulis.pasienSendiri === true && isiTetap && rekamBertandaTangan(lama) && rekamBertandaTangan(r)
  r.surgery.consent = r.surgery.consent.map((c: any) => {
    const l = tahapLama.get(String(c?.stage))
    // Persetujuan lama tanpa pemberi yang dicap server pada draf tak bertanda tangan tidak dibawa: tidak terbukti milik pasien.
    if (c?.agreed === true && l?.agreed === true && isiTetap && (l.olehId || rekamBertandaTangan(lama))) return l
    if (c?.agreed === true && bolehBaru) return { stage: c.stage, agreed: true, at: kini.toISOString(), olehId: penulis.id }
    return { stage: c?.stage, agreed: false }
  })
}

/** Ada tahap yang diminta "setuju" tetapi tidak dicatat server: dipakai untuk jejak audit, tidak mengubah apa pun. */
export function persetujuanDitolak(diminta: any, tersimpan: any): boolean {
  const sah = new Set((Array.isArray(tersimpan?.surgery?.consent) ? tersimpan.surgery.consent : []).filter((c: any) => c?.agreed === true).map((c: any) => String(c.stage)))
  return (Array.isArray(diminta?.surgery?.consent) ? diminta.surgery.consent : []).some((c: any) => c?.agreed === true && !sah.has(String(c?.stage)))
}

// Asal per butir (masalah & rencana). Butir yang baru atau berubah mengambil asal
// dari PENULIS yang terautentikasi, bukan dari klien:
// - non-klinisi: masalah -> source 'AI'; rencana -> source 'AI', status 'usulan',
//   verifikasi dihapus. Butir identik dengan versi server sebelumnya dibiarkan.
// - klinisi: klien boleh menurunkan asal ke 'AI' (mis. draf pipeline AI yang
//   disimpan dari sesi dokter) — itu bukan eskalasi; selain itu 'Dokter'. Rencana
//   yang (menjadi) 'diverifikasi' dicap verifiedById/verifiedAt oleh server.
function terapkanAsalPerButir(lama: any | undefined, r: any, penulis: Penulis, kini: Date) {
  const petaLama = (xs: any) => new Map<string, any>((Array.isArray(xs) ? xs : []).map((x: any) => [String(x?.id), x]))
  const masalahLama = petaLama(lama?.problems), rencanaLama = petaLama(lama?.plan)
  if (Array.isArray(r.problems)) r.problems = r.problems.map((m: any) => {
    const l = masalahLama.get(String(m?.id))
    if (l && sama(l, m)) return m
    const tanpaAsal = (x: any) => { const { source: _s, ...isi } = x ?? {}; return isi }
    // Hanya label asal yang berbeda (isi sama): tidak ada eskalasi ke 'Dokter'.
    if (l && sama(tanpaAsal(l), tanpaAsal(m))) return { ...m, source: m?.source === 'AI' || l.source !== 'Dokter' ? 'AI' : 'Dokter' }
    // Klinisi mengubah isi butir yang sudah ada = tulisan dokter; butir BARU boleh dinyatakan 'AI'.
    return { ...m, source: penulis.klinisi && (l || m?.source !== 'AI') ? 'Dokter' : 'AI' }
  })
  if (Array.isArray(r.plan)) r.plan = r.plan.map((b: any) => {
    const l = rencanaLama.get(String(b?.id))
    if (l && sama(l, b)) return b
    const { verifiedById: _a, verifiedAt: _b, safetyOverride: klaim, ...tanpaKlaim } = b ?? {}
    const pengesampingan = capPengesampingan(l, b, klaim, penulis, kini)
    const isi = { ...tanpaKlaim, ...(pengesampingan ? { safetyOverride: pengesampingan } : {}) }
    if (!penulis.klinisi) return { ...isi, source: 'AI', status: 'usulan' }
    const teksBerubah = Boolean(l) && !(sama(l.text, b.text) && sama(l.category, b.category))
    const out: any = { ...isi, source: teksBerubah || isi.source !== 'AI' ? 'Dokter' : 'AI' }
    if (isi.status === 'diverifikasi') {
      const tetap = l?.status === 'diverifikasi' && sama(l.text, b.text) && sama(l.category, b.category) && l.verifiedById
      out.verifiedById = tetap ? l.verifiedById : penulis.id
      out.verifiedAt = tetap ? l.verifiedAt : kini.toISOString()
    }
    return out
  })
}

// Asal per KOLOM isian (anamnesis & pemeriksaan fisik). Kolom yang berubah dicap
// dari penulis terautentikasi: non-klinisi -> 'Pengguna'; AI hanya bila dideklarasikan sebagai AI;
// klinisi -> 'Dokter' + olehId, kecuali klien menyatakan 'AI' (mis. Chatbot di sesi
// dokter) — menurunkan asal tidak pernah eskalasi. Kolom tak berubah mempertahankan
// capnya; cap dari klien selain deklarasi 'AI' diabaikan.
const KOLOM_ANAMNESIS = ['keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan', 'riwayatPengobatan', 'riwayatAlergi', 'riwayatTumbuhKembang', 'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi']
const KOLOM_FISIK = ['general', 'vitalsNote', 'perSystem', 'statusSistem']
export const KOLOM_ASAL = [...KOLOM_ANAMNESIS.map((k) => `anamnesis.${k}`), ...KOLOM_FISIK.map((k) => `physicalExam.${k}`)]

function ambil(o: any, jalur: string) { const [a, b] = jalur.split('.'); return o?.[a]?.[b] }
const kosong = (v: unknown) => v === undefined || v === null || v === '' || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0)

function terapkanAsalIsian(lama: any | undefined, r: any, penulis: Penulis, kini: Date) {
  const asalLama = (lama?.asalIsian ?? {}) as Record<string, any>
  const deklarasi = (r?.asalIsian ?? {}) as Record<string, any>
  const keluar: Record<string, { asal: 'AI' | 'Dokter' | 'Pengguna'; olehId?: string; pada: string }> = {}
  for (const k of KOLOM_ASAL) {
    const baru = ambil(r, k)
    if (kosong(baru)) continue
    if (lama && sama(ambil(lama, k), baru)) { if (asalLama[k]) keluar[k] = asalLama[k]; continue }
    const asal = deklarasi[k]?.asal === 'AI' ? 'AI' : penulis.klinisi ? 'Dokter' : 'Pengguna'
    keluar[k] = { asal, olehId: penulis.id, pada: kini.toISOString() }
  }
  const cap = (k: string) => ({ asal: deklarasi[k]?.asal === 'AI' ? 'AI' as const : penulis.klinisi ? 'Dokter' as const : 'Pengguna' as const, olehId: penulis.id, pada: kini.toISOString() })
  // Data lama tanpa cap yang disimpan ulang pasien: jejak penulis lain dibekukan sebagai cap, supaya suntingan pasien
  // pada kolom lain tidak menghapus satu-satunya bukti bahwa isi ini bukan tulisannya.
  const capWarisan = penulis.pasienSendiri && adaPenulisLain(lama, penulis.id) ? { asal: 'AI' as const, olehId: 'penulis-lama-tidak-tercatat', pada: kini.toISOString() } : undefined
  const capTetap = (k: string) => { const c = asalLama[k] ?? capWarisan; if (c) keluar[k] = c }
  // Kolom penilaian klinis dan butir: siapa yang terakhir mengubah ISINYA, agar draf bisa ditahan dari pasien (drafUntukPasien.ts).
  // Disimpan di sini, bukan di butirnya, karena asalIsian tidak ikut dalam perbandingan tanda tangan.
  for (const k of KOLOM_PENILAIAN) {
    if (kosong(r?.[k]) || (Array.isArray(r[k]) && !r[k].length)) continue // daftar kosong bukan isi, jadi tidak berasal dari siapa pun
    const isi = (x: any) => (k === 'surgery' ? tanpaPersetujuan(x) : x)
    if (lama && isDeepStrictEqual(isi(lama[k]), isi(r[k]))) { capTetap(k); continue }
    keluar[k] = cap(k)
  }
  for (const d of DAFTAR_BUTIR) {
    const petaLama = new Map<string, any>((Array.isArray(lama?.[d]) ? lama[d] : []).map((x: any) => [String(x?.id), x]))
    for (const b of Array.isArray(r[d]) ? r[d] : []) {
      const k = kunciButir(d, b?.id), l = petaLama.get(String(b?.id))
      if (l && isDeepStrictEqual(isiButir(l), isiButir(b))) { if (!b?.carriedFrom || asalLama[k]) capTetap(k); continue }
      keluar[k] = cap(k)
    }
  }
  r.asalIsian = keluar
}

/**
 * Alpha A6: percobaan non-klinisi untuk mengklaim tanda tangan atau verifikasi pemeriksaan baru.
 * Server membuang klaim itu secara diam-diam (terapkanSimpanRekam); fungsi ini hanya membedakan
 * "klaim baru" dari "membawa kembali cap yang sudah ada tanpa perubahan" supaya penolakan tercatat di audit
 * tanpa menandai setiap simpanan pasien biasa. Murni: tidak mengubah apa pun.
 */
export function tandaTanganDitolak(lama: any | undefined, baru: any, penulis: Penulis): boolean {
  if (penulis.klinisi) return false
  const klaimCap = Boolean(baru?.signedAt || baru?.signedBy || baru?.signedById)
  const capLamaSama = Boolean(
    lama?.signedAt && sama(baru?.signedAt, lama.signedAt) && sama(baru?.signedBy, lama.signedBy) && sama(baru?.signedById, lama.signedById)
  )
  const fisikBaru = baru?.physicalExam
  const fisikLama = lama?.physicalExam
  const klaimFisik = fisikBaru?.doctorVerified === true
  const fisikLamaSama = Boolean(
    fisikLama?.doctorVerified && sama(fisikBaru?.verifiedBy, fisikLama.verifiedBy) && sama(fisikBaru?.verifiedById, fisikLama.verifiedById)
  )
  return (klaimCap && !capLamaSama) || (klaimFisik && !fisikLamaSama)
}

export function terapkanSimpanRekam(lama: any | undefined, baru: any, penulis: Penulis, kini: Date): { rekam: any; arsip?: any } {
  const r = structuredClone(baru ?? {})
  // Status tinjauan klinis milik server, bukan klien: belum ada peninjau terdaftar, jadi klaim "sudah ditinjau" tidak pernah disimpan.
  if (r.clinically_reviewed !== undefined && r.clinically_reviewed !== false) r.clinically_reviewed = false
  delete r.menungguTandaTangan // penanda tampilan dari drafUntukPasien.ts, bukan isi rekam
  const fisikLama = lama?.physicalExam ?? {}
  // Persetujuan pasien bukan perubahan klinis: updatedAt dari klien tidak boleh membatalkan tanda tangan dokter.
  if (penulis.pasienSendiri && rekamBertandaTangan(lama) && isiKlinisTetapSama(lama, { ...r, updatedAt: lama.updatedAt })) r.updatedAt = lama.updatedAt
  if (!penulis.klinisi) {
    // Cap tanda tangan hanya tetap bila cap itu sendiri identik DAN isi klinis
    // tidak berubah. Tanpa aturan kedua ini, pasien dapat mengubah anamnesis /
    // diagnosis / plan sambil membawa signedById lama ke isi baru.
    const capSama = Boolean(
      lama?.signedAt &&
      sama(r.signedAt, lama.signedAt) &&
      sama(r.signedBy, lama.signedBy) &&
      sama(r.signedById, lama.signedById)
    )
    if (!(capSama && isiKlinisTetapSama(lama, r))) {
      delete r.signedAt; delete r.signedBy; delete r.signedById
    }
    if (r.physicalExam) {
      const capFisikSama = Boolean(
        fisikLama.doctorVerified &&
        r.physicalExam.doctorVerified &&
        sama(r.physicalExam.verifiedBy, fisikLama.verifiedBy) &&
        sama(r.physicalExam.verifiedById, fisikLama.verifiedById)
      )
      if (!(capFisikSama && isiFisikTetapSama(fisikLama, r.physicalExam))) {
        r.physicalExam.doctorVerified = false
        delete r.physicalExam.verifiedBy
        delete r.physicalExam.verifiedById
      }
    }
    if (r.primaryDiagnosis?.source === 'Dokter' && !sama(r.primaryDiagnosis, lama?.primaryDiagnosis)) r.primaryDiagnosis.source = 'AI'
  } else {
    // Klinisi: perubahan signedAt dari klien hanyalah INTENT untuk re-sign;
    // identitas dan waktu final tetap dicap server. Bila klinisi hanya Save
    // setelah mengubah isi tetapi membawa signedAt lama, cap lama dibatalkan.
    const memintaTandaTanganBaru = Boolean(
      r.signedAt && !(lama?.signedAt && sama(r.signedAt, lama.signedAt))
    )
    const membawaTandaTanganLama = Boolean(
      lama?.signedAt && r.signedAt && sama(r.signedAt, lama.signedAt)
    )
    if (memintaTandaTanganBaru) {
      r.signedBy = penulis.nama
      r.signedById = penulis.id
      r.signedAt = kini.toISOString()
    } else if (membawaTandaTanganLama) {
      if (isiTertandaTetapSama(lama, r)) {
        r.signedBy = lama.signedBy
        r.signedById = lama.signedById
        r.signedAt = lama.signedAt
      } else {
        delete r.signedAt
        delete r.signedBy
        delete r.signedById
      }
    }

    if (r.physicalExam?.doctorVerified) {
      const fisikBerubah = !isiFisikTetapSama(fisikLama, r.physicalExam)
      if (memintaTandaTanganBaru || !fisikLama.doctorVerified) {
        r.physicalExam.verifiedBy = penulis.nama
        r.physicalExam.verifiedById = penulis.id
      } else if (fisikBerubah) {
        r.physicalExam.doctorVerified = false
        delete r.physicalExam.verifiedBy
        delete r.physicalExam.verifiedById
      } else {
        r.physicalExam.verifiedBy = fisikLama.verifiedBy
        r.physicalExam.verifiedById = fisikLama.verifiedById
      }
    }
  }
  terapkanPersetujuanOperasi(lama, r, penulis, kini)
  terapkanAsalPerButir(lama, r, penulis, kini)
  terapkanAsalIsian(lama, r, penulis, kini)
  const berubah = lama && !isDeepStrictEqual(lama, r)
  return { rekam: r, ...(lama && berubah ? { arsip: { ...lama, diarsipkanPada: kini.toISOString(), diarsipkanOleh: penulis.id } } : {}) }
}

// Kunjungan (encounter). Satu pasien memiliki SATU draf aktif dan daftar
// kunjungan tertutup yang tidak dapat diubah. Menutup kunjungan:
// - hanya klinisi/pemilik;
// - hanya rekam yang SUDAH ditandatangani server (signedById + signedAt), sehingga
//   draf AI atau isi yang belum ditinjau tidak pernah dibekukan sebagai kunjungan;
// - draf baru hanya membawa DAFTAR MASALAH (ditandai carriedFrom) — bukan diagnosis,
//   rencana, pemeriksaan fisik atau tanda tangan, karena itu milik kunjungan lama.
export type HasilTutupKunjungan =
  | { ok: true; kunjungan: any; rekamBaru: any }
  | { ok: false; alasan: 'not-clinician' | 'no-record' | 'not-signed' }

export function tutupKunjungan(lama: any | undefined, penulis: Penulis, kini: Date, idBaru: string): HasilTutupKunjungan {
  if (!penulis.klinisi) return { ok: false, alasan: 'not-clinician' }
  if (!lama) return { ok: false, alasan: 'no-record' }
  if (!lama.signedAt || !lama.signedById) return { ok: false, alasan: 'not-signed' }
  const t = kini.toISOString()
  const kunjungan = { ...structuredClone(lama), encounterId: lama.id, closedAt: t, closedById: penulis.id, closedBy: penulis.nama }
  const rekamBaru = {
    id: idBaru, patientId: lama.patientId, createdAt: t, updatedAt: t,
    // Bentuk lengkap (string kosong) agar klien tidak menerima field undefined.
    anamnesis: Object.fromEntries(['keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan', 'riwayatPengobatan', 'riwayatAlergi', 'riwayatTumbuhKembang', 'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi'].map((k) => [k, ''])),
    physicalExam: { general: '', vitalsNote: '', perSystem: '', doctorVerified: false },
    problems: (lama.problems ?? []).map((p: any) => ({ ...structuredClone(p), carriedFrom: lama.id })),
    plan: [], references: [], previousEncounterId: lama.id,
  }
  return { ok: true, kunjungan, rekamBaru }
}
