// Port penyimpanan kunci-nilai untuk brankas offline + dua implementasi:
// IndexedDB (peramban) dan memori (uji, juga fallback yang jujur: tidak persisten).

export interface KeyValueStore {
  get(key: string): Promise<unknown>
  put(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  keys(prefix: string): Promise<string[]>
  clear(): Promise<void>
}

export function memoryStore(seed?: Map<string, unknown>): KeyValueStore & { raw: Map<string, unknown> } {
  const raw = seed ?? new Map<string, unknown>()
  return {
    raw,
    async get(k) { return raw.has(k) ? structuredClone(raw.get(k)) : undefined },
    async put(k, v) { raw.set(k, structuredClone(v)) },
    async delete(k) { raw.delete(k) },
    async keys(prefix) { return [...raw.keys()].filter((k) => k.startsWith(prefix)).sort() },
    async clear() { raw.clear() },
  }
}

const DB_NAME = 'panacea-nusantara-vault-v1'
const STORE = 'kv'

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed')) })
}

export function indexedDbAvailable(): boolean { return typeof indexedDB !== 'undefined' }

export async function openIndexedDbStore(name = DB_NAME): Promise<KeyValueStore> {
  if (!indexedDbAvailable()) throw new Error('IndexedDB unavailable')
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(name, 1)
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE) }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error ?? new Error('vault database failed to open'))
  })
  const tx = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE)
  return {
    async get(k) { return req(tx('readonly').get(k)) },
    async put(k, v) { await req(tx('readwrite').put(v, k)) },
    async delete(k) { await req(tx('readwrite').delete(k)) },
    async keys(prefix) {
      const range = IDBKeyRange.bound(prefix, `${prefix}￿`)
      return ((await req(tx('readonly').getAllKeys(range))) as string[]).sort()
    },
    async clear() { await req(tx('readwrite').clear()) },
  }
}

/** Minta penyimpanan persisten agar peramban tidak mengosongkan data saat ruang sempit (tidak dijamin). */
export async function requestPersistentStorage(): Promise<boolean> {
  try { return Boolean(await navigator.storage?.persist?.()) } catch { return false }
}
