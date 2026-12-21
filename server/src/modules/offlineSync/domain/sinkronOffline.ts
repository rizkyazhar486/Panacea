// Sinkronisasi rekam klinis offline (Project Nusantara, P1).
//
// Kenapa modul ini ada: Puskesmas dan pustu di daerah terpencil mencatat
// kunjungan tanpa internet berhari-hari, lalu mengunggah ketika sinyal ada.
// Unggahan semacam itu putus di tengah, terkirim dua kali, dan bertabrakan
// dengan suntingan yang dibuat orang lain di server. Logika di sini MURNI
// (tanpa I/O, tanpa jam tersembunyi) supaya setiap keputusan bisa diuji:
//
// - Idempoten: opId yang sama selalu menghasilkan hasil yang sama (lihat rute).
// - Integritas: digest SHA-256 dari isi kanonik dihitung ulang server; isi rusak ditolak.
// - Konflik eksplisit: penggabungan tiga arah per kolom SOAP; bila klinik dan
//   server sama-sama mengubah kolom yang sama ke nilai berbeda, TIDAK ADA yang
//   ditulis (atomik, fail-closed) dan kedua versi dikembalikan untuk dipilih manusia.
// - Rekam bertanda tangan tidak pernah ditimpa dari perangkat offline.
// - Perangkat offline tidak bisa menandatangani: tanda tangan tetap dicap server
//   saat klinisi daring (rekamKlinis.ts). Klaim tanda tangan/verifikasi dari
//   perangkat offline ditolak, bukan diam-diam dibuang, agar klinik tahu.
import { createHash } from 'node:crypto'

/** Kolom SOAP yang boleh diubah dari perangkat offline, dalam urutan tetap. */
export const BIDANG_SOAP = [
  'anamnesis.keluhanUtama',
  'anamnesis.rps',
  'anamnesis.rpd',
  'anamnesis.riwayatPengobatan',
  'anamnesis.riwayatAlergi',
  'physicalExam.general',
  'physicalExam.vitalsNote',
  'physicalExam.perSystem',
  'problems',
  'plan',
] as const
export type BidangSoap = (typeof BIDANG_SOAP)[number]
/** Nilai tiap kolom disimpan sebagai JSON kanonik agar perbandingan tidak bergantung urutan kunci. */
export type NilaiBidang = Record<BidangSoap, string>

export const BATAS_OPERASI_PER_BATCH = 50
export const BATAS_UKURAN_REKAM_BYTE = 64 * 1024
const POLA_ID = /^[A-Za-z0-9][A-Za-z0-9:_.-]{7,127}$/
const KUNCI_REKAM_OFFLINE = new Set(['id', 'patientId', 'createdAt', 'updatedAt', 'anamnesis', 'physicalExam', 'problems', 'plan', 'references'])

/** JSON kanonik: kunci objek diurutkan, tanpa spasi. Harus identik dengan versi klien (src/domains/offline-care). */
export function jsonKanonik(nilai: unknown): string {
  if (nilai === undefined) return 'null'
  if (nilai === null || typeof nilai !== 'object') return JSON.stringify(nilai)
  if (Array.isArray(nilai)) return `[${nilai.map(jsonKanonik).join(',')}]`
  const obj = nilai as Record<string, unknown>
  return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonKanonik(obj[k])}`).join(',')}}`
}

export function sha256Hex(teks: string): string {
  return createHash('sha256').update(teks, 'utf8').digest('hex')
}

function ambilJalur(rekam: unknown, jalur: BidangSoap): unknown {
  let cur: unknown = rekam
  for (const bagian of jalur.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[bagian]
  }
  return cur
}

function setJalur(rekam: Record<string, any>, jalur: BidangSoap, nilaiJson: string): void {
  const bagian = jalur.split('.')
  let cur = rekam
  for (const b of bagian.slice(0, -1)) {
    if (!cur[b] || typeof cur[b] !== 'object' || Array.isArray(cur[b])) cur[b] = {}
    cur = cur[b]
  }
  cur[bagian[bagian.length - 1]!] = JSON.parse(nilaiJson)
}

/** Nilai default kolom yang kosong: string kosong untuk teks, larik kosong untuk daftar. */
function nilaiKosong(jalur: BidangSoap): unknown {
  return jalur === 'problems' || jalur === 'plan' ? [] : ''
}

export function ambilBidangSoap(rekam: unknown): NilaiBidang {
  const hasil = {} as NilaiBidang
  for (const jalur of BIDANG_SOAP) {
    const v = ambilJalur(rekam, jalur)
    hasil[jalur] = jsonKanonik(v === undefined || v === null ? nilaiKosong(jalur) : v)
  }
  return hasil
}

export function hashBidang(bidang: NilaiBidang): string {
  return sha256Hex(jsonKanonik(bidang))
}

