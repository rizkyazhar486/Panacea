/**
 * Enkripsi data saat disimpan (OMEGA XVIII) untuk penyimpanan berkas: berkas data utama dan arsip JSONL.
 *
 * - Kunci: PANACEA_DATA_KEY (64 karakter hex atau 32 byte base64), format sama dengan kunci backup.
 * - Algoritma: AES-256-GCM, IV acak 12 byte per tulisan, AAD menamai jenis berkas sehingga isi satu
 *   jenis tidak bisa dipindah ke jenis lain tanpa ketahuan.
 * - Berkas polos lama tetap terbaca saat kunci dipasang; tulisan berikutnya terenkripsi (migrasi bertahap).
 * - Berkas terenkripsi tanpa kunci, atau dengan kunci salah, TIDAK dibaca dan TIDAK ditimpa: proses berhenti.
 * - Profil non-publik (rumah sakit) wajib punya kunci; tanpa kunci server menolak hidup.
 *
 * Tidak mencakup MongoDB: di mode Mongo, enkripsi saat disimpan adalah urusan server basis data
 * (dan profil rumah sakit hanya mengizinkan basis data di loopback/daftar izin).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { parseBackupEncryptionKey } from './backupRestore.js'
import { profilPublik } from '../observability/egressKeluar.js'

export const PENANDA_ENKRIPSI = 'panacea-enc-v1'
const IV_BYTE = 12
export type JenisBerkas = 'data' | 'arsip'

export interface KunciDiam { readonly kunci: Buffer; readonly kid: string }

export const GALAT_KUNCI_WAJIB = 'data_key_required_for_profile'
export const GALAT_KUNCI_TIDAK_ADA = 'data_file_encrypted_but_no_key'
export const GALAT_KUNCI_SALAH = 'data_file_decrypt_failed'

/** Kunci dari lingkungan, atau null bila tidak dipasang. Kunci rusak melempar galat (jangan diam-diam polos). */
export function kunciDataDiam(env: Readonly<Record<string, string | undefined>>): KunciDiam | null {
  const mentah = env.PANACEA_DATA_KEY?.trim()
  if (!mentah) return null
  const kunci = parseBackupEncryptionKey(mentah)
  return { kunci, kid: createHash('sha256').update(kunci).digest('hex').slice(0, 12) }
}

/** Profil rumah sakit (non-publik) tanpa kunci data: gagal tertutup. */
export function periksaKunciProfil(env: Readonly<Record<string, string | undefined>>): void {
  if (profilPublik(env)) return
  if (!kunciDataDiam(env)) throw new Error(GALAT_KUNCI_WAJIB)
}

interface Amplop { readonly enc: typeof PENANDA_ENKRIPSI; readonly alg: 'aes-256-gcm'; readonly kid: string; readonly iv: string; readonly tag: string; readonly ct: string }

const aad = (jenis: JenisBerkas) => Buffer.from(`${PENANDA_ENKRIPSI}:${jenis}`, 'utf8')

export function segelTeks(teks: string, k: KunciDiam, jenis: JenisBerkas): string {
  const iv = randomBytes(IV_BYTE)
  const c = createCipheriv('aes-256-gcm', k.kunci, iv)
  c.setAAD(aad(jenis))
  const ct = Buffer.concat([c.update(teks, 'utf8'), c.final()])
  const amplop: Amplop = { enc: PENANDA_ENKRIPSI, alg: 'aes-256-gcm', kid: k.kid, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }
  return JSON.stringify(amplop)
}

function adalahAmplop(x: unknown): x is Amplop {
  return !!x && typeof x === 'object' && (x as Amplop).enc === PENANDA_ENKRIPSI
}

/** Kembalikan teks polos. Teks polos lama dikembalikan apa adanya; amplop tanpa kunci atau dengan kunci salah melempar. */
export function bukaTeks(mentah: string, k: KunciDiam | null, jenis: JenisBerkas): { teks: string; terenkripsi: boolean } {
  const awal = mentah.trimStart()
  if (!awal.startsWith('{"enc"')) return { teks: mentah, terenkripsi: false }
  let obj: unknown
  try { obj = JSON.parse(awal) } catch { return { teks: mentah, terenkripsi: false } }
  if (!adalahAmplop(obj)) return { teks: mentah, terenkripsi: false }
  if (!k) throw new Error(GALAT_KUNCI_TIDAK_ADA)
  if (obj.alg !== 'aes-256-gcm' || obj.kid !== k.kid) throw new Error(GALAT_KUNCI_SALAH)
  try {
    const d = createDecipheriv('aes-256-gcm', k.kunci, Buffer.from(obj.iv, 'base64'))
    d.setAAD(aad(jenis))
    d.setAuthTag(Buffer.from(obj.tag, 'base64'))
    return { teks: Buffer.concat([d.update(Buffer.from(obj.ct, 'base64')), d.final()]).toString('utf8'), terenkripsi: true }
  } catch {
    throw new Error(GALAT_KUNCI_SALAH)
  }
}

/** Galat yang berarti berkas terenkripsi tidak boleh dipindah/ditimpa, melainkan proses berhenti. */
export function galatKunci(e: unknown): boolean {
  const m = (e as Error)?.message
  return m === GALAT_KUNCI_TIDAK_ADA || m === GALAT_KUNCI_SALAH
}
