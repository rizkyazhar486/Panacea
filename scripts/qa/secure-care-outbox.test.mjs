import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drainEncryptedCareOutbox, queueEncryptedCareReport, readEncryptedCareQueue, readOwnedEncryptedCareQueue, sendOrQueueEncryptedCareReport } from '../../src/lib/secureCareOutbox.ts'
import { build } from 'esbuild'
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
  assert.match(ui, /readOwnedEncryptedCareQueue/)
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
    clientId: 'client-ack-1', akun: 'patient-a',
    planId: 'plan-1',
    scheduledFor: '2026-09-30',
    authoredAt: '2026-09-30T02:00:00.000Z',
    answers: [{ questionId: 'q1', value: true }],
  }

  let sends = 0
  try {
    const result = await sendOrQueueEncryptedCareReport(item, async () => {
      sends += 1
    }, 'patient-a')

    assert.equal(sends, 1)
    assert.deepEqual(result, { status: 'terkirim' })
  } finally {
    if (originalIndexedDb) Object.defineProperty(globalThis, 'indexedDB', originalIndexedDb)
    else delete globalThis.indexedDB
  }
})

test('deterministic server rejection remains rejected and is not reclassified as local storage failure', async () => {
  const item = {
    clientId: 'client-reject-1', akun: 'patient-a',
    planId: 'plan-1',
    scheduledFor: '2026-09-30',
    authoredAt: '2026-09-30T02:00:00.000Z',
    answers: [{ questionId: 'q1', value: true }],
  }

  const result = await sendOrQueueEncryptedCareReport(item, async () => {
    throw new Error('revoked plan')
  }, 'patient-a')

  assert.deepEqual(result, { status: 'ditolak', pesan: 'Check-in could not be accepted; answers need review.' })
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
const answers = (clientId, extra = {}) => ({ clientId, akun: 'patient-a', planId: `plan-${clientId}`, scheduledFor: '2026-12-22', authoredAt: '2026-12-22T01:00:00.000Z', answers: [{ questionId: 'q1', value: true }], ...extra })
const http = (status) => async () => { throw new GalatApi(`HTTP ${status}`, status, null) }

test('an expired session or a server outage keeps the saved check-in; a refusal requires review', () => withMemoryDb(async () => {
  for (const status of [401, 429, 502, 503]) {
    assert.deepEqual(await sendOrQueueEncryptedCareReport(answers('a'), http(status), 'patient-a'), { status: 'diantre' }, `HTTP ${status} on first send`)
    assert.deepEqual(await drainEncryptedCareOutbox(http(status), 'patient-a'), { terkirim: 0, ditolak: [], sisa: 1 }, `HTTP ${status} deleted a saved check-in`)
  }
  const sent = []
  assert.deepEqual(await drainEncryptedCareOutbox(async (item) => { sent.push(item.clientId) }, 'patient-a'), { terkirim: 1, ditolak: [], sisa: 0 })
  assert.deepEqual(sent, ['a'])
  await queueEncryptedCareReport(answers('b'))
  assert.deepEqual(await drainEncryptedCareOutbox(http(403), 'patient-a'), { terkirim: 0, ditolak: ['Check-in could not be accepted; answers need review (HTTP 403).'], sisa: 0 })
  assert.equal((await readOwnedEncryptedCareQueue('patient-a'))[0].reviewRequired, true)
  let replay = 0; await drainEncryptedCareOutbox(async () => { replay++ }, 'patient-a'); assert.equal(replay, 0)
  await assert.rejects(queueEncryptedCareReport(answers('new', { planId: 'plan-b' })))
  assert.equal((await readOwnedEncryptedCareQueue('patient-a'))[0].clientId, 'b')
}))

test('a check-in saved by one account is neither sent nor deleted while another account is signed in', () => withMemoryDb(async () => {
  await queueEncryptedCareReport(answers('a', { akun: 'patient-a' }))
  await queueEncryptedCareReport(answers('b', { akun: 'patient-b' }))
  const sent = []
  const drainAs = (akun) => drainEncryptedCareOutbox(async (item) => { sent.push(item.clientId) }, akun)
  assert.deepEqual(await drainAs('patient-b'), { terkirim: 1, ditolak: [], sisa: 0 })
  assert.deepEqual(sent, ['b'])
  assert.deepEqual((await readEncryptedCareQueue()).map((item) => item.clientId), ['a'])
  assert.deepEqual(await drainAs('patient-a'), { terkirim: 1, ditolak: [], sisa: 0 })
  assert.match(ui, /readOwnedEncryptedCareQueue\(accountId\)/, 'UI must read only its verified account scope')
  assert.match(ui, /drainEncryptedCareOutbox\(kirimDalamSesi\(accountId, kirimSatu\), accountId\)/)
  assert.match(ui, /sendOrQueueEncryptedCareReport\(b, kirimDalamSesi\(accountId, kirimSatu\), accountId\)/)
  assert.match(ui, /removeEventListener\('online', on\)[\s\S]{0,160}\}, \[accountId\]\)/, 'the online listener keeps the previous account')
}))

