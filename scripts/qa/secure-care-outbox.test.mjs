import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drainEncryptedCareOutbox, queueEncryptedCareReport, readEncryptedCareQueue, sendOrQueueEncryptedCareReport } from '../../src/lib/secureCareOutbox.ts'
import { GalatApi } from '../../src/lib/galatApi.ts'

const secure = readFileSync(new URL('../../src/lib/secureCareOutbox.ts', import.meta.url), 'utf8')
const ui = readFileSync(new URL('../../src/components/clinical/CekHarian.tsx', import.meta.url), 'utf8')

test('offline clinical answers use authenticated encryption and a non-extractable key', () => {
  assert.match(secure, /AES-GCM/)
  assert.match(secure, /length: 256/)
  assert.match(secure, /false, \/\/ non-extractable/)
  assert.match(secure, /getRandomValues\(new Uint8Array\(12\)\)/)
  assert.match(secure, /additionalData/)
  assert.match(secure, /SHA-256/)
  assert.match(secure, /IndexedDB ciphertext/)
})

test('first-use encryption key installation is insert-only and reuses the winning key', () => {
  const start = secure.indexOf('async function encryptionKey')
  const end = secure.indexOf('function b64', start)
  const keyInit = secure.slice(start, end)

  assert.ok(start >= 0 && end > start)
  assert.match(keyInit, /storedEncryptionKey\(db\)/)
  assert.match(keyInit, /\.add\(candidate, KEY_ID\)/)
  assert.doesNotMatch(keyInit, /\.put\([^\n]*KEY_ID/)
  assert.match(keyInit, /const winner = await storedEncryptionKey\(db\)/)
  assert.match(keyInit, /if \(winner\) return winner/)
  assert.match(keyInit, /throw error/)
})

test('production daily check-in has no plaintext queue fallback', () => {
  assert.match(ui, /sendOrQueueEncryptedCareReport/)
  assert.match(ui, /drainEncryptedCareOutbox/)
  assert.match(ui, /readEncryptedCareQueue/)
  assert.match(ui, /migrateLegacyPlaintextCareQueue/)
  assert.doesNotMatch(ui, /bacaAntrean\(localStorage\)/)
  assert.doesNotMatch(ui, /kirimAtauAntre\(localStorage/)
  assert.doesNotMatch(ui, /kurasAntrean\(localStorage/)
  assert.match(ui, /never saved as plaintext/)
})

test('legacy plaintext is removed only after encrypted migration succeeds', () => {
  const migrationStart = secure.indexOf('export async function migrateLegacyPlaintextCareQueue')
  const migrationEnd = secure.indexOf('export async function queueEncryptedCareReport', migrationStart)
  const migration = secure.slice(migrationStart, migrationEnd)
  assert.ok(migrationStart >= 0 && migrationEnd > migrationStart)
  assert.match(migration, /for \(const item of items\) await queueEncryptedCareReport\(item\)/)
  const encryptIndex = migration.indexOf('for (const item of items) await queueEncryptedCareReport(item)')
  const removeIndex = migration.lastIndexOf('storage.removeItem(KUNCI_ANTREAN)')
  assert.ok(removeIndex > encryptIndex, 'legacy plaintext must not be deleted before all encrypted writes complete')
  assert.match(migration, /secureCareOutboxSupported\(\)/)
})

test('network failure without secure storage fails closed', () => {
  assert.match(secure, /Offline and secure encrypted storage is unavailable/)
  assert.match(secure, /Your answers were not stored/)
  assert.doesNotMatch(secure, /setItem\(KUNCI_ANTREAN/)
})

test('successful replay keeps idempotency receipt and removes ciphertext', () => {
  assert.match(secure, /putReceipt\(db, item\.clientId\)/)
  assert.match(secure, /removeEncryptedCareReport\(item, true\)/)
  assert.match(secure, /idempotency remains clientId-based/)
})


test('successful replay does not become a server rejection when receipt persistence fails', () => {
  const start = secure.indexOf('async function removeEncryptedCareReport')
  const end = secure.indexOf('export async function encryptedCareOutboxCount', start)
  const cleanup = secure.slice(start, end)

  assert.ok(start >= 0 && end > start)
  assert.match(cleanup, /if \(acknowledged\) \{/)
  assert.match(cleanup, /try \{ await putReceipt\(db, item\.clientId\) \} catch \{/)
  assert.doesNotMatch(cleanup, /if \(acknowledged\) await putReceipt\(db, item\.clientId\)/)
})


test('confirmed server acknowledgement stays successful when local receipt persistence fails', async () => {
  const originalIndexedDb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open() {
        throw new Error('local receipt store unavailable')
      },
    },
  })

  const item = {
    clientId: 'client-ack-1',
    planId: 'plan-1',
    scheduledFor: '2026-09-30',
    authoredAt: '2026-09-30T02:00:00.000Z',
    answers: [{ questionId: 'q1', value: true }],
  }

  let sends = 0
  try {
    const result = await sendOrQueueEncryptedCareReport(item, async () => {
      sends += 1
    })

    assert.equal(sends, 1)
    assert.deepEqual(result, { status: 'terkirim' })
  } finally {
    if (originalIndexedDb) Object.defineProperty(globalThis, 'indexedDB', originalIndexedDb)
    else delete globalThis.indexedDB
  }
})

test('deterministic server rejection remains rejected and is not reclassified as local storage failure', async () => {
  const item = {
    clientId: 'client-reject-1',
    planId: 'plan-1',
    scheduledFor: '2026-09-30',
    authoredAt: '2026-09-30T02:00:00.000Z',
    answers: [{ questionId: 'q1', value: true }],
  }

  const result = await sendOrQueueEncryptedCareReport(item, async () => {
    throw new Error('revoked plan')
  })

  assert.deepEqual(result, { status: 'ditolak', pesan: 'revoked plan' })
})

/** Just enough IndexedDB for the outbox: real AES-GCM and the real queue code run on top of it. */
function memoryIndexedDb() {
  const stores = new Map()
  const request = (run) => { const r = {}; queueMicrotask(() => { try { r.result = run(); r.onsuccess?.() } catch (e) { r.error = e; r.onerror?.() } }); return r }
  const db = {
    objectStoreNames: { contains: (name) => stores.has(name) },
    createObjectStore: (name, options) => { stores.set(name, { keyPath: options?.keyPath, rows: new Map() }) },
    transaction: () => {
      const tx = { objectStore: (name) => {
        const { keyPath, rows } = stores.get(name)
        const write = (value, key) => { rows.set(keyPath ? value[keyPath] : key, value) }
        return {
          get: (key) => request(() => rows.get(key)), getAll: () => request(() => [...rows.values()]), count: () => request(() => rows.size),
          put: (value, key) => request(() => write(value, key)), delete: (key) => request(() => { rows.delete(key) }),
          add: (value, key) => request(() => { if (rows.has(key)) throw new Error('ConstraintError'); write(value, key) }),
        }
      } }
      setImmediate(() => tx.oncomplete?.())
      return tx
    },
    close() {},
  }
  let created = false
  return { open: () => { const r = { result: db }; queueMicrotask(() => { if (!created) { created = true; r.onupgradeneeded?.() } r.onsuccess?.() }); return r } }
}

async function withMemoryDb(run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: memoryIndexedDb() })
  try { await run() } finally {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original)
    else delete globalThis.indexedDB
  }
}
const answers = (clientId, extra = {}) => ({ clientId, planId: `plan-${clientId}`, scheduledFor: '2026-12-22', authoredAt: '2026-12-22T01:00:00.000Z', answers: [{ questionId: 'q1', value: true }], ...extra })
const http = (status) => async () => { throw new GalatApi(`HTTP ${status}`, status, null) }

