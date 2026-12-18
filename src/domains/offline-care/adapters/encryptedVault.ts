// Brankas lokal terenkripsi untuk rekam klinis di perangkat Puskesmas/pustu.
//
// Model ancaman yang ditangani (dan yang TIDAK):
// - Perangkat hilang/dicuri dalam keadaan terkunci: isi hanya ciphertext AES-GCM-256. Kunci data (DEK)
//   dibungkus kunci turunan PIN (PBKDF2-HMAC-SHA-512) dan tidak pernah disimpan sebagai teks.
// - Tebakan PIN: setelah MAX_FAILED_UNLOCKS percobaan salah, brankas dihapus (data yang belum
//   tersinkron ikut hilang — konsekuensi yang disengaja dan ditampilkan ke pengguna).
// - Rekam rusak/diubah: AES-GCM mengautentikasi isi; data tambahan (AAD) mengikat ciphertext ke
//   koleksi/id-nya sehingga rekam tidak bisa ditukar. Rekam yang gagal didekripsi dikarantina,
//   rekam lain tetap terbaca.
// - TIDAK ditangani: perangkat yang sedang terbuka (terbuka kunci) di tangan orang lain, malware di
//   perangkat, atau PIN yang lemah dan diketahui orang lain. Kunci otomatis saat tidak aktif mengurangi
//   jendela pertama; dua lainnya di luar kendali aplikasi web.
import type { KeyValueStore } from './keyValueStore.ts'

export const MAX_FAILED_UNLOCKS = 10
/**
 * Iterasi PBKDF2-HMAC-SHA512 sesuai OWASP Password Storage Cheat Sheet (220.000; dibaca 2026-12-14).
 * Jumlah iterasi disimpan per brankas, jadi bisa dinaikkan tanpa merusak brankas lama.
 * Uji memakai angka kecil lewat parameter; produksi memakai default ini.
 */
export const DEFAULT_PBKDF2_ITERATIONS = 220_000
export const MIN_PIN_LENGTH = 6
const META_KEY = 'vault:meta'
const DATA_PREFIX = 'data:'
const QUARANTINE_PREFIX = 'quarantine:'

interface VaultMeta {
  version: 1
  saltB64: string
  iterations: number
  wrapIvB64: string
  wrappedKeyB64: string
  failedUnlocks: number
  createdAt: string
}

interface CipherRecord { ivB64: string; ctB64: string }

export type VaultErrorCode = 'weak_pin' | 'already_initialized' | 'not_initialized' | 'wrong_pin' | 'wiped_after_failed_unlocks' | 'locked' | 'corrupt_record'
export class VaultError extends Error {
  constructor(readonly code: VaultErrorCode, readonly detail?: string) { super(code) }
}

const enc = new TextEncoder()
const dec = new TextDecoder()
function b64(bytes: Uint8Array): string { let s = ''; for (const v of bytes) s += String.fromCharCode(v); return btoa(s) }
function fromB64(v: string): Uint8Array<ArrayBuffer> { const s = atob(v); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out }

/** PIN terlalu sederhana (satu angka berulang atau urutan) ditolak walau panjangnya cukup. */
export function pinIsAcceptable(pin: string): boolean {
  if (typeof pin !== 'string' || pin.length < MIN_PIN_LENGTH || pin.length > 64) return false
  if (/^(.)\1+$/.test(pin)) return false
  if ('0123456789012345678'.includes(pin) || '9876543210987654321'.includes(pin)) return false
  return true
}

