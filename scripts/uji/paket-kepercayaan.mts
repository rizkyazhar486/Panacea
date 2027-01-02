// Halaman kepercayaan: status hanya dari daftar kontrol, buktinya benar-benar ada, dan yang tak dikenal tidak pernah tampak aman.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { controlsByStatus, plainControl, type Control } from '../../src/domains/trust/index.ts'

const controls = JSON.parse(readFileSync('governance/SECURITY_CONTROL_REGISTER.json', 'utf8')).controls as Control[]
const groups = controlsByStatus(controls)
assert.equal(groups.enforced.length + groups.partial.length + groups.missing.length, controls.length)
for (const c of controls) assert.notEqual(plainControl(c).id, c.name, `${c.id} belum punya kalimat sederhana`)
for (const c of controls) for (const f of [...(c.tests ?? []), ...(c.evidence ?? [])]) assert.ok(existsSync(f), `${c.id}: bukti ${f} tidak ada`)
const odd = (status: string, tests?: string[]): Control => ({ id: 'X', name: 'X', status, tests })
assert.equal(controlsByStatus([odd('pending-merge', ['a'])]).missing.length, 1)
assert.equal(controlsByStatus([odd('enforced')]).partial.length, 1, 'tanpa bukti tidak boleh tampil sebagai sudah jalan')
// Halaman lama menjual kemampuan yang tidak ada di kode server.
const page = readFileSync('src/pages/clinical/Architecture.tsx', 'utf8') + readFileSync('src/domains/trust/model/trustPack.ts', 'utf8')
for (const claim of [/federated/i, /SMART on FHIR/i, /differential privacy/i, /certified|tersertifikasi/i]) assert.doesNotMatch(page, claim)
console.log(`paket-kepercayaan: ${groups.enforced.length} jalan, ${groups.partial.length} sebagian, ${groups.missing.length} belum`)

// Serangan langsung: hanya membaca, tanpa sesi orang yang masuk, dan tidak terjawab tidak pernah dihitung aman.
import { ATTACKS, attempt, judge } from '../../src/domains/trust/index.ts'
const sent: RequestInit[] = []
const server = (status: number | null) => (async (_: unknown, init: RequestInit) => { sent.push(init); if (status === null) throw new TypeError('offline'); return new Response(null, { status }) }) as typeof fetch
for (const a of ATTACKS) {
  assert.equal((await attempt(a, '', server(a.refusedWith[0]))).verdict, 'blocked')
  assert.equal((await attempt(a, '', server(200))).verdict, 'leaked')
  for (const s of [null, 429, 500, 502]) assert.equal((await attempt(a, '', server(s))).verdict, 'unanswered', `${a.id} ${s}`)
}
assert.ok(sent.every((i) => i.method === 'GET' && i.credentials === 'omit' && !i.body))
assert.equal(judge(ATTACKS[0], 404), 'unanswered', 'alamat yang tidak ada bukan bukti penolakan')
console.log(`serangan-langsung: ${ATTACKS.length} serangan, hanya membaca, tanpa sesi`)
