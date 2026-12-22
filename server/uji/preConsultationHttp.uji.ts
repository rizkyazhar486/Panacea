// Pre-consultation intake (stage 1) over real HTTP: clinician gate, non-PHI link,
// one submission, red flags from the patient's own words, revoke and expiry.
// Synthetic accounts and synthetic patient words only; no real patient text.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'
import {
  validateDraft, validateAnswers, isOpenForPatient, publicView, scanRedFlags, withSubmission, expiryFrom,
  looksLikePhi, LIMITS, INTAKE_PROMPTS, RED_FLAG_PHRASES, URGENT_NOTICE, type PreConsultationIntake,
} from '../src/domains/preConsultation/preConsultation.ts'

// --- pure rules ---------------------------------------------------------
const now = new Date('2026-12-21T08:00:00.000Z')
assert.equal(INTAKE_PROMPTS.length, 5, 'five prompts: reason, ideas, concerns, expectations, impact')
assert.equal(INTAKE_PROMPTS[0].id, 'reason', 'the reason for the visit comes first')
assert.ok(RED_FLAG_PHRASES.length >= 15, 'red-flag phrases present')

assert.deepEqual(validateDraft({ visitLabel: 'Poli jantung, Senin pagi' }), { ok: true, draft: { visitLabel: 'Poli jantung, Senin pagi', language: 'id' } })
assert.deepEqual(validateDraft({ visitLabel: '' }), { ok: false, error: 'invalid_visit_label' })
assert.deepEqual(validateDraft({ visitLabel: 'x'.repeat(LIMITS.noteChars + 1) }), { ok: false, error: 'invalid_visit_label' }, 'too long is refused, not cut')
assert.deepEqual(validateDraft({ visitLabel: 'Kontrol 081234567890' }), { ok: false, error: 'identifier_in_text' }, 'the visit label is screened too')
assert.deepEqual(validateDraft({ visitLabel: 'Poli umum', clinicianNote: 'NIK 3171234567890001' }), { ok: false, error: 'identifier_in_text' })

// Red flags are matched in the patient's own words, de-duplicated, first match first.
assert.deepEqual(scanRedFlags({ reason: 'Dada saya terasa ditekan dan sesak napas sejak semalam' }), ['Nyeri dada', 'Sesak napas'])
assert.deepEqual(scanRedFlags({ reason: 'Sesak napas', concerns: 'sesak nafas terus' }), ['Sesak napas'], 'one label per finding however many spellings matched')
assert.deepEqual(scanRedFlags({ reason: 'Batuk pilek tiga hari, badan pegal' }), [], 'an ordinary complaint matches nothing')
// Ordinary wording, not the list's wording: a patient writes "dada saya terasa ditekan".
assert.deepEqual(scanRedFlags({ reason: 'Dada saya terasa ditekan sekali' }), ['Nyeri dada'])
assert.deepEqual(scanRedFlags({ reason: 'Perut saya terasa ditekan' }), [], 'a stomach complaint is not chest pain')
assert.deepEqual(scanRedFlags({ reason: 'Kejangnya adik saya sudah lama sembuh' }), [], 'whole words only, so a longer word does not match')
assert.deepEqual(scanRedFlags({ reason: 'Kejang dua kali tadi malam' }), ['Kejang'])

const intake: PreConsultationIntake = {
  id: 'i1', clinicianId: 'c1', clinicianName: 'dr. Uji', visitLabel: 'Poli umum', language: 'id',
  status: 'open', createdAt: now.toISOString(), shareToken: 'tok', expiresAt: expiryFrom(now),
}
assert.equal(isOpenForPatient(intake, now), true)
assert.equal(isOpenForPatient({ ...intake, status: 'revoked' }, now), false)
assert.equal(isOpenForPatient(intake, new Date('2027-02-01T00:00:00.000Z')), false, 'expired link is dead')
assert.equal(isOpenForPatient(undefined, now), false)

// The patient's browser sees the questions and the clinic's own words, never anyone's answers.
const view = publicView(intake)
for (const k of ['id', 'clinicianId', 'shareToken', 'submission']) assert.equal(k in view, false, `public view hides ${k}`)
assert.equal(view.prompts.length, 5)