/** Dasar sinkron yang diberikan server saat perangkat mengunduh rekam (snapshot). */
export interface DasarSinkron { recordId: string; hash: string; fields: NilaiBidang }
export function dasarSinkronDari(rekam: { id: string }): DasarSinkron {
  const fields = ambilBidangSoap(rekam)
  return { recordId: rekam.id, hash: hashBidang(fields), fields }
}

export type OperasiSinkron =
  | {
      opId: string
      kind: 'encounter.upsert'
      patientId: string
      record: Record<string, any>
      recordDigest: string
      /** null = kunjungan baru yang dibuat offline (server belum punya rekam ini). */
      base: { hash: string; fields: NilaiBidang } | null
    }
  | {
      opId: string
      kind: 'patient.register'
      patient: { id: string; name: string; [k: string]: unknown }
      recordDigest: string
    }

export type GalatValidasi =
  | 'invalid_op' | 'invalid_op_id' | 'invalid_kind' | 'invalid_patient_id' | 'invalid_record'
  | 'record_too_large' | 'record_patient_mismatch' | 'digest_mismatch' | 'base_integrity'
  | 'offline_cannot_sign' | 'unexpected_record_field' | 'invalid_patient'

/** Validasi bentuk satu operasi dari klien. Tidak menyentuh penyimpanan. */
export function validasiOperasi(raw: unknown): { ok: true; op: OperasiSinkron } | { ok: false; error: GalatValidasi; opId?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'invalid_op' }
  const r = raw as Record<string, any>
  const opId = typeof r.opId === 'string' ? r.opId : ''
  if (!POLA_ID.test(opId)) return { ok: false, error: 'invalid_op_id' }
  const gagal = (error: GalatValidasi) => ({ ok: false as const, error, opId })

  if (r.kind === 'patient.register') {
    const p = r.patient
    if (!p || typeof p !== 'object' || Array.isArray(p)) return gagal('invalid_patient')
    if (typeof p.id !== 'string' || !POLA_ID.test(p.id)) return gagal('invalid_patient_id')
    if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 200) return gagal('invalid_patient')
    if (Buffer.byteLength(jsonKanonik(p), 'utf8') > 8 * 1024) return gagal('record_too_large')
    if (typeof r.recordDigest !== 'string' || r.recordDigest !== sha256Hex(jsonKanonik(p))) return gagal('digest_mismatch')
    return { ok: true, op: { opId, kind: 'patient.register', patient: p, recordDigest: r.recordDigest } }
  }
  if (r.kind !== 'encounter.upsert') return gagal('invalid_kind')
  const patientId = typeof r.patientId === 'string' ? r.patientId : ''
  if (!POLA_ID.test(patientId)) return gagal('invalid_patient_id')
  const rec = r.record
  if (!rec || typeof rec !== 'object' || Array.isArray(rec) || typeof rec.id !== 'string' || !POLA_ID.test(rec.id)) return gagal('invalid_record')
  if (rec.patientId !== patientId) return gagal('record_patient_mismatch')
  const kanon = jsonKanonik(rec)
  if (Buffer.byteLength(kanon, 'utf8') > BATAS_UKURAN_REKAM_BYTE) return gagal('record_too_large')
  if (typeof r.recordDigest !== 'string' || r.recordDigest !== sha256Hex(kanon)) return gagal('digest_mismatch')
  let base: { hash: string; fields: NilaiBidang } | null = null
  if (r.base !== null && r.base !== undefined) {
    const b = r.base
    if (!b || typeof b !== 'object' || typeof b.hash !== 'string' || !b.fields || typeof b.fields !== 'object') return gagal('base_integrity')
    const fields = {} as NilaiBidang
    for (const jalur of BIDANG_SOAP) {
      if (typeof b.fields[jalur] !== 'string') return gagal('base_integrity')
      fields[jalur] = b.fields[jalur]
    }
    if (hashBidang(fields) !== b.hash) return gagal('base_integrity')
    base = { hash: b.hash, fields }
  }
  // Klaim tanda tangan diperiksa sebelum kolom asing agar klinik mendapat alasan yang spesifik.
  if (klaimTandaTangan(rec, base?.fields.plan)) return gagal('offline_cannot_sign')
  for (const k of Object.keys(rec)) if (!KUNCI_REKAM_OFFLINE.has(k)) return gagal('unexpected_record_field')
  return { ok: true, op: { opId, kind: 'encounter.upsert', patientId, record: rec, recordDigest: r.recordDigest, base } }
}

/**
 * Perangkat offline tidak boleh membawa cap tanda tangan atau verifikasi klinisi BARU.
 * Butir rencana terverifikasi yang dikirim kembali PERSIS seperti di dasar server adalah gema
 * yang sah (klinik tidak menyentuhnya), bukan klaim baru.
 */
