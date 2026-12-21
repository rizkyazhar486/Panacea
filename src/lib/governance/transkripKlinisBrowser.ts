/*
 * TRANSKRIP KLINIS DI PERAMBAN — KEBIJAKAN MODE RUMAH SAKIT.
 *
 * Di mode RS (PANACEA_DEPLOYMENT_PROFILE selain 'public'), peramban di ruang
 * periksa biasanya dipakai bergantian. Percakapan klinis Eden yang tertinggal di
 * localStorage bisa dibuka pengguna berikutnya, pasien berikutnya, atau siapa
 * pun yang memegang mesin itu. Maka di mode RS:
 *
 *   - transkrip tidak dibaca dari dan tidak ditulis ke penyimpanan peramban
 *     yang bertahan (riwayat `ph_<pasien>` dan `chats` di state tersimpan);
 *   - ekspor berkas lokal ditolak di tingkat fungsi, bukan hanya tombolnya
 *     yang disembunyikan;
 *   - state sementara dibersihkan saat pasien berganti dan saat keluar.
 *
 * Salinan LAMA yang sudah ada di peramban sebelum kebijakan ini berlaku TIDAK
 * dihapus diam-diam: tidak dibaca, tidak ditampilkan, dan ditulis kembali apa
 * adanya. Penanganannya keputusan rumah sakit (lihat
 * docs/security/HOSPITAL_BROWSER_TRANSCRIPT.md).
 *
 * Profil diketahui dari dua sumber, mana saja yang lebih dulu menyatakan RS:
 *   1. build: VITE_PANACEA_DEPLOYMENT_PROFILE (berlaku sejak muat pertama);
 *   2. server: /api/health -> deploymentProfile (pertahanan berlapis, mis.
 *      bila frontend publik diarahkan ke API RS). Tanda RS dari server
 *      diingat (tanpa data pasien) supaya muat berikutnya langsung tertutup.
 * Sekali RS, tidak ada jalan di aplikasi untuk kembali ke publik.
 */
import type { ChatMessage } from '../types'

export const KUNCI_TANDA_PROFIL = 'panacea.deployment_profile.v1'
export const PESAN_EKSPOR_DITOLAK =
  'Mode rumah sakit: percakapan klinis tidak dapat diekspor sebagai berkas lokal. Dokumentasikan lewat SOAP/EMR.'

export class GalatKebijakanTranskrip extends Error {
  constructor(message = PESAN_EKSPOR_DITOLAK) {
    super(message)
    this.name = 'GalatKebijakanTranskrip'
  }
}

let rsDariServer = false

function profilBuild(): string | undefined {
  try {
    return import.meta.env?.VITE_PANACEA_DEPLOYMENT_PROFILE as string | undefined
  } catch {
    return undefined
  }
}