const good = { reason: 'Batuk sudah dua minggu dan tidak membaik', ideas: 'Mungkin alergi debu', concerns: 'Takut ini TB', expectations: 'Ingin tahu penyebabnya', functionalImpact: 'Susah tidur' }
const okRes = validateAnswers(intake, good, now)
assert.equal(okRes.ok, true)
if (okRes.ok) {
  assert.equal(okRes.submission.answers.reason, good.reason, 'the patient wording is preserved exactly')
  assert.equal(okRes.submission.answeredPrompts, 5)
  assert.deepEqual(okRes.submission.redFlags, [])
}
assert.deepEqual(validateAnswers(intake, { reason: '' }, now), { ok: false, status: 400, error: 'reason_required' })
assert.deepEqual(validateAnswers(intake, { reason: 'x'.repeat(LIMITS.reasonChars + 1) }, now), { ok: false, status: 400, error: 'reason_required' })
assert.deepEqual(validateAnswers(intake, { reason: 'Batuk', ideas: 'y'.repeat(LIMITS.fieldChars + 1) }, now), { ok: false, status: 400, error: 'field_too_long' })
assert.deepEqual(validateAnswers(intake, { reason: 'Batuk', barriers: Array(LIMITS.listItems + 1).fill('a') }, now), { ok: false, status: 400, error: 'invalid_list' })
assert.deepEqual(validateAnswers(intake, { reason: 'Hubungi saya di 081234567890' }, now), { ok: false, status: 400, error: 'identifier_in_text' }, 'an identifier is refused, not stored')
assert.deepEqual(validateAnswers({ ...intake, status: 'submitted' }, good, now), { ok: false, status: 409, error: 'already_submitted' })
assert.deepEqual(validateAnswers({ ...intake, status: 'revoked' }, good, now), { ok: false, status: 404, error: 'not_found_or_expired' })
assert.deepEqual(validateAnswers(undefined, good, now), { ok: false, status: 404, error: 'not_found_or_expired' })

const answered = withSubmission(intake, okRes.ok ? okRes.submission : { at: '', answers: { reason: '' }, redFlags: [], answeredPrompts: 0 })
assert.equal(answered.status, 'submitted')
assert.equal(isOpenForPatient(answered, now), false, 'an answered intake takes no second submission')
assert.equal(looksLikePhi('pasien@contoh.test'), true)
assert.equal(looksLikePhi('Batuk dua minggu'), false)

