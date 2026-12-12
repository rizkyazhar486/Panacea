// Atestasi klinis berkredensial (HUMAN_VERIFICATION_OPTIONAL §6): setiap aturan punya kasus positif dan pasangan negatif yang berbeda satu hal.
import assert from 'node:assert/strict'
import { createAttestation, gateFor, maskCredential } from '../src/modules/humanReview/domain/attestation.js'
import type { AttestationInput } from '../src/modules/humanReview/domain/attestation.js'
import { withdrawReview } from '../src/modules/humanReview/domain/review.js'
import type { Author, HumanReviewEntry } from '../src/modules/humanReview/domain/review.js'

const FAKE_PHONE = '08' + '1'.repeat(10)
const AT = '2026-12-12T10:00:00.000Z', LATER = '2026-12-13T10:00:00.000Z'
const SHA = 'dcd478e16aa', OTHER_SHA = 'cbcd4d393bb'
const signer: Author = { kind: 'human', userId: 'u-apt' }
const base: AttestationInput = {
  featureId: 'CDS-ABX-RENAL', version: SHA, decision: 'approve', termsAccepted: true,
  reviewer: { name: 'Test Pharmacist', role: 'Clinical pharmacist' },
  credential: { type: 'STR', number: 'STR-0000-TEST-1234', issuer: '' },
  checklist: [{ item: 'Doses match the cited label tables', checked: true }, { item: 'Fail-closed rows reviewed', checked: true }],
  transcript: 'I compared every renal band with the cited FDA labels and agree with the fail-closed rows.',
}
const ok = <T>(r: { ok: boolean }) => { assert.ok(r.ok, `expected ok, got ${JSON.stringify(r)}`); return (r as { value: T }).value }
const no = (r: { ok: boolean }, reason: string, msg?: string) => assert.deepEqual(r, { ok: false, reason }, msg ?? reason)
const mk = (over: Partial<AttestationInput> = {}, a: Author = signer, at = AT, id = 'a1') => createAttestation({ ...base, ...over }, a, at, id)

// positif: catatan lengkap, kredensial ditandai dinyatakan-sendiri
const rec = ok<any>(mk())
assert.equal(rec.type, 'attestation'); assert.equal(rec.credential.status, 'self-declared'); assert.equal(rec.authorUserId, 'u-apt')

// AI tidak pernah boleh menandatangani; anonim tidak bisa membuka fitur
no(mk({}, { kind: 'ai-service', marker: 'agent-header' }), 'ai-author-forbidden')
no(mk({}, { kind: 'human' }), 'sign-in-required')
for (const v of [false, undefined, 'true', 1]) no(mk({ termsAccepted: v as never }), 'terms-not-accepted', `terms=${String(v)}`)
no(mk({ featureId: 'cds-abx' }), 'invalid-feature'); no(mk({ version: 'main' }), 'invalid-version')
for (const d of ['approved', 'defer', '', null]) no(mk({ decision: d }), 'invalid-decision', `decision=${String(d)}`)
ok(mk({ decision: 'reject' }))
// nama dan peran wajib (tidak ada atestasi anonim)
no(mk({ reviewer: { name: 'X', role: '' } }), 'attribution-incomplete'); no(mk({ reviewer: { name: '', role: 'Pharmacist' } }), 'attribution-incomplete')
// kredensial wajib dan berbentuk wajar; OTHER butuh penerbit
no(mk({ credential: { type: 'NONE', number: 'STR-1', issuer: '' } }), 'invalid-credential')
no(mk({ credential: { type: 'STR', number: '', issuer: '' } }), 'invalid-credential')
no(mk({ credential: { type: 'STR', number: 'a<script>', issuer: '' } }), 'invalid-credential')
no(mk({ credential: { type: 'OTHER', number: 'BOARD-123', issuer: '' } }), 'invalid-credential')
ok(mk({ credential: { type: 'OTHER', number: 'BOARD-123', issuer: 'Medical board' } }))
// STR 16 digit adalah milik penanda tangan, bukan NIK pasien: tidak ditolak
ok(mk({ credential: { type: 'STR', number: '1'.repeat(16), issuer: '' } }))
// daftar periksa: wajib, boolean asli, dan approve butuh semua tercentang
no(mk({ checklist: [] }), 'invalid-checklist'); no(mk({ checklist: [{ item: 'a', checked: 'true' }] }), 'invalid-checklist')
no(mk({ checklist: [{ item: 'a', checked: true }, { item: 'b', checked: false }] }), 'checklist-incomplete')
ok(mk({ decision: 'reject', checklist: [{ item: 'a', checked: true }, { item: 'b', checked: false }] }))
// transkrip: alasan tertulis wajib
no(mk({ transcript: 'ok' }), 'invalid-transcript'); no(mk({ transcript: 'x'.repeat(4001) }), 'invalid-transcript')
// data pasien ditolak di teks bebas
no(mk({ transcript: `Patient called from ${FAKE_PHONE} about the dose change` }), 'possible-patient-data')

// gerbang: terkunci tanpa atestasi; terbuka hanya untuk versi yang ditandatangani
const a1 = rec as HumanReviewEntry
assert.deepEqual(gateFor([], 'CDS-ABX-RENAL', SHA).status, 'locked')
assert.equal((gateFor([], 'CDS-ABX-RENAL', SHA) as any).reason, 'no-attestation')
const open = gateFor([a1], 'CDS-ABX-RENAL', SHA)
assert.equal(open.status, 'unlocked'); assert.ok(!open.text.includes('STR-0000-TEST-1234'), 'credential masked in gate text')
// versi berubah → terkunci (usang); fitur lain → tidak terpengaruh
assert.equal((gateFor([a1], 'CDS-ABX-RENAL', OTHER_SHA) as any).reason, 'stale')
assert.equal((gateFor([a1], 'CDS-OTHER-FEATURE', SHA) as any).reason, 'no-attestation')
// penolakan terbaru mengunci kembali
const rej = ok<any>(mk({ decision: 'reject' }, { kind: 'human', userId: 'u-2' }, LATER, 'a2')) as HumanReviewEntry
assert.equal((gateFor([a1, rej], 'CDS-ABX-RENAL', SHA) as any).reason, 'rejected')
// penarikan oleh penanda tangan yang sama mengunci kembali; orang lain tidak bisa menarik
const w = ok<any>(withdrawReview('a1', signer, [a1], LATER, 'w1')) as HumanReviewEntry
assert.equal(gateFor([a1, w], 'CDS-ABX-RENAL', SHA).status, 'locked')
no(withdrawReview('a1', { kind: 'human', userId: 'someone-else' }, [a1], LATER, 'w2'), 'not-author')
no(withdrawReview('a1', { kind: 'ai-service', marker: 'mcp-token' }, [a1], LATER, 'w3'), 'ai-author-forbidden')

assert.equal(maskCredential('STR-0000-TEST-1234'), '••••••••1234'); assert.equal(maskCredential('abc'), '••••')
console.log('clinicalAttestation.uji: ok')
