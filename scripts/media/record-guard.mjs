// Stops the tutorial recorder before it does anything, unless the app, the API and the accounts are disposable local ones.
// The recorder signs in, creates a patient and verifies a doctor, so it must never reach a shared or live server.
import { pathToFileURL } from 'node:url'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export function assertLocalUrl(name, value) {
  let url
  try { url = new URL(value) } catch { throw new Error(`${name} is not a valid address`) }
  if (url.protocol !== 'http:') throw new Error(`${name} must use plain http on this computer`)
  if (url.username || url.password) throw new Error(`${name} must not contain a user name or password`)
  if (!LOOPBACK.has(url.hostname)) throw new Error(`${name} must point to this computer, not to ${url.hostname}`)
  if (!url.port) throw new Error(`${name} must name its port`)
  return url
}

export function assertRecordingTargets({ api, app, owner }) {
  assertLocalUrl('QA_API', api)
  assertLocalUrl('QA_URL', app)
  if (!/^[a-z0-9._-]+@example\.com$/i.test(owner ?? '')) throw new Error('QA_OWNER must be a made-up example.com address')
}

// What the server says about itself: a disposable server has no outside service connected and no database.
export function assertDisposableServer(health) {
  if (!health || typeof health.features !== 'object' || health.features === null) throw new Error('The local server did not describe its features')
  const silent = ['payments', 'ai', 'email', 'otpEmail'].filter((name) => !(name in health.features))
  if (silent.length) throw new Error(`The local server does not say whether these are connected: ${silent.join(', ')}`)
  const live = Object.entries(health.features).filter(([, on]) => on !== false).map(([name]) => name)
  if (live.length) throw new Error(`The local server is connected to real services: ${live.join(', ')}`)
  if (health.penyimpanan !== 'berkas') throw new Error('The local server must keep its data in a temporary file, not in a database')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assertRecordingTargets({ api: process.env.QA_API || 'http://127.0.0.1:18790', app: process.env.QA_URL || 'http://localhost:5190/', owner: process.env.QA_OWNER || 'owner-video@example.com' })
  } catch (e) { console.error(`Recording refused: ${e.message}`); process.exit(2) }
}