async function kekFromPin(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-512', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export interface VaultListResult<T> { items: T[]; corrupt: string[] }

export class EncryptedVault {
  private key: CryptoKey | null = null
  private constructor(private readonly store: KeyValueStore) {}

  static open(store: KeyValueStore): EncryptedVault { return new EncryptedVault(store) }

  async isInitialized(): Promise<boolean> { return (await this.store.get(META_KEY)) !== undefined }
  isUnlocked(): boolean { return this.key !== null }

  /** Buat brankas baru dengan PIN. DEK acak dibungkus kunci turunan PIN, lalu diimpor non-extractable. */
  async initialize(pin: string, now: string, iterations = DEFAULT_PBKDF2_ITERATIONS): Promise<void> {
    if (!pinIsAcceptable(pin)) throw new VaultError('weak_pin')
    if (await this.isInitialized()) throw new VaultError('already_initialized')
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const kek = await kekFromPin(pin, salt, iterations)
    const raw = crypto.getRandomValues(new Uint8Array(32))
    const wrapIv = crypto.getRandomValues(new Uint8Array(12))
    const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv, additionalData: enc.encode('vault:dek:v1') }, kek, raw))
    this.key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    raw.fill(0)
    const meta: VaultMeta = { version: 1, saltB64: b64(salt), iterations, wrapIvB64: b64(wrapIv), wrappedKeyB64: b64(wrapped), failedUnlocks: 0, createdAt: now }
    await this.store.put(META_KEY, meta)
  }

  /** Buka dengan PIN. PIN salah menambah hitungan; batas tercapai = brankas dihapus. */
  async unlock(pin: string): Promise<void> {
    const meta = (await this.store.get(META_KEY)) as VaultMeta | undefined
    if (!meta) throw new VaultError('not_initialized')
    const kek = await kekFromPin(pin, fromB64(meta.saltB64), meta.iterations)
    let raw: Uint8Array
    try {
      raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(meta.wrapIvB64), additionalData: enc.encode('vault:dek:v1') }, kek, fromB64(meta.wrappedKeyB64)))
    } catch {
      const failedUnlocks = meta.failedUnlocks + 1
      if (failedUnlocks >= MAX_FAILED_UNLOCKS) {
        await this.wipe()
        throw new VaultError('wiped_after_failed_unlocks')
      }
      await this.store.put(META_KEY, { ...meta, failedUnlocks })
      throw new VaultError('wrong_pin', String(MAX_FAILED_UNLOCKS - failedUnlocks))
    }
    this.key = await crypto.subtle.importKey('raw', raw as Uint8Array<ArrayBuffer>, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    raw.fill(0)
    if (meta.failedUnlocks) await this.store.put(META_KEY, { ...meta, failedUnlocks: 0 })
  }

  async failedUnlocks(): Promise<number> {
    const meta = (await this.store.get(META_KEY)) as VaultMeta | undefined
    return meta?.failedUnlocks ?? 0
  }

  /** Lupakan kunci di memori (kunci otomatis / tombol kunci). Data tetap terenkripsi di penyimpanan. */
  lock(): void { this.key = null }

  /** Hapus seluruh isi brankas (perangkat dicabut, PIN gagal berulang, atau permintaan pengguna). */
  async wipe(): Promise<void> {
    this.key = null
    await this.store.clear()
  }

  private requireKey(): CryptoKey {
    if (!this.key) throw new VaultError('locked')
    return this.key
  }

  async put(collection: string, id: string, value: unknown): Promise<void> {
    const key = this.requireKey()
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${collection}/${id}`) }, key, enc.encode(JSON.stringify(value))))
    const rec: CipherRecord = { ivB64: b64(iv), ctB64: b64(ct) }
    await this.store.put(`${DATA_PREFIX}${collection}/${id}`, rec)
  }

  async get<T>(collection: string, id: string): Promise<T | undefined> {
    const key = this.requireKey()
    const rec = (await this.store.get(`${DATA_PREFIX}${collection}/${id}`)) as CipherRecord | undefined
    if (rec === undefined) return undefined
    try {
      if (!rec || typeof rec.ivB64 !== 'string' || typeof rec.ctB64 !== 'string') throw new Error('shape')
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(rec.ivB64), additionalData: enc.encode(`${collection}/${id}`) }, key, fromB64(rec.ctB64))
      return JSON.parse(dec.decode(pt)) as T
    } catch {
      throw new VaultError('corrupt_record', `${collection}/${id}`)
    }
  }

  async delete(collection: string, id: string): Promise<void> {
    await this.store.delete(`${DATA_PREFIX}${collection}/${id}`)
  }

  /**
   * Baca seluruh koleksi. Rekam yang rusak dipindah ke karantina (tidak dihapus: mungkin masih bisa
   * diselidiki) dan dilaporkan, sementara rekam lain tetap terbaca.
   */
  async list<T>(collection: string): Promise<VaultListResult<T>> {
    this.requireKey()
    const prefix = `${DATA_PREFIX}${collection}/`
    const items: T[] = []
    const corrupt: string[] = []
    for (const k of await this.store.keys(prefix)) {
      const id = k.slice(prefix.length)
      try {
        const v = await this.get<T>(collection, id)
        if (v !== undefined) items.push(v)
      } catch (e) {
        if (!(e instanceof VaultError) || e.code !== 'corrupt_record') throw e
        corrupt.push(id)
        await this.store.put(`${QUARANTINE_PREFIX}${collection}/${id}`, await this.store.get(k))
        await this.store.delete(k)
      }
    }
    return { items, corrupt }
  }

  async quarantined(): Promise<string[]> {
    return (await this.store.keys(QUARANTINE_PREFIX)).map((k) => k.slice(QUARANTINE_PREFIX.length))
  }
}