// --- real HTTP ------------------------------------------------------------
const ownerEmail = 'pc-owner@localhost.test'
const running = await startIsolatedServer('pre-consultation', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200, `login ${email}`)
    return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const doc = await login('pc-doc@localhost.test', 'dokter')
  const doc2 = await login('pc-doc2@localhost.test', 'dokter')
  const unverified = await login('pc-unverified@localhost.test', 'dokter')
  const patient = await login('pc-patient@localhost.test', 'pasien')
  for (const d of [doc, doc2]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // 1. Only a verified clinician can open or list an intake.
  assert.equal((await call('GET', '/api/pre-consultation/intakes')).status, 401)
  assert.equal((await call('GET', '/api/pre-consultation/intakes', patient.token)).status, 403)
  assert.equal((await call('GET', '/api/pre-consultation/intakes', unverified.token)).status, 403)
  assert.equal((await call('POST', '/api/pre-consultation/intakes', patient.token, { visitLabel: 'Poli umum' })).status, 403)

  // 2. An identifier in the clinic's own label is refused.
  assert.deepEqual((await call('POST', '/api/pre-consultation/intakes', doc.token, { visitLabel: 'Kontrol 081234567890' })).body, { error: 'identifier_in_text' })

  // 3. A clean intake gets a link straight away: the patient writes, so there is nothing to approve.
  const made = await call('POST', '/api/pre-consultation/intakes', doc.token, { visitLabel: 'Poli paru, Selasa', clinicianNote: 'Isi sebelum datang, agar waktu konsultasi dipakai untuk memeriksa.' })
  assert.equal(made.status, 200)
  assert.match(made.body.sharePath, /^\/#\/intake-prakonsultasi\/[A-Za-z0-9_-]{32}$/)
  const token = made.body.intake.shareToken as string
  const iid = made.body.intake.id as string

  // 4. The patient opens the link with no account and sees the questions only.
  const shared = await call('GET', `/api/pre-consultation/shared/${token}`)
  assert.equal(shared.status, 200)
  assert.equal(shared.body.prompts.length, 5)
  assert.equal(shared.body.clinicianNote, 'Isi sebelum datang, agar waktu konsultasi dipakai untuk memeriksa.')
  for (const k of ['id', 'clinicianId', 'shareToken', 'submission']) assert.equal(k in shared.body, false, `shared view hides ${k}`)
  assert.equal((await call('GET', '/api/pre-consultation/shared/not-a-real-token')).status, 404)

  // 5. The patient answers once. An identifier is refused; the second send is told it already arrived.
  assert.equal((await call('POST', `/api/pre-consultation/shared/${token}/answers`, undefined, { reason: 'Email saya pasien@contoh.test' })).status, 400)
  const sent = await call('POST', `/api/pre-consultation/shared/${token}/answers`, undefined, good)
  assert.equal(sent.status, 200)
  assert.deepEqual(sent.body.redFlags, [])
  assert.equal('urgentNotice' in sent.body, false, 'a quiet intake raises no urgent notice')
  assert.equal((await call('POST', `/api/pre-consultation/shared/${token}/answers`, undefined, good)).status, 409)
  assert.equal((await call('GET', `/api/pre-consultation/shared/${token}`)).status, 404, 'the link closes once answered')

  // 6. The clinician who opened it reads the patient's own words; another clinician sees nothing.
  const mine = await call('GET', '/api/pre-consultation/intakes', doc.token)
  assert.equal(mine.status, 200)
  const row = (mine.body.intakes as PreConsultationIntake[]).find((i) => i.id === iid)
  assert.ok(row, 'the clinician sees their own intake')
  assert.equal(row?.submission?.answers.reason, good.reason, 'read back exactly as the patient wrote it')
  assert.equal(row?.status, 'submitted')
  const theirs = await call('GET', '/api/pre-consultation/intakes', doc2.token)
  assert.equal((theirs.body.intakes as PreConsultationIntake[]).some((i) => i.id === iid), false, 'another clinician sees none of it')

  // 7. A red flag in the patient's own words tells the patient to seek care now.
  const urgent = await call('POST', '/api/pre-consultation/intakes', doc.token, { visitLabel: 'Poli jantung, Rabu' })
  const urgentTok = urgent.body.intake.shareToken as string
  const urgentSent = await call('POST', `/api/pre-consultation/shared/${urgentTok}/answers`, undefined, { reason: 'Dada terasa ditekan dan sesak napas waktu jalan' })
  assert.equal(urgentSent.status, 200)
  assert.deepEqual(urgentSent.body.redFlags, ['Nyeri dada', 'Sesak napas'])
  assert.equal(urgentSent.body.urgentNotice, URGENT_NOTICE)

  // 8. Revoke closes the link; only its own clinician may revoke.
  const third = await call('POST', '/api/pre-consultation/intakes', doc.token, { visitLabel: 'Poli umum, Kamis' })
  const thirdId = third.body.intake.id as string
  const thirdTok = third.body.intake.shareToken as string
  assert.equal((await call('POST', `/api/pre-consultation/intakes/${thirdId}/revoke`, doc2.token)).status, 404)
  assert.equal((await call('POST', `/api/pre-consultation/intakes/${thirdId}/revoke`, doc.token)).status, 200)
  assert.equal((await call('GET', `/api/pre-consultation/shared/${thirdTok}`)).status, 404)
  assert.equal((await call('POST', `/api/pre-consultation/shared/${thirdTok}/answers`, undefined, good)).status, 404)

  console.log('preConsultationHttp: clinician gate, non-PHI link, one submission, red flags, revoke and expiry OK')
} finally {
  await running.stop()
}
