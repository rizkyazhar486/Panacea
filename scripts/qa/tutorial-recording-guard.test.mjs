import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { assertDisposableServer, assertLocalUrl, assertRecordingTargets } from '../media/record-guard.mjs'

// These tests start no server and no browser, and make no request.
const LOCAL = { api: 'http://127.0.0.1:18790', app: 'http://localhost:5190/', owner: 'owner-video@example.com' }
const OFF = { google: false, payments: false, ai: false, push: false, email: false, payout: false, otpEmail: false }

test('the local defaults are accepted', () => {
  assertRecordingTargets(LOCAL)
  assertDisposableServer({ penyimpanan: 'berkas', features: OFF })
})

test('every address that is not plainly this computer is refused', () => {
  for (const bad of ['https://panaceamed.id/', 'http://panaceamed.id:80/', 'https://localhost:5190/', 'http://0.0.0.0:5190/', 'http://192.168.1.10:5190/',
    'http://localhost.example.com:5190/', 'http://localhost:5190@remote.test/', 'http://user:secret@localhost:5190/', 'http://localhost/', 'file:///etc/hosts', 'localhost:5190', '', undefined]) {
    assert.throws(() => assertLocalUrl('QA_URL', bad), Error, `accepted ${bad}`)
    assert.throws(() => assertRecordingTargets({ ...LOCAL, api: bad }), Error, `accepted API ${bad}`)
    assert.throws(() => assertRecordingTargets({ ...LOCAL, app: bad }), Error, `accepted app ${bad}`)
  }
})

test('a real looking owner address is refused', () => {
  for (const bad of ['owner@example.org', 'owner@example.net', 'owner@example.com.test', '@example.com', 'not an address', '', undefined]) {
    assert.throws(() => assertRecordingTargets({ ...LOCAL, owner: bad }), Error, `accepted ${bad}`)
  }
})

test('a server with a real service, a database or an unclear answer is refused', () => {
  for (const name of Object.keys(OFF)) assert.throws(() => assertDisposableServer({ penyimpanan: 'berkas', features: { ...OFF, [name]: true } }), new RegExp(name))
  assert.throws(() => assertDisposableServer({ penyimpanan: 'berkas', features: { ...OFF, baru: 'ya' } }), /baru/)
  assert.throws(() => assertDisposableServer({ penyimpanan: 'mongo', features: OFF }), /database/)
  for (const bad of [null, undefined, {}, { features: null }, { features: OFF }, { penyimpanan: 'berkas', features: {} }]) assert.throws(() => assertDisposableServer(bad))
})

test('the recorder itself stops at the guard, before it loads a browser or sends anything', () => {
  const script = fileURLToPath(new URL('../media/record-tutorial.mjs', import.meta.url))
  const run = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 20000, env: { PATH: process.env.PATH, QA_API: 'https://panaceamed.id', OUT: '/nonexistent/tutorial', PLAYWRIGHT_MODULE: 'data:text/javascript,throw new Error("browser loaded")' } })
  assert.notEqual(run.status, 0)
  assert.match(run.stderr, /QA_API must use plain http on this computer/)
  assert.doesNotMatch(run.stderr, /browser loaded/)
  const source = readFileSync(script, 'utf8')
  assert.ok(source.indexOf('assertDisposableServer((') > 0 && source.indexOf('assertDisposableServer((') < source.indexOf("'/api/auth/dev-login'"))
})

test('the local start script runs the guard first and gives the server an empty environment', () => {
  const sh = readFileSync(new URL('../media/record-local.sh', import.meta.url), 'utf8')
  assert.ok(sh.indexOf('node scripts/media/record-guard.mjs') > 0 && sh.indexOf('node scripts/media/record-guard.mjs') < sh.indexOf('vite build'))
  assert.match(sh, /exec env -i [^\n]*DOTENV_CONFIG_PATH=\/dev\/null/)
})
