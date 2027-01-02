import { KUNCI_ANTREAN, careReportOwnedBy, isServerCareAccountId, type ButirAntrean, type HasilKirim, type Kirim } from './antreanCekHarian.ts'
import { GalatApi, galatSementara } from './galatApi.ts'

const DB_NAME = 'panacea-secure-care-outbox-v1'
const DB_VERSION = 1
const KEY_STORE = 'keys'
const QUEUE_STORE = 'queue'
const RECEIPT_STORE = 'receipts'
const KEY_ID = 'aes-gcm-v1'
const encoder = new TextEncoder()
const decoder = new TextDecoder()

interface EncryptedQueueRecord {
  slot: string
  clientId: string
  queuedAt: string
  ivB64: string
  ciphertextB64: string
  reviewRequired?: true
}

export interface SecureCareReceipt {
  clientId: string
  status: 'sent'
  acknowledgedAt: string
}

export interface SecureDrainResult {
  terkirim: number
  ditolak: string[]
  sisa: number
  reconciliationPending?: number
}

export function secureCareOutboxSupported(): boolean {
  return typeof indexedDB !== 'undefined'
    && typeof crypto !== 'undefined'
    && !!crypto.subtle
    && typeof crypto.getRandomValues === 'function'
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function openDb(): Promise<IDBDatabase> {
  if (!secureCareOutboxSupported()) return Promise.reject(new Error('secure offline storage unavailable'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(KEY_STORE)) db.createObjectStore(KEY_STORE)
      if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: 'slot' })
      if (!db.objectStoreNames.contains(RECEIPT_STORE)) db.createObjectStore(RECEIPT_STORE, { keyPath: 'clientId' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('secure care database failed to open'))
  })
}

async function storedEncryptionKey(db: IDBDatabase): Promise<CryptoKey | null> {
  const tx = db.transaction(KEY_STORE, 'readonly')
  const existing = await requestResult(tx.objectStore(KEY_STORE).get(KEY_ID))
  await txDone(tx)
  return typeof CryptoKey !== 'undefined' && existing instanceof CryptoKey ? existing : null
}

async function encryptionKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await storedEncryptionKey(db)
  if (existing) return existing

  const candidate = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable: the raw key is never persisted as app-readable text
    ['encrypt', 'decrypt'],
  )

  try {
    const tx = db.transaction(KEY_STORE, 'readwrite')
    await requestResult(tx.objectStore(KEY_STORE).add(candidate, KEY_ID))
    await txDone(tx)
    return candidate
  } catch (error) {
    // First-use callers can race after both observe an empty key store. The
    // insert-only add lets exactly one candidate win; losers must reuse that
    // committed key rather than overwriting it and orphaning earlier ciphertext.
    const winner = await storedEncryptionKey(db)
    if (winner) return winner
    throw error
  }
}

function b64(bytes: Uint8Array): string {
  let binary = ''
  for (const value of bytes) binary += String.fromCharCode(value)
  return btoa(binary)
}