test('switching accounts while a saved check-in is being sent neither sends nor deletes the rest under the new account', () => withMemoryDb(async () => {
  // The real api.ts and outbox in one bundle; only fetch is fake. The server refuses a report for another patient's plan.
  const { outputFiles } = await build({
    stdin: { contents: "export { api, kirimDalamSesi, setAuthToken } from './src/lib/api.ts'; export { drainEncryptedCareOutbox, queueEncryptedCareReport, readEncryptedCareQueue } from './src/lib/secureCareOutbox.ts'", resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent', define: { 'import.meta.env': '{"VITE_API_URL":"https://api.example.test"}' },
  })
  const app = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
  const saved = new Map()
  const names = ['localStorage', 'fetch']
  const before = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  const define = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
  define('localStorage', { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)), removeItem: (k) => saved.delete(k) })
  const signIn = (id) => { app.setAuthToken(`token-${id}`); saved.set('panaceamed.session.v1', JSON.stringify({ account: { id } })) }
  const arrived = []
  let duringSend = () => {}
  define('fetch', async (_url, init) => {
    if (_url.endsWith('/api/auth/me')) {
      const id = init.headers.authorization?.replace('Bearer token-','')
      return Response.json({ user: { id, email: `${id}@example.test`, name: 'Synthetic', role: 'pasien' } })
    }
    arrived.push(init.headers.authorization)
    duringSend()
    const own = init.headers.authorization === 'Bearer token-patient-a'
    return new Response(JSON.stringify(own ? { ok: true } : { error: 'plan_not_found' }), { status: own ? 200 : 404, headers: { 'content-type': 'application/json' } })
  })
  const drainA = () => app.drainEncryptedCareOutbox(app.kirimDalamSesi('patient-a', (b) => app.api.submitCareReport(b.planId, b.scheduledFor, b.answers, { clientId: b.clientId, authoredAt: b.authoredAt })), 'patient-a')
  const waiting = async () => (await app.readEncryptedCareQueue()).map((b) => b.clientId).sort()
  try {
    for (const id of ['one', 'two']) await app.queueEncryptedCareReport(answers(id, { akun: 'patient-a' }))
    signIn('patient-a')
    duringSend = () => signIn('patient-b')
    assert.deepEqual(await drainA(), { terkirim: 0, ditolak: [], sisa: 2 })
    // The old account's 'online' listener firing after the switch.
    assert.deepEqual(await drainA(), { terkirim: 0, ditolak: [], sisa: 2 })
    assert.deepEqual(arrived, ['Bearer token-patient-a'], 'sent under another account')
    assert.deepEqual(await waiting(), ['one', 'two'], 'an answer was deleted')
    // Pair: the same drain without a switch delivers both.
    duringSend = () => {}
    signIn('patient-a')
    assert.deepEqual(await drainA(), { terkirim: 2, ditolak: [], sisa: 0 })
    assert.deepEqual(new Set(arrived), new Set(['Bearer token-patient-a']))
  } finally {
    names.forEach((name, i) => { if (before[i]) Object.defineProperty(globalThis, name, before[i]); else delete globalThis[name] })
  }
}))