test('an expired session or a server outage keeps the saved check-in; a refusal removes it', () => withMemoryDb(async () => {
  for (const status of [401, 429, 502, 503]) {
    assert.deepEqual(await sendOrQueueEncryptedCareReport(answers('a'), http(status)), { status: 'diantre' }, `HTTP ${status} on first send`)
    assert.deepEqual(await drainEncryptedCareOutbox(http(status)), { terkirim: 0, ditolak: [], sisa: 1 }, `HTTP ${status} deleted a saved check-in`)
  }
  const sent = []
  assert.deepEqual(await drainEncryptedCareOutbox(async (item) => { sent.push(item.clientId) }), { terkirim: 1, ditolak: [], sisa: 0 })
  assert.deepEqual(sent, ['a'])
  await queueEncryptedCareReport(answers('b'))
  assert.deepEqual(await drainEncryptedCareOutbox(http(403)), { terkirim: 0, ditolak: ['HTTP 403'], sisa: 0 })
}))

test('a check-in saved by one account is neither sent nor deleted while another account is signed in', () => withMemoryDb(async () => {
  await queueEncryptedCareReport(answers('a', { akun: 'patient-a' }))
  await queueEncryptedCareReport(answers('b', { akun: 'patient-b' }))
  const sent = []
  const drainAs = (akun) => drainEncryptedCareOutbox(async (item) => { sent.push(item.clientId) }, (item) => item.akun === akun)
  assert.deepEqual(await drainAs('patient-b'), { terkirim: 1, ditolak: [], sisa: 1 })
  assert.deepEqual(sent, ['b'])
  assert.deepEqual((await readEncryptedCareQueue()).map((item) => item.clientId), ['a'])
  assert.deepEqual(await drainAs('patient-a'), { terkirim: 1, ditolak: [], sisa: 0 })
  assert.match(ui, /readEncryptedCareQueue\(\)\)\.filter\(milikku\)/, 'another account\'s waiting check-in is counted on screen')
  assert.match(ui, /drainEncryptedCareOutbox\(kirimSatu, milikku\)/)
}))
