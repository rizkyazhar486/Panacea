// Antrean sinkron untuk tulisan klinis (pasien, rekam AI-EMR, vital, penunjang, edukasi).
//
// Sebelumnya setiap tulisan ke server memakai `.catch(() => {})`: bila gagal,
// klinisi tidak diberi tahu dan mengira catatan tersimpan. Sekarang:
// - setiap tulisan masuk antrean dulu, lalu dikirim BERURUTAN satu per satu: versi lama tidak
//   pernah tiba setelah versi baru, dan pasien baru dibuat sebelum vitalnya;
// - BELUM ADA PUTUSAN (jaringan putus, sesi habis/berganti, server sibuk atau mati) → tetap diantre;
// - PENOLAKAN server (mis. 403 tanpa akses, 400) → ditahan dan ditampilkan, tidak dikirim ulang otomatis;
// - tulisan yang ditahan (ditolak, atau dari sebelum aplikasi dibuka ulang) hanya berangkat bila penulisnya
//   membacanya lagi lalu mengirimnya sendiri, satu per satu (kirimTertahan);
// - tulisan hanya dikirim oleh akun penulisnya: server mencap tanda tangan dari sesi pengirim;
// - simpan rekam/edukasi (upsert) untuk pasien yang sama menggantikan versi antre
//   yang lebih lama; tambah vital/penunjang/pasien dideduplikasi server per id.
import { GalatApi, galatSementara, galatServer } from './galatApi.ts'

export type JenisOperasi = 'patient' | 'vital' | 'supportive' | 'record' | 'education'
export interface OperasiKlinis {
  opId: string; jenis: JenisOperasi; patientId: string; payload: unknown; dibuat: string
  /** Id akun penulis. Kosong hanya pada antrean yang dibuat sebelum penulis dicatat. */
  akun?: string
  /** A refused or disputed write is retained for supervised reconciliation, never automatic replay. */
  reviewRequired?: true
  /** Ephemeral authoring runtime. A previous-runtime record requires reconciliation. */
  runtime?: string
  /** The server refused this content; a corrected later version may go first. */
  ditolak?: true
  /** The author sent a later version of the same note. Kept readable on the device, never sent. */
  digantikan?: true
}
export interface Penyimpan { getItem(k: string): string | null; setItem(k: string, v: string): void }
export type Kirim = (op: OperasiKlinis) => Promise<unknown>
export type TerimaBalasan = (op: OperasiKlinis, hasil: unknown) => void

export const KUNCI_ANTREAN_KLINIS = 'pmd_antrean_klinis_v1'
export const KUNCI_GALAT_KLINIS = 'pmd_galat_klinis_v1'
export const PERISTIWA_SINKRON = 'panacea:sinkron-klinis'
const reviewInMemory = new Set<string>()
// A client cannot durably record every acknowledgement if the device loses
// storage. Without a server version/idempotency contract for these writes,
// never automatically replay a clinical operation from another JS runtime.
const currentRuntime = globalThis.crypto?.randomUUID?.() ?? null
const needsReview = (op: OperasiKlinis) => !op.digantikan && (op.reviewRequired === true || !currentRuntime || op.runtime !== currentRuntime || reviewInMemory.has(op.opId))
const isServerAuthor = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.trim() === id && !id.startsWith('local:')
const UPSERT: readonly JenisOperasi[] = ['record', 'education']

