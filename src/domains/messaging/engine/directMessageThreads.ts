/**
 * @file directMessageThreads.ts
 * @description Logika murni untuk daftar percakapan 1:1 (direct message) di Messages.
 *
 * Ruang chat nyata (teks + video) tetap ditangani ConsultChat lewat WebSocket room;
 * modul ini hanya menata *daftar* percakapan: siapa saja yang pernah dihubungi,
 * dan nama ruang bersama yang stabil untuk dua pihak yang sama.
 *
 * Murni & deterministik: tanpa React, tanpa fetch, tanpa Date.now()/Math.random()
 * tersembunyi — pembuat id dan storage disuntikkan sebagai parameter sehingga bisa
 * diuji offline tanpa localStorage/DOM nyata.
 */

export interface DmThread {
  readonly id: string
  /** Nama tampilan / kode teman, dibagikan apa adanya dengan pihak lain untuk membuka ruang yang sama. */
  readonly peer: string
}

/** Port penyimpanan minimal: cukup getItem/setItem, agar logika ini tidak terikat pada `localStorage` nyata. */
export type ThreadStorage = Pick<Storage, 'getItem' | 'setItem'>

export type UpsertThreadResult =
  | { readonly ok: true; readonly thread: DmThread; readonly threads: readonly DmThread[]; readonly created: boolean }
  | { readonly ok: false; readonly reason: 'blank_peer' }

const THREADS_KEY = 'panacea_dm_threads_v1'

function isDmThread(value: unknown): value is DmThread {
  if (!value || typeof value !== 'object') return false
  const id = (value as { id?: unknown }).id
  const peer = (value as { peer?: unknown }).peer
  return typeof id === 'string' && id.trim() !== '' && typeof peer === 'string' && peer.trim() !== ''
}

function safeLocalStorage(): ThreadStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * Membaca daftar thread yang tersimpan. Entri yang tidak sah (JSON rusak, bukan larik,
 * atau elemen tanpa `id`/`peer` yang valid) tidak pernah ditebak — disaring diam-diam
 * menjadi kosong daripada melempar atau menampilkan data karangan.
 */
export function loadThreads(storage: ThreadStorage | null = safeLocalStorage()): readonly DmThread[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(THREADS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isDmThread) : []
  } catch {
    return []
  }
}

/** Menyimpan daftar thread. Gagal menulis (mis. kuota penuh) tidak pernah melempar. */
export function saveThreads(threads: readonly DmThread[], storage: ThreadStorage | null = safeLocalStorage()): void {
  if (!storage) return
  try {
    storage.setItem(THREADS_KEY, JSON.stringify(threads))
  } catch {
    /* kuota penuh / storage tidak tersedia: abaikan, daftar tetap ada di memori sesi ini */
  }
}

/** Normalisasi nama untuk pencocokan: huruf kecil, tanpa spasi tepi. */
function normalize(name: string): string {
  return name.trim().toLowerCase()
}

export function findThread(threads: readonly DmThread[], peer: string): DmThread | undefined {
  const needle = normalize(peer)
  return threads.find((t) => normalize(t.peer) === needle)
}

function defaultMakeId(): string {
  return Math.random().toString(36).slice(2)
}

/**
 * Menambah thread baru atau mengembalikan yang sudah ada (pencocokan tanpa peduli huruf
 * besar/kecil), tanpa pernah menduplikasi satu peer dua kali.
 *
 * Peer kosong ditolak secara eksplisit (`ok:false`) tanpa membuat thread dan tanpa
 * mengubah daftar — gagal tertutup, bukan diam-diam mengisi nama kosong.
 */
export function upsertThread(
  threads: readonly DmThread[],
  rawPeer: string,
  makeId: () => string = defaultMakeId,
): UpsertThreadResult {
  const peer = rawPeer.trim()
  if (!peer) return { ok: false, reason: 'blank_peer' }
  const existing = findThread(threads, peer)
  if (existing) return { ok: true, thread: existing, threads, created: false }
  const thread: DmThread = { id: makeId(), peer }
  return { ok: true, thread, threads: [thread, ...threads], created: true }
}

/** Menghapus satu thread by id. Id yang tidak ada di daftar tidak melakukan apa-apa (tanpa efek samping, tanpa melempar). */
export function removeThread(threads: readonly DmThread[], id: string): readonly DmThread[] {
  return threads.filter((t) => t.id !== id)
}

/**
 * Ruang WebSocket bersama untuk dua pihak: diurutkan secara leksikografis sehingga
 * A→B dan B→A selalu menghasilkan nama ruang yang sama persis.
 */
export function dmRoom(a: string, b: string): string {
  const key = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return 'dm-' + [key(a), key(b)].sort().join('--')
}
