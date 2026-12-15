// Batas akses data klinis (pasien, rekam medis AI-EMR, vital, penunjang, edukasi).
//
// SEBELUMNYA: /api/clinical mengembalikan SELURUH simpanan klinis kepada siapa pun
// yang login, termasuk pasien, dan rute tulisnya menerima patientId apa pun.
// SEKARANG:
// - pemilik (operator platform): seluruh data, setiap akses diaudit;
// - klinisi terverifikasi (peran efektif 'dokter'): HANYA pasien dalam tim perawatannya
//   (penugasan eksplisit per pasien, atau pasien yang ia buat sendiri). Sebelum 2026-12-13
//   setiap dokter membaca dan menulis SEMUA pasien di platform (model satu praktik); itu
//   bukan batas yang dapat diterima rumah sakit mana pun;
// - selain itu: HANYA rekam "diri" yang terhubung ke akunnya sendiri.
//   Id primer = 'self-u-' + userId stabil dari server, sehingga perubahan surel
//   tidak membuat identitas pasien baru. Id berbasis surel lama tetap diterima
//   hanya sebagai alias kompatibilitas dan selalu harus resolve balik ke userId
//   yang sama (tabrakan gagal tertutup).
import type { Clinical } from '../../store.js'

export interface PenggunaAkses { id: string; email: string; role: string }

export const idPasienDiri = (userId: string) => `self-u-${userId.trim()}`
export const idPasienDiriLegacy = (email: string) => `self-${email.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`

export function klinisiAtauPemilik(u: PenggunaAkses, pemilik: boolean): boolean {
  return pemilik || u.role === 'dokter' || u.role === 'owner'
}

/** Akses lintas seluruh pasien (tanpa penyaringan tim perawatan): hanya operator platform. */
export const aksesSeluruhPasien = (u: PenggunaAkses, pemilik: boolean): boolean => pemilik || u.role === 'owner'

/**
 * Id pasien menjadi kunci objek polos di simpanan klinis. Nama yang diwarisi setiap objek (constructor, __proto__,
 * toString, ...) bukan id yang sah: ia menembus pengecekan "ada/tidak ada" dan merusak penyimpanan (500) atau
 * mengubah prototipe tabel.
 */
export const idPasienDicadangkan = (patientId: unknown): boolean => typeof patientId === 'string' && patientId in Object.prototype

export function bolehAksesPasien(
  u: PenggunaAkses, patientId: string, pemilik: boolean,
  cariPemilikRekamDiri: (patientId: string) => { id: string } | undefined,
  tertaut?: (patientId: string) => boolean,
  dalamTimPerawatan?: (patientId: string) => boolean,
): boolean {
  if (idPasienDicadangkan(patientId)) return false
  if (aksesSeluruhPasien(u, pemilik)) return true
  // Klinisi: gagal tertutup bila penugasan tidak diberikan pemanggil.
  if (u.role === 'dokter' && patientId && dalamTimPerawatan?.(patientId) === true) return true
  if (tertaut?.(patientId)) return true
  if (!patientId) return false
  const kandidat = new Set([idPasienDiri(u.id), idPasienDiriLegacy(u.email)])
  if (!kandidat.has(patientId)) return false
  return cariPemilikRekamDiri(patientId)?.id === u.id
}

/** Salinan simpanan klinis yang hanya berisi pasien yang boleh diakses. */
export function saringKlinis(c: Clinical, boleh: (patientId: string) => boolean): Clinical {
  const pilih = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => boleh(k)))
  return {
    patients: c.patients.filter((p) => boleh(String(p?.id ?? ''))),
    vitals: pilih(c.vitals),
    supportive: pilih(c.supportive),
    records: pilih(c.records),
    recordEncounters: c.recordEncounters ? pilih(c.recordEncounters) : undefined,
    recordHistory: c.recordHistory ? pilih(c.recordHistory) : undefined,
    education: pilih(c.education),
    encounters: pilih(c.encounters ?? {}),
  }
}

// ── Tautan pasien praktik ↔ akun pasien ─────────────────────────────────────
// Pasien yang dibuat dokter (id praktik acak) sebelumnya tidak pernah bisa
// terhubung ke akun pasiennya; satu-satunya jembatan adalah id 'self-' dari
// surel. Tautan kini EKSPLISIT dan DISETUJUI pasien:
// - klinisi menerbitkan kode sekali pakai (berlaku 7 hari) untuk satu pasien praktik;
// - server hanya menyimpan HASH kode; kode mentah hanya dikembalikan sekali;
// - pasien menebus kode dari akunnya sendiri -> tautan {pasienPraktik -> userId};
// - satu pasien praktik hanya tertaut ke satu akun; kode kedaluwarsa/terpakai gagal.
import { createHash, randomBytes } from 'node:crypto'

export interface KodeTaut { hash: string; patientId: string; dibuatOleh: string; dibuatPada: string; kedaluwarsa: string; dipakaiPada?: string; dipakaiOleh?: string }
export interface TautanPasien { patientId: string; userId: string; ditautkanPada: string; kodeDari: string }