test('care replay without an explicit verified account leaves all encrypted records untouched', () => withMemoryDb(async () => {
  await queueEncryptedCareReport(answers('owned', { akun: 'patient-a' }))
  await queueEncryptedCareReport(answers('legacy', { akun: undefined }))
  let sends = 0
  const result = await drainEncryptedCareOutbox(async () => { sends++ })
  assert.equal(sends, 0)
  assert.deepEqual(result, { terkirim: 0, ditolak: [], sisa: 0 })
  assert.deepEqual((await readEncryptedCareQueue()).map(item => item.clientId).sort(), ['legacy','owned'])
}))


test('legacy and local-session check-ins remain quarantined even when a verified account drains', () => withMemoryDb(async () => {
  for (const item of [answers('mine'), answers('another', { akun: 'patient-b' }), answers('unowned', { akun: undefined }), answers('local', { akun: 'local:patient@example.test' })]) await queueEncryptedCareReport(item)
  assert.deepEqual((await readOwnedEncryptedCareQueue('patient-a')).map(item => item.clientId), ['mine'])
  assert.deepEqual(await readOwnedEncryptedCareQueue('local:patient@example.test'), [])
  const sent = []
  assert.deepEqual(await drainEncryptedCareOutbox(async item => { sent.push(item.clientId) }, 'patient-a'), { terkirim: 1, ditolak: [], sisa: 0 })
  assert.deepEqual(sent, ['mine'])
  assert.deepEqual((await readEncryptedCareQueue()).map(item => item.clientId).sort(), ['another','local','unowned'])
  assert.equal((await sendOrQueueEncryptedCareReport(answers('unowned', { akun: undefined }), async item => { sent.push(item.clientId) }, 'patient-a')).status, 'ditolak')
  assert.deepEqual(sent, ['mine'])
}))

test('check-in UI is remounted on account change and shown only after server principal matches', () => {
  assert.match(ui, /<CekHarianVerified key=\{account.id\} accountId=\{account.id\}/)
  assert.match(ui, /api.me\(\)\.then\(serverAccount =>/)
  assert.match(ui, /current && own === sequence/); assert.match(ui, /serverAccount.id === accountId/)
  assert.match(ui, /verification === 'verified'\) return <CekHarianAccount key=\{accountId\}/)
  assert.match(ui, /window.addEventListener\('online', onOnline\)/)
  assert.match(ui, /if \(!verifiedNow\) verify\(\)/)
  assert.match(ui, /window.addEventListener\(AUTH_SESSION_CHANGED, onAuth\)/)
  assert.doesNotMatch(ui, /idAkunLokal|!b\.akun/)
  assert.match(ui, /if \(!stillCurrent\(\)\) return/)
})


test('a conflicting encrypted slot preserves its original owner and legacy data', () => withMemoryDb(async () => {
  await queueEncryptedCareReport(answers('legacy-slot', { akun: undefined, planId: 'shared-plan' }))
  await assert.rejects(queueEncryptedCareReport(answers('verified-slot', { akun: 'patient-a', planId: 'shared-plan' })))
  assert.equal((await readEncryptedCareQueue())[0].clientId, 'legacy-slot')
  await queueEncryptedCareReport(answers('a-slot', { akun: 'patient-a', planId: 'another-plan' }))
  await assert.rejects(queueEncryptedCareReport(answers('b-slot', { akun: 'patient-b', planId: 'another-plan' })))
  assert.deepEqual((await readOwnedEncryptedCareQueue('patient-a')).map(item => item.clientId), ['a-slot'])
  assert.deepEqual(await readOwnedEncryptedCareQueue('patient-b'), [])
}))
