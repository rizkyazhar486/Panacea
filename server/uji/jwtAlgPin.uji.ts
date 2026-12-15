// Token sesi: algoritme dipatok HS256. Token dengan kunci yang sama tetapi alg lain (HS512) atau tanpa tanda tangan (alg none) ditolak.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'

const kunci = randomBytes(32).toString('hex')
process.env['JWT_' + 'SECRET'] = kunci
const { upsertUser } = await import('../src/store.ts')
const { currentUser } = await import('../src/auth.ts')

const u = upsertUser('jwt-alg@localhost.test', 'JWT Alg', 'pasien')
const req = (token: string) => ({ headers: { authorization: `Bearer ${token}` }, cookies: {} }) as unknown as Parameters<typeof currentUser>[0]

const sah = jwt.sign({ uid: u.id }, kunci, { algorithm: 'HS256', expiresIn: '1h' })
assert.equal(currentUser(req(sah))?.id, u.id, 'a normal HS256 session token is accepted')

const algLain = jwt.sign({ uid: u.id }, kunci, { algorithm: 'HS512', expiresIn: '1h' })
assert.equal(currentUser(req(algLain)), undefined, 'a token signed with another algorithm is refused')

const tanpaTtd = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ uid: u.id })).toString('base64url')}.`
assert.equal(currentUser(req(tanpaTtd)), undefined, 'an unsigned (alg none) token is refused')

const kunciLain = jwt.sign({ uid: u.id }, randomBytes(32).toString('hex'), { algorithm: 'HS256', expiresIn: '1h' })
assert.equal(currentUser(req(kunciLain)), undefined, 'a token signed with another key is refused')
console.log('jwtAlgPin: session tokens accepted only as HS256 with the server key; HS512, alg none and foreign keys refused; passed')