export function bacaAntrean(s: Penyimpan): OperasiKlinis[] {
  try { const v = JSON.parse(s.getItem(KUNCI_ANTREAN_KLINIS) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const tulis = (s: Penyimpan, a: OperasiKlinis[]) => s.setItem(KUNCI_ANTREAN_KLINIS, JSON.stringify(a))

const tanpaVersiLama = (s: Penyimpan, op: OperasiKlinis) =>
  bacaAntrean(s).filter((x) => !(UPSERT.includes(op.jenis) && x.jenis === op.jenis && x.patientId === op.patientId && x.akun === op.akun && !needsReview(x) && !x.digantikan))

export function antrekan(s: Penyimpan, op: OperasiKlinis): void {
  tulis(s, [...tanpaVersiLama(s, op), { ...op, runtime: currentRuntime ?? undefined }])
}

export interface AkunPengirim { id: string; email: string }
/** Id sesi lokal (tanpa verifikasi server) untuk sebuah email. */
export const idAkunLokal = (email: string) => `local:${encodeURIComponent(email.trim().toLowerCase())}`
/**
 * Karantina: antrean lama tanpa penulis, atau tulisan dari sesi lokal dengan email yang sama. Sesi lokal tidak diverifikasi server
 * (siapa pun bisa mengetik email itu). Server mencap tanda tangan dari sesi pengirim, jadi tulisan ini tetap di perangkat dan tidak
 * pernah dikirim atas nama akun yang kebetulan masuk, termasuk bila akun itu mengaku sebagai penulisnya.
 */
const tanpaPenulisTerverifikasi = (op: OperasiKlinis, akun: AkunPengirim) =>
  !op.akun || op.akun === idAkunLokal(akun.email)

/** Antrean dilihat dari akun yang sedang masuk; tulisan akun lain hanya dihitung, tidak dibuka. */
export function ringkasAntrean(s: Penyimpan, akun: AkunPengirim | null): { milik: number; akunLain: number; karantina: number; tinjau: number; digantikan: number } {
  const semua = bacaAntrean(s)
  const semuaMilik = akun && isServerAuthor(akun.id) ? semua.filter(x => x.akun === akun.id) : []
  const owned = semuaMilik.filter(x => !x.digantikan)
  const digantikan = semuaMilik.length - owned.length
  const blockedPatients = new Set(owned.filter(needsReview).map(x => x.patientId))
  const tinjau = owned.filter(x => blockedPatients.has(x.patientId)).length
  const milik = owned.length - tinjau
  const karantina = akun ? semua.filter((x) => tanpaPenulisTerverifikasi(x, akun)).length : 0
  return { milik, karantina, tinjau, digantikan, akunLain: semua.length - semuaMilik.length - karantina }
}

type StatusGalatKlinis = 'refused' | 'local_unsaved' | 'confirmed_cleanup'
export interface GalatKlinis { pesan: string; waktu: string; akun?: string; status?: StatusGalatKlinis }
let galatMemori: GalatKlinis | null = null
export function catatGalat(s: Penyimpan, pesan: string | null, akun?: string, status: StatusGalatKlinis = 'refused'): void {
  const result = pesan ? { pesan, waktu: new Date().toISOString(), akun, status } : null
  try { s.setItem(KUNCI_GALAT_KLINIS, result ? JSON.stringify(result) : ''); galatMemori = null }
  catch { galatMemori = result }
}
export function bacaGalat(s: Penyimpan): GalatKlinis | null {
  try {
    const v = s.getItem(KUNCI_GALAT_KLINIS); const old = v ? JSON.parse(v) as GalatKlinis : null
    if (galatMemori) return galatMemori
    // Historical errors could contain stored clinical text. Do not display it.
    if (!old) return null
    const status = ['refused','local_unsaved','confirmed_cleanup'].includes(old.status ?? '') ? old.status : 'refused'
    const safeMessage = typeof old.pesan === 'string' && /^(Clinical change requires review(?: \(HTTP [1-5]\d\d\))?\.|Change not saved on this device; review pending changes before retrying\.|Change not confirmed by the server and not saved on this device\.|Server confirmed the change; local (?:queue needs reconciliation before retry|view needs reconciliation)\.)$/.test(old.pesan)
    return { pesan: safeMessage ? old.pesan : 'A previous clinical change requires review.', waktu: old.waktu, akun: old.akun, status }
  } catch { return galatMemori }
}
const catatPenolakan = (s: Penyimpan, op: OperasiKlinis, e: unknown) => {
  const code = e instanceof GalatApi && Number.isInteger(e.status) && e.status >= 100 && e.status <= 599 ? ` (HTTP ${e.status})` : ''
  catatGalat(s, `Clinical change requires review${code}.`, op.akun)
}
const tahanUntukTinjau = (s: Penyimpan, op: OperasiKlinis, ditolak = false) => {
  reviewInMemory.add(op.opId)
  try { tulis(s, bacaAntrean(s).map(x => x.opId === op.opId ? { ...x, reviewRequired: true, ...(ditolak ? { ditolak: true as const } : {}) } : x)); reviewInMemory.delete(op.opId) } catch { /* no automatic replay within current session */ }
}

export type HasilKirim = 'terkirim' | 'diantre' | 'ditolak'
const menunggu = new Map<string, (hasil: HasilKirim) => void>()
let giliran: Promise<unknown> = Promise.resolve()
/** Satu pengiriman pada satu waktu: dua kuras bersamaan dapat membuat versi lama tiba setelah versi baru. */
function bergiliran<T>(kerja: () => Promise<T>): Promise<T> {
  const hasil = giliran.then(kerja)
  giliran = hasil.catch(() => undefined)
  return hasil
}

export async function kirimAtauAntre(s: Penyimpan, op: OperasiKlinis, kirim: Kirim, terima?: TerimaBalasan): Promise<HasilKirim> {
  try { antrekan(s, op) } catch {
    // A full/unreadable queue cannot justify sending ahead of an older write.
    return bergiliran(async () => {
      let safe = false
      try {
        const raw = s.getItem(KUNCI_ANTREAN_KLINIS)
        const items = raw === null ? [] : JSON.parse(raw)
        safe = !!currentRuntime && isServerAuthor(op.akun) && Array.isArray(items) && !items.some(x => x.akun === op.akun && x.patientId === op.patientId)
      } catch { /* unknown queue state: do not send */ }
      if (!safe) { catatGalat(s, 'Change not saved on this device; review pending changes before retrying.', op.akun, 'local_unsaved'); return 'ditolak' }
      let hasil: unknown
      try { hasil = await kirim(op) } catch {
        catatGalat(s, 'Change not confirmed by the server and not saved on this device.', op.akun, 'local_unsaved'); return 'ditolak'
      }
      // No older write existed for this patient. Server acknowledgement does not
      // depend on a local queue write or a successful UI reconciliation.
      try { terima?.(op, hasil) } catch { catatGalat(s, 'Server confirmed the change; local view needs reconciliation.', op.akun, 'confirmed_cleanup') }
      return 'terkirim'
    })
  }
  if (!currentRuntime || !isServerAuthor(op.akun)) return 'diantre' // legacy or local account: quarantine, not auto-replay
  let akhir = 'diantre' as HasilKirim
  menunggu.set(op.opId, (hasil) => { akhir = hasil })
  try { await kurasAntrean(s, kirim, terima, op.akun) } finally { menunggu.delete(op.opId) }
  return akhir
}

/** Drain only explicitly authored pending records; reviewed/refused records stay unsent. */
export function kurasAntrean(s: Penyimpan, kirim: Kirim, terima?: TerimaBalasan, akun?: string): Promise<{ terkirim: number; ditolak: number; sisa: number }> {
  return bergiliran(async () => {
    const milik = () => isServerAuthor(akun) ? bacaAntrean(s).filter(x => x.akun === akun && !needsReview(x) && !x.digantikan) : []
    const tertahan = new Set<string>()
    // A disputed clinical write requires reconciliation before subsequent writes to that patient.
    if (isServerAuthor(akun)) for (const x of bacaAntrean(s)) if (x.akun === akun && needsReview(x)) tertahan.add(x.patientId)
    let terkirim = 0, ditolak = 0, gagalServer = 0
    for (const op of milik()) {
      if (tertahan.has(op.patientId)) continue
      let hasil: unknown
      try { hasil = await kirim(op) } catch (e) {
        if (galatSementara(e)) {
          if (!galatServer(e) || ++gagalServer >= 2) break
          tertahan.add(op.patientId)
          continue
        }
        ditolak++; tahanUntukTinjau(s, op, true); tertahan.add(op.patientId)
        catatPenolakan(s, op, e); menunggu.get(op.opId)?.('ditolak')
        continue
      }
      terkirim++; menunggu.get(op.opId)?.('terkirim')
      try { tulis(s, bacaAntrean(s).filter(x => x.opId !== op.opId)); reviewInMemory.delete(op.opId) } catch {
        tahanUntukTinjau(s, op); tertahan.add(op.patientId)
        catatGalat(s, 'Server confirmed the change; local queue needs reconciliation before retry.', op.akun, 'confirmed_cleanup')
      }
      try { terima?.(op, hasil) } catch { catatGalat(s, 'Server confirmed the change; local view needs reconciliation.', op.akun, 'confirmed_cleanup') }
    }
    return { terkirim, ditolak, sisa: milik().length }
  })
}

export interface OperasiTertahan { op: OperasiKlinis; bisaDikirim: boolean }
const sejenis = (a: OperasiKlinis, b: OperasiKlinis) => UPSERT.includes(a.jenis) && a.jenis === b.jenis
/** Yang harus tiba lebih dulu: pasiennya, dan versi lama catatan yang sama. Isi yang sudah ditolak server tidak menahan perbaikannya. */
const menungguYangLain = (milik: OperasiKlinis[], op: OperasiKlinis) => milik.slice(0, milik.indexOf(op))
  .some(x => x.patientId === op.patientId && !x.digantikan && !x.ditolak && (x.jenis === 'patient' || sejenis(x, op)))

/** Tulisan `akun` yang tidak berangkat sendiri, urut waktu tulis. Tulisan akun lain atau tanpa penulis tidak pernah dikembalikan. */
export function daftarTertahan(s: Penyimpan, akun: string | undefined): OperasiTertahan[] {
  if (!isServerAuthor(akun)) return []
  const milik = bacaAntrean(s).filter(x => x.akun === akun)
  const pasienTertahan = new Set(milik.filter(needsReview).map(x => x.patientId))
  return milik.filter(x => x.digantikan || pasienTertahan.has(x.patientId))
    .map(op => ({ op, bisaDikirim: !op.digantikan && !menungguYangLain(milik, op) }))
}

/** Kirim SATU tulisan tertahan atas perintah penulisnya. Dibaca ulang saat gilirannya tiba, jadi ketukan ganda hanya mengirim sekali. */
export function kirimTertahan(s: Penyimpan, opId: string, kirim: Kirim, terima: TerimaBalasan | undefined, akun: string | undefined): Promise<HasilKirim | 'tidak-ada'> {
  return bergiliran(async () => {
    const butir = daftarTertahan(s, akun).find(x => x.op.opId === opId)
    if (!butir?.bisaDikirim) return 'tidak-ada'
    const { op } = butir
    let hasil: unknown
    try { hasil = await kirim(op) } catch (e) {
      if (galatSementara(e)) return 'diantre'
      tahanUntukTinjau(s, op, true); catatPenolakan(s, op, e)
      return 'ditolak'
    }
    try {
      const antrean = bacaAntrean(s), batas = antrean.findIndex(x => x.opId === opId)
      tulis(s, antrean.flatMap((x, i) => x.opId === opId ? []
        : i < batas && x.akun === op.akun && x.patientId === op.patientId && sejenis(x, op) ? [{ ...x, digantikan: true as const }] : [x]))
      reviewInMemory.delete(opId)
    } catch {
      tahanUntukTinjau(s, op)
      catatGalat(s, 'Server confirmed the change; local queue needs reconciliation before retry.', op.akun, 'confirmed_cleanup')
    }
    try { terima?.(op, hasil) } catch { catatGalat(s, 'Server confirmed the change; local view needs reconciliation.', op.akun, 'confirmed_cleanup') }
    return 'terkirim'
  })
}