function fromB64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function slotFor(item: Pick<ButirAntrean, 'planId' | 'scheduledFor'>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${item.planId}\u0000${item.scheduledFor}`))
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

async function encryptItem(key: CryptoKey, item: ButirAntrean): Promise<EncryptedQueueRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const additionalData = encoder.encode(`care-outbox:${item.clientId}`)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData },
    key,
    encoder.encode(JSON.stringify(item)),
  )
  return {
    slot: await slotFor(item),
    clientId: item.clientId,
    queuedAt: new Date().toISOString(),
    ivB64: b64(iv),
    ciphertextB64: b64(new Uint8Array(ciphertext)),
    ...(item.reviewRequired ? { reviewRequired: true as const } : {}),
  }
}

async function decryptItem(key: CryptoKey, record: EncryptedQueueRecord): Promise<ButirAntrean> {
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: fromB64(record.ivB64),
      additionalData: encoder.encode(`care-outbox:${record.clientId}`),
    },
    key,
    fromB64(record.ciphertextB64),
  )
  const parsed = JSON.parse(decoder.decode(plaintext)) as ButirAntrean
  if (!parsed || parsed.clientId !== record.clientId || typeof parsed.planId !== 'string' || !Array.isArray(parsed.answers)) {
    throw new Error('encrypted care outbox integrity check failed')
  }
  return parsed
}

async function putReceipt(db: IDBDatabase, clientId: string) {
  const tx = db.transaction(RECEIPT_STORE, 'readwrite')
  const receipt: SecureCareReceipt = { clientId, status: 'sent', acknowledgedAt: new Date().toISOString() }
  tx.objectStore(RECEIPT_STORE).put(receipt)
  await txDone(tx)
}

export interface LegacyCareQueueStorage {
  getItem(key: string): string | null
  removeItem(key: string): void
}

export interface LegacyCareQueueMigrationResult {
  migrated: number
  discardedCorrupt: boolean
}

/**
 * One-time migration from the historical plaintext queue.
 *
 * The legacy key is removed only after every readable report has been persisted
 * as encrypted IndexedDB ciphertext. Malformed JSON was already unreadable by
 * the old queue; it is deleted instead of leaving abandoned PHI in plaintext.
 */
export async function migrateLegacyPlaintextCareQueue(
  storage: LegacyCareQueueStorage,
): Promise<LegacyCareQueueMigrationResult> {
  const raw = storage.getItem(KUNCI_ANTREAN)
  if (!raw) return { migrated: 0, discardedCorrupt: false }
  if (!secureCareOutboxSupported()) throw new Error('secure offline storage unavailable for legacy migration')

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    storage.removeItem(KUNCI_ANTREAN)
    return { migrated: 0, discardedCorrupt: true }
  }
  if (!Array.isArray(parsed)) {
    storage.removeItem(KUNCI_ANTREAN)
    return { migrated: 0, discardedCorrupt: true }
  }

  const items = parsed.filter((value): value is ButirAntrean => {
    if (!value || typeof value !== 'object') return false
    const item = value as Partial<ButirAntrean>
    return typeof item.clientId === 'string'
      && typeof item.planId === 'string'
      && typeof item.scheduledFor === 'string'
      && typeof item.authoredAt === 'string'
      && Array.isArray(item.answers)
  })

  // Any malformed element makes the legacy blob unsafe to interpret. Do not
  // silently preserve a partial clinical history.
  if (items.length !== parsed.length) {
    storage.removeItem(KUNCI_ANTREAN)
    return { migrated: 0, discardedCorrupt: true }
  }

  for (const item of items) await queueEncryptedCareReport(item)
  storage.removeItem(KUNCI_ANTREAN)
  return { migrated: items.length, discardedCorrupt: false }
}

export async function queueEncryptedCareReport(item: ButirAntrean): Promise<void> {
  const db = await openDb()
  try {
    const key = await encryptionKey(db)
    const record = await encryptItem(key, item)
    // Check an occupied slot without interpreting it as belonging to the
    // current account. Compare the encrypted snapshot again in the write
    // transaction so a concurrent replacement cannot be discarded.
    const readTx = db.transaction(QUEUE_STORE, 'readonly')
    const prior = await requestResult(readTx.objectStore(QUEUE_STORE).get(record.slot)) as EncryptedQueueRecord | undefined
    await txDone(readTx)
    if (prior) {
      const existing = await decryptItem(key, prior)
      if (existing.clientId === item.clientId && JSON.stringify(existing) === JSON.stringify(item)) return
      if (existing.clientId === item.clientId || existing.reviewRequired || !careReportOwnedBy(existing, item.akun)) {
        throw new Error('A saved check-in requires review before replacement.')
      }
    }
    const tx = db.transaction(QUEUE_STORE, 'readwrite')
    const store = tx.objectStore(QUEUE_STORE)
    const current = await requestResult(store.get(record.slot)) as EncryptedQueueRecord | undefined
    const unchanged = prior ? current?.clientId === prior.clientId && current.ciphertextB64 === prior.ciphertextB64 && current.ivB64 === prior.ivB64 : !current
    if (!unchanged) { await txDone(tx); throw new Error('Check-in queue changed; retry without replacing another answer.') }
    store.put(record)
    await txDone(tx)
  } finally {
    db.close()
  }
}

export async function readEncryptedCareQueue(): Promise<ButirAntrean[]> {
  const db = await openDb()
  try {
    const key = await encryptionKey(db)
    const tx = db.transaction(QUEUE_STORE, 'readonly')
    const records = await requestResult(tx.objectStore(QUEUE_STORE).getAll()) as EncryptedQueueRecord[]
    await txDone(tx)
    const items: ButirAntrean[] = []
    for (const record of records) items.push(await decryptItem(key, record))
    return items.sort((a, b) => Date.parse(a.authoredAt) - Date.parse(b.authoredAt))
  } finally {
    db.close()
  }
}

/** Only return a verified account's encrypted reports to its UI. Legacy/unowned rows remain quarantined. */
export async function readOwnedEncryptedCareQueue(verifiedAccountId?: string): Promise<ButirAntrean[]> {
  if (!isServerCareAccountId(verifiedAccountId)) return []
  return (await readEncryptedCareQueue()).filter(item => careReportOwnedBy(item, verifiedAccountId))
}

const careRefusalMessage = (error: unknown) => {
  const code = error instanceof GalatApi && Number.isInteger(error.status) && error.status >= 100 && error.status <= 599 ? ` (HTTP ${error.status})` : ''
  return `Check-in could not be accepted; answers need review${code}.`
}
const acknowledgedInMemory = new Set<string>()
async function reviewEncryptedCareReport(item: ButirAntrean): Promise<void> {
  const db = await openDb()
  try {
    const key = await encryptionKey(db)
    const record = await encryptItem(key, { ...item, reviewRequired: true })
    const tx = db.transaction(QUEUE_STORE, 'readwrite')
    const store = tx.objectStore(QUEUE_STORE)
    const current = await requestResult(store.get(record.slot)) as EncryptedQueueRecord | undefined
    if (current?.clientId === item.clientId) store.put(record)
    await txDone(tx)
  } finally { db.close() }
}

async function removeEncryptedCareReport(item: ButirAntrean, acknowledged: boolean): Promise<void> {
  const db = await openDb()
  try {
    const slot = await slotFor(item)
    const tx = db.transaction(QUEUE_STORE, 'readwrite')
    const store = tx.objectStore(QUEUE_STORE)
    const current = await requestResult(store.get(slot)) as EncryptedQueueRecord | undefined
    if (current?.clientId === item.clientId) store.delete(slot)
    await txDone(tx)
    if (acknowledged) {
      try { await putReceipt(db, item.clientId) } catch {
        // The server acknowledgement is authoritative. Local receipt persistence
        // must not reclassify an accepted replay as a server rejection.
      }
    }
  } finally {
    db.close()
  }
}

export async function encryptedCareOutboxCount(): Promise<number> {
  const db = await openDb()
  try {
    const tx = db.transaction(QUEUE_STORE, 'readonly')
    const count = await requestResult(tx.objectStore(QUEUE_STORE).count())
    await txDone(tx)
    return count
  } finally {
    db.close()
  }
}

export async function sendOrQueueEncryptedCareReport(
  item: ButirAntrean,
  send: Kirim,
  verifiedAccountId?: string,
): Promise<HasilKirim> {
  if (!careReportOwnedBy(item, verifiedAccountId)) return { status: 'ditolak', pesan: 'A verified account is required to send this check-in.' }
  try {
    await send(item)
  } catch (error) {
    if (!galatSementara(error)) return { status: 'ditolak', pesan: careRefusalMessage(error) }
    if (!secureCareOutboxSupported()) {
      return {
        status: 'ditolak',
        pesan: 'Offline and secure encrypted storage is unavailable on this device. Your answers were not stored.',
      }
    }
    try {
      await queueEncryptedCareReport(item)
      return { status: 'diantre' }
    } catch {
      return {
        status: 'ditolak',
        pesan: 'Offline and encrypted storage could not be opened. Your answers were not stored.',
      }
    }
  }

  if (secureCareOutboxSupported()) {
    try {
      const db = await openDb()
      try { await putReceipt(db, item.clientId) } finally { db.close() }
    } catch {
      // The server acknowledgement is authoritative. A local audit-receipt
      // failure must never downgrade an already accepted clinical check-in.
    }
  }

  return { status: 'terkirim' }
}

/** Explicit server-verified account scope is required on every replay. No default ownership. */
export async function drainEncryptedCareOutbox(send: Kirim, verifiedAccountId?: string): Promise<SecureDrainResult> {
  if (!secureCareOutboxSupported() || !isServerCareAccountId(verifiedAccountId)) return { terkirim: 0, ditolak: [], sisa: 0 }
  const pending = async () => (await readOwnedEncryptedCareQueue(verifiedAccountId)).filter(item => !item.reviewRequired && !acknowledgedInMemory.has(item.clientId))
  const items = await pending()
  let terkirim = 0, reconciliationPending = 0
  const ditolak: string[] = []

  for (const item of items) {
    try { await send(item) } catch (error) {
      if (galatSementara(error)) break
      ditolak.push(careRefusalMessage(error))
      // Preserve the encrypted refusal; a newer replacement is never overwritten.
      try { await reviewEncryptedCareReport(item) } catch { acknowledgedInMemory.add(item.clientId); reconciliationPending++ }
      continue
    }
    terkirim++
    acknowledgedInMemory.add(item.clientId)
    try { await removeEncryptedCareReport(item, true); acknowledgedInMemory.delete(item.clientId) } catch {
      // Canonical acknowledgement is still successful. The same clientId is
      // idempotent on the server if cleanup could not be persisted across reload.
      reconciliationPending++
      try { await reviewEncryptedCareReport(item); acknowledgedInMemory.delete(item.clientId) } catch { /* retained for this session */ }
    }
  }

  const result = { terkirim, ditolak, sisa: (await pending()).length }
  return reconciliationPending ? { ...result, reconciliationPending } : result
}

export const SECURE_CARE_OUTBOX_CONTRACT =
  'Offline daily-care answers are stored only as AES-GCM ciphertext in IndexedDB with a non-extractable device CryptoKey. There is no plaintext localStorage fallback; successful server acknowledgement removes the queued ciphertext while idempotency remains clientId-based.'