function penyimpanan(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function bukanPublik(nilai: unknown): boolean {
  return typeof nilai === 'string' && nilai.trim() !== '' && nilai.trim() !== 'public'
}

/** Benar bila deployment ini dikenali sebagai mode rumah sakit. */
export function modeRumahSakit(): boolean {
  if (bukanPublik(profilBuild()) || rsDariServer) return true
  try {
    return penyimpanan()?.getItem(KUNCI_TANDA_PROFIL) === 'hospital'
  } catch {
    return false
  }
}

/**
 * Catat profil yang dilaporkan server. Hanya bisa mengunci ke RS: laporan
 * 'public' (atau tiada laporan) tidak pernah membuka kunci yang sudah ada.
 */
export function catatProfilServer(profil: unknown): void {
  if (profil !== 'hospital') return
  rsDariServer = true
  try { penyimpanan()?.setItem(KUNCI_TANDA_PROFIL, 'hospital') } catch { /* kuota: kunci tetap berlaku di memori */ }
}

/** Untuk uji saja: lupakan kunci yang dipegang di memori proses ini. */
export function _aturUlangUntukUji(): void {
  rsDariServer = false
  warisanChats = undefined
}

export function transkripBolehDisimpan(): boolean {
  return !modeRumahSakit()
}

/** Tolak ekspor lokal di mode RS. Dipanggil di dalam fungsi ekspor itu sendiri. */
export function pastikanEksporLokalDiizinkan(): void {
  if (modeRumahSakit()) throw new GalatKebijakanTranskrip()
}

// ── Riwayat sesi percakapan per pasien (ph_<id>) ────────────────────────────

export interface SesiTranskrip { id: string; title: string; messages: ChatMessage[]; createdAt: string }

export function bacaRiwayatTranskrip(pasienId: string): SesiTranskrip[] {
  if (modeRumahSakit()) return []
  try {
    const r = penyimpanan()?.getItem(`ph_${pasienId}`)
    return r ? JSON.parse(r) : []
  } catch {
    return []
  }
}

/** Tidak menulis apa pun di mode RS; mengembalikan apakah benar tersimpan. */
export function simpanRiwayatTranskrip(pasienId: string, sesi: SesiTranskrip[]): boolean {
  if (modeRumahSakit()) return false
  try {
    penyimpanan()?.setItem(`ph_${pasienId}`, JSON.stringify(sesi))
    return true
  } catch {
    return false
  }
}

// ── State aplikasi yang disimpan (panaceamed.state.v3) ──────────────────────

type DenganChats = { chats: Record<string, ChatMessage[]> }

/**
 * Salinan `chats` yang SUDAH ada di penyimpanan saat aplikasi dimuat. Selalu
 * dicatat, supaya bila mode RS baru diketahui dari server di tengah sesi,
 * penulisan berikutnya tetap mengembalikan salinan lama apa adanya — bukan
 * menghapusnya diam-diam, dan bukan menambah transkrip baru. Di mode RS tidak
 * pernah dimuat ke UI.
 */
let warisanChats: unknown = undefined

/** Bentuk state saat dimuat dari penyimpanan: di mode RS, `chats` tidak dibaca. */
export function stateSaatDimuat<T extends DenganChats>(tersimpan: T): T {
  warisanChats = tersimpan.chats
  if (!modeRumahSakit()) return tersimpan
  return { ...tersimpan, chats: {} }
}

/** Bentuk state yang ditulis ke penyimpanan: di mode RS, tanpa transkrip baru. */
export function snapshotTanpaTranskripBaru<T extends DenganChats>(snapshot: T): T {
  if (!modeRumahSakit()) return snapshot
  const lama = warisanChats && typeof warisanChats === 'object' ? (warisanChats as T['chats']) : {}
  return { ...snapshot, chats: lama }
}

/** Jumlah pasien yang punya salinan transkrip lama di peramban ini (tanpa isinya). */
export function hitungSalinanLama(): number {
  const pasien = new Set<string>()
  if (warisanChats && typeof warisanChats === 'object') {
    for (const [id, pesan] of Object.entries(warisanChats as Record<string, unknown>)) {
      if (Array.isArray(pesan) && pesan.length > 0) pasien.add(id)
    }
  }
  const s = penyimpanan()
  if (s) {
    try {
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i)
        if (k && k.startsWith('ph_') && (s.getItem(k) ?? '[]') !== '[]') pasien.add(k.slice(3))
      }
    } catch { /* penyimpanan tak terbaca: anggap tidak ada */ }
  }
  return pasien.size
}

/** Ganti pasien: di mode RS, percakapan sementara pasien sebelumnya dibuang. */
export function stateSaatGantiPasien<T extends DenganChats & { activePatientId: string }>(st: T, id: string): T {
  if (!modeRumahSakit() || st.activePatientId === id) return { ...st, activePatientId: id }
  return { ...st, activePatientId: id, chats: {} }
}

/** Keluar / sesi berakhir: di mode RS, seluruh percakapan sementara dibuang. */
export function stateSaatSesiBerakhir<T extends DenganChats>(st: T): T {
  if (!modeRumahSakit()) return st
  return { ...st, chats: {} }
}