export function klaimTandaTangan(rec: Record<string, any>, dasarPlan?: string): boolean {
  if (rec.signedAt || rec.signedBy || rec.signedById) return true
  const fisik = rec.physicalExam
  if (fisik && typeof fisik === 'object' && (fisik.doctorVerified === true || fisik.verifiedBy || fisik.verifiedById)) return true
  if (Array.isArray(rec.plan)) {
    const dasar: unknown[] = dasarPlan ? (JSON.parse(dasarPlan) as unknown[]) : []
    const gema = new Set(Array.isArray(dasar) ? dasar.map(jsonKanonik) : [])
    const terverifikasi = (p: any) => p && (p.status === 'diverifikasi' || p.verifiedById || p.verifiedAt || p.safetyOverride)
    if (rec.plan.some((p: any) => terverifikasi(p) && !gema.has(jsonKanonik(p)))) return true
  }
  return false
}

export type KeputusanUpsert =
  | { aksi: 'tulis'; rekam: Record<string, any>; bidangDiubah: BidangSoap[]; dibuatBaru: boolean }
  | { aksi: 'tanpa-perubahan' }
  | { aksi: 'konflik'; alasan: 'signed_record_locked' | 'concurrent_edit' | 'record_already_exists' | 'base_record_missing'; bidang: BidangSoap[]; server: NilaiBidang | null }

/**
 * Putuskan apa yang terjadi pada satu upsert kunjungan offline terhadap rekam server saat ini.
 * Penggabungan tiga arah per kolom: dasar (saat diunduh) vs lokal vs server.
 */
export function putuskanUpsert(op: Extract<OperasiSinkron, { kind: 'encounter.upsert' }>, rekamServer: Record<string, any> | undefined): KeputusanUpsert {
  const lokal = ambilBidangSoap(op.record)
  if (!rekamServer) {
    if (op.base) return { aksi: 'konflik', alasan: 'base_record_missing', bidang: [], server: null }
    const rekam: Record<string, any> = structuredClone(op.record)
    rekam.physicalExam = { general: '', vitalsNote: '', perSystem: '', ...(rekam.physicalExam ?? {}), doctorVerified: false }
    rekam.anamnesis ??= {}
    rekam.problems ??= []
    rekam.plan ??= []
    rekam.references ??= []
    const diubah = BIDANG_SOAP.filter((j) => lokal[j] !== jsonKanonik(nilaiKosong(j)))
    return { aksi: 'tulis', rekam, bidangDiubah: diubah, dibuatBaru: true }
  }
  const server = ambilBidangSoap(rekamServer)
  // Kunjungan baru offline yang id-nya ternyata sudah ada di server: jangan menebak, minta manusia.
  if (!op.base) {
    const sama = BIDANG_SOAP.every((j) => lokal[j] === server[j])
    return sama ? { aksi: 'tanpa-perubahan' } : { aksi: 'konflik', alasan: 'record_already_exists', bidang: BIDANG_SOAP.filter((j) => lokal[j] !== server[j]), server }
  }
  const dasar = op.base.fields
  const diubahLokal = BIDANG_SOAP.filter((j) => lokal[j] !== dasar[j])
  if (diubahLokal.length === 0) return { aksi: 'tanpa-perubahan' }
  if (rekamServer.signedAt) {
    // Isi bertanda tangan hanya berubah lewat klinisi daring; perangkat offline harus membuat kunjungan/adendum baru.
    const efektif = diubahLokal.filter((j) => lokal[j] !== server[j])
    return efektif.length === 0 ? { aksi: 'tanpa-perubahan' } : { aksi: 'konflik', alasan: 'signed_record_locked', bidang: efektif, server }
  }
  const bentrok = diubahLokal.filter((j) => server[j] !== dasar[j] && server[j] !== lokal[j])
  if (bentrok.length) return { aksi: 'konflik', alasan: 'concurrent_edit', bidang: bentrok, server }
  const efektif = diubahLokal.filter((j) => server[j] !== lokal[j])
  if (efektif.length === 0) return { aksi: 'tanpa-perubahan' }
  const rekam: Record<string, any> = structuredClone(rekamServer)
  for (const j of efektif) setJalur(rekam, j, lokal[j])
  if (typeof op.record.updatedAt === 'string') rekam.updatedAt = op.record.updatedAt
  return { aksi: 'tulis', rekam, bidangDiubah: efektif, dibuatBaru: false }
}

/** Hasil per operasi yang dikembalikan ke perangkat dan disimpan untuk pemutaran ulang idempoten. */
export type HasilOperasi =
  | { opId: string; status: 'applied'; recordId?: string; patientId?: string; fieldsChanged?: BidangSoap[]; created?: boolean; syncBase?: DasarSinkron }
  | { opId: string; status: 'unchanged'; recordId?: string; syncBase?: DasarSinkron }
  | { opId: string; status: 'conflict'; recordId: string; reason: string; fields: BidangSoap[]; server: NilaiBidang | null; serverBase?: DasarSinkron }
  | { opId: string; status: 'rejected'; error: string }

export function kunciIdempoten(userId: string, deviceId: string, opId: string): string {
  return sha256Hex(`${userId}\u0000${deviceId}\u0000${opId}`)
}