export const MASA_KODE_TAUT_MS = 7 * 24 * 60 * 60_000
const ALFABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // tanpa 0/O/1/I/L
export const hashKode = (kode: string) => createHash('sha256').update(kode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex')

export function terbitkanKodeTaut(patientId: string, penerbit: { id: string; klinisi: boolean }, kini: Date, acak: (n: number) => Buffer = randomBytes):
  { ok: true; kode: string; catatan: KodeTaut } | { ok: false; alasan: 'not-clinician' | 'no-patient' } {
  if (!penerbit.klinisi) return { ok: false, alasan: 'not-clinician' }
  if (!patientId || patientId.startsWith('self-')) return { ok: false, alasan: 'no-patient' }
  const b = acak(10)
  const mentah = Array.from(b, (x) => ALFABET[x % ALFABET.length]).join('')
  const kode = `${mentah.slice(0, 5)}-${mentah.slice(5)}`
  return { ok: true, kode, catatan: { hash: hashKode(kode), patientId, dibuatOleh: penerbit.id, dibuatPada: kini.toISOString(), kedaluwarsa: new Date(kini.getTime() + MASA_KODE_TAUT_MS).toISOString() } }
}

export function tebusKodeTaut(kode: string, pengguna: { id: string }, daftarKode: readonly KodeTaut[], tautan: Record<string, TautanPasien>, kini: Date):
  { ok: true; tautan: TautanPasien; kodeHash: string } | { ok: false; alasan: 'invalid' | 'expired' | 'used' | 'already-linked' } {
  const h = hashKode(kode ?? '')
  const k = daftarKode.find((x) => x.hash === h)
  if (!k) return { ok: false, alasan: 'invalid' }
  if (k.dipakaiPada) return { ok: false, alasan: 'used' }
  if (Date.parse(k.kedaluwarsa) <= kini.getTime()) return { ok: false, alasan: 'expired' }
  const ada = tautan[k.patientId]
  if (ada && ada.userId !== pengguna.id) return { ok: false, alasan: 'already-linked' }
  return { ok: true, kodeHash: h, tautan: { patientId: k.patientId, userId: pengguna.id, ditautkanPada: kini.toISOString(), kodeDari: k.dibuatOleh } }
}

/** Akses pasien lewat tautan eksplisit (selain rekam diri). */
export function tertautKe(u: { id: string }, patientId: string, tautan: Record<string, TautanPasien> | undefined): boolean {
  return Boolean(patientId && tautan && Object.prototype.hasOwnProperty.call(tautan, patientId) && tautan[patientId]?.userId === u.id)
}

/**
 * Status tautan untuk sisi dokter: hanya boolean + kapan, TANPA userId pasien
 * (dokter tidak perlu tahu akun mana; membocorkannya tidak menambah kegunaan
 * dan melanggar batas privasi tautan yang eksplisit-disetujui-pasien).
 */
export function statusTautanPasien(patientId: string, tautan: Record<string, TautanPasien> | undefined): { linked: boolean; linkedAt?: string } {
  const t = tautan && Object.prototype.hasOwnProperty.call(tautan, patientId) ? tautan[patientId] : undefined
  return t ? { linked: true, linkedAt: t.ditautkanPada } : { linked: false }
}

// ── Tim perawatan: isi awal dari jejak klinis yang sudah ada ─────────────────
// Saat batas tim perawatan mulai berlaku, pasien lama belum punya penugasan. Klinisi
// yang TERBUKTI pernah merawat pasien (menandatangani/memverifikasi rekam, atau mencatat
// vital/penunjang sebagai klinisi) dimasukkan ke timnya. Bukti apa pun selain itu tidak
// dihitung; pasien tanpa jejak klinisi hanya terlihat oleh pemilik sampai ia menugaskan.
const KUNCI_ID_KLINISI = ['signedById', 'verifiedById'] as const

function kumpulkanIdKlinisi(nilai: unknown, keluar: Set<string>, kedalaman = 0): void {
  if (!nilai || typeof nilai !== 'object' || kedalaman > 8) return
  if (Array.isArray(nilai)) { for (const x of nilai) kumpulkanIdKlinisi(x, keluar, kedalaman + 1); return }
  const o = nilai as Record<string, unknown>
  for (const k of KUNCI_ID_KLINISI) if (typeof o[k] === 'string' && o[k]) keluar.add(o[k] as string)
  const oleh = o.dicatatOleh as { id?: unknown; klinisi?: unknown } | undefined
  if (oleh && typeof oleh === 'object' && oleh.klinisi === true && typeof oleh.id === 'string' && oleh.id) keluar.add(oleh.id)
  for (const v of Object.values(o)) if (v && typeof v === 'object') kumpulkanIdKlinisi(v, keluar, kedalaman + 1)
}

/**
 * Peta pasien -> klinisi yang terbukti merawatnya, dari rekam, riwayat versi, encounter, vital dan penunjang.
 * `adalahKlinisi` menyaring id yang kini bukan akun dokter (pasien, staf, akun terhapus tidak pernah masuk tim).
 */
export function timDariJejakKlinis(c: Partial<Clinical>, adalahKlinisi: (userId: string) => boolean): Record<string, string[]> {
  const keluar: Record<string, string[]> = {}
  const sumber = [c.records, c.recordHistory, c.recordEncounters, c.vitals, c.supportive, c.encounters]
  const pasienIds = new Set<string>()
  for (const tabel of sumber) if (tabel && typeof tabel === 'object') for (const pid of Object.keys(tabel)) pasienIds.add(pid)
  for (const pid of pasienIds) {
    if (idPasienDicadangkan(pid)) continue
    const ids = new Set<string>()
    for (const tabel of sumber) if (tabel && Object.prototype.hasOwnProperty.call(tabel, pid)) kumpulkanIdKlinisi((tabel as Record<string, unknown>)[pid], ids)
    const tim = [...ids].filter(adalahKlinisi).sort()
    if (tim.length) keluar[pid] = tim
  }
  return keluar
}
