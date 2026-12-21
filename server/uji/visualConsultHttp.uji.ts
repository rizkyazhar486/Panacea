// Visual Consultation over real HTTP for every organ system: MD gate, non-PHI share link, teach-back, revoke/expiry, ownership.
// Synthetic accounts and synthetic education text only.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startIsolatedServer } from './support/isolatedServer.ts'
import { publicView, approveSession, isShareable, looksLikePhi, validateAnswers, validateDraft, LIMITS, ORGAN_CATALOG, type VisualConsultSession } from '../src/domains/visualConsult/visualConsult.ts'

// --- pure rules ---------------------------------------------------------
const good = { organKey: 'heart', condition: 'Gagal jantung', summary: 'Teks edukasi sintetis untuk uji.', medications: [{ name: 'Obat A', mechanism: 'Mekanisme sintetis' }], procedures: ['Ekokardiografi'] }
assert.equal(validateDraft(good).ok, true)
// Whole body, not one system: every organ on the twin's organ map is accepted, and nothing else.
const petaSrc = readFileSync(fileURLToPath(new URL('../../src/lib/organClinical.ts', import.meta.url)), 'utf8')
const petaBlock = petaSrc.slice(petaSrc.indexOf('const PETA'), petaSrc.indexOf('\n}\n', petaSrc.indexOf('const PETA')))
const petaKeys = [...petaBlock.matchAll(/^  '?([a-z-]+)'?: \{/gm)].map((m) => m[1]).filter((k) => k !== 'external-ear')
assert.ok(petaKeys.length >= 20, 'organ map parsed')
assert.deepEqual([...ORGAN_CATALOG.map((o) => o.organKey)].sort(), [...petaKeys].sort(), 'catalog covers every organ on the twin (external ear folds into ear)')
assert.ok(new Set(ORGAN_CATALOG.map((o) => o.system)).size >= 9, 'spans every organ system')
{
  // Whole body: every SKDI organ system with a body part, including skin, musculoskeletal and female reproductive organs.
  const systems = new Set(ORGAN_CATALOG.map((o) => o.system))
  for (const s of ['Kardiovaskular', 'Respirasi', 'Gastrointestinal & Hepatobilier', 'Ginjal & Saluran Kemih', 'Reproduksi & Obstetri', 'Endokrin & Metabolik', 'Hematologi & Imunologi', 'Saraf (Neurologi)', 'Indera', 'Muskuloskeletal', 'Integumen']) {
    assert.ok(systems.has(s), `organ system ${s} covered`)
  }
  for (const k of ['skin', 'skeleton', 'joints', 'muscles', 'blood-vessels', 'uterus', 'ovary']) {
    assert.ok(ORGAN_CATALOG.some((o) => o.organKey === k), `${k} in catalog`)
  }
  assert.equal(new Set(ORGAN_CATALOG.map((o) => o.organKey)).size, ORGAN_CATALOG.length, 'no duplicate organ keys')
}
for (const o of ORGAN_CATALOG) assert.equal(validateDraft({ ...good, organKey: o.organKey, condition: 'Kondisi sintetis' }).ok, true, `organ ${o.organKey} accepted`)
assert.deepEqual(validateDraft({ ...good, organKey: 'spleen-x' }), { ok: false, error: 'unknown_organ' })
assert.deepEqual(validateDraft({ ...good, condition: '' }), { ok: false, error: 'invalid_condition' })
assert.deepEqual(validateDraft({ ...good, condition: 'a\nb' }), { ok: false, error: 'invalid_condition' })
assert.deepEqual(validateDraft({ ...good, condition: 'Kontrol pak 081234567890' }), { ok: false, error: 'identifier_in_text' }, 'condition field is screened too')
assert.deepEqual(validateDraft({ ...good, summary: '' }), { ok: false, error: 'invalid_summary' })
assert.deepEqual(validateDraft({ ...good, summary: 'x'.repeat(LIMITS.summaryChars + 1) }), { ok: false, error: 'invalid_summary' }, 'too long is refused, not cut')
assert.deepEqual(validateDraft({ ...good, medications: [{ name: 'Obat A' }] }), { ok: false, error: 'invalid_medications' })
assert.deepEqual(validateDraft({ ...good, procedures: [42] }), { ok: false, error: 'invalid_procedures' })
for (const leak of ['hubungi budi@contoh.test', 'telepon 0812 3456 7890', 'NIK 3171234567890001', 'WA +6281234567890']) {
  assert.equal(looksLikePhi(leak), true, `identifier detected: ${leak}`)
  assert.deepEqual(validateDraft({ ...good, summary: `Edukasi. ${leak}` }), { ok: false, error: 'identifier_in_text' })
}
assert.equal(looksLikePhi('Tekanan darah target di bawah 130/80 mmHg, minum obat 2 kali sehari.'), false, 'ordinary clinical numbers are not identifiers')
const now = new Date('2027-01-10T00:00:00.000Z')
const base: VisualConsultSession = { id: 's1', clinicianId: 'd1', clinicianName: 'dr. Uji', organKey: 'heart', condition: 'Gagal jantung', language: 'id', summary: 'x', medications: [], procedures: [], status: 'draft', createdAt: now.toISOString(), responses: [] }
assert.deepEqual(approveSession(base, 'd2', now, 't'), { ok: false, status: 403, error: 'not_your_session' })
const appr = approveSession(base, 'd1', now, 'tok')
assert.ok(appr.ok); assert.equal(appr.session.expiresAt, '2027-02-09T00:00:00.000Z')
assert.deepEqual(approveSession(appr.session, 'd1', now, 't2'), { ok: false, status: 409, error: 'not_a_draft' }, 'approved is frozen')
assert.equal(isShareable(base, now), false, 'draft is never shareable')
assert.equal(isShareable(appr.session, now), true)
assert.equal(isShareable(appr.session, new Date('2027-02-10T00:00:00.000Z')), false, 'expired link is dead')
assert.equal(isShareable({ ...appr.session, status: 'revoked' }, now), false)
const ans = { answers: [{ promptId: 'problem', text: 'a' }, { promptId: 'medicine', text: 'b' }, { promptId: 'safety', text: 'c' }] }
assert.equal(validateAnswers(ans, 0, now).ok, true)
const contactAnswer = { answers: ans.answers.map((answer, i) => i === 1 ? { ...answer, text: 'uji@example.test' } : answer) }
assert.deepEqual(validateAnswers(contactAnswer, 0, now), { ok: false, status: 400, error: 'invalid_answers' })
const approval = appr.session
for (const invalid of [
  { revokedAt: now.toISOString() }, { approvedAt: undefined }, { shareToken: '' },
  { approvedAt: 'invalid' }, { approvedAt: '2027-01-11T00:00:00.000Z' },
  { createdAt: '2027-01-11T00:00:00.000Z' }, { expiresAt: '2028-01-10T00:00:00.000Z' },
]) assert.equal(isShareable({ ...approval, ...invalid }, now), false, 'inconsistent approval must fail closed')
assert.equal(isShareable(approval, new Date(approval.expiresAt!)), false, 'exact expiry closes the link')
const internalMedication = { ...good.medications[0], privateNote: 'internal' }
const projection = publicView({ ...approval, clinicianName: 'uji@example.test', medications: [internalMedication] })
assert.deepEqual(projection.medications, good.medications)
assert.equal(JSON.stringify(projection).includes('uji@example.test'), false, 'profile contact stays private')
assert.deepEqual(validateAnswers({ answers: ans.answers.slice(0, 2) }, 0, now), { ok: false, status: 400, error: 'invalid_answers' })
assert.deepEqual(validateAnswers(ans, LIMITS.responses, now), { ok: false, status: 429, error: 'response_limit_reached' })

// --- real HTTP ------------------------------------------------------------
const ownerEmail = 'vc-owner@localhost.test'
const running = await startIsolatedServer('visual-consult', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200, `login ${email}`)
    return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const doc = await login('vc-doc@localhost.test', 'dokter')
  const doc2 = await login('vc-doc2@localhost.test', 'dokter')
  const unverified = await login('vc-unverified@localhost.test', 'dokter')
  const patient = await login('vc-patient@localhost.test', 'pasien')
  for (const d of [doc, doc2]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // 1. Only a verified clinician can see the catalog or draft.
  assert.equal((await call('GET', '/api/visual-consult/catalog')).status, 401)
  assert.equal((await call('GET', '/api/visual-consult/catalog', patient.token)).status, 403)
  assert.equal((await call('GET', '/api/visual-consult/catalog', unverified.token)).status, 403)
  const cat = await call('GET', '/api/visual-consult/catalog', doc.token)
  assert.equal(cat.status, 200); assert.equal(cat.body.organs.length, ORGAN_CATALOG.length); assert.equal(cat.body.teachBack.length, 3)
  assert.equal((await call('POST', '/api/visual-consult/sessions', patient.token, good)).status, 403)

  // 2. Draft with an identifier is refused; a clean draft is stored but not shareable.
  assert.deepEqual((await call('POST', '/api/visual-consult/sessions', doc.token, { ...good, summary: 'Pasien NIK 3171234567890001' })).body, { error: 'identifier_in_text' })
  const created = await call('POST', '/api/visual-consult/sessions', doc.token, good)
  assert.equal(created.status, 200); assert.equal(created.body.session.status, 'draft'); assert.equal(created.body.session.shareToken, undefined)
  const sid = created.body.session.id as string

  // 3. Another clinician cannot approve it; its owner can, once.
  assert.equal((await call('POST', `/api/visual-consult/sessions/${sid}/approve`, doc2.token)).status, 403)
  const ok = await call('POST', `/api/visual-consult/sessions/${sid}/approve`, doc.token)
  assert.equal(ok.status, 200); assert.match(ok.body.sharePath, /^\/#\/konsultasi-visual\/[A-Za-z0-9_-]{32}$/)
  assert.equal((await call('POST', `/api/visual-consult/sessions/${sid}/approve`, doc.token)).status, 409)
  const token = ok.body.session.shareToken as string

  // 4. The patient opens the link without an account and sees education only.
  const view = await call('GET', `/api/visual-consult/shared/${token}`)
  assert.equal(view.status, 200)
  assert.equal(JSON.stringify(view.body).includes('vc-doc@localhost.test'), false, 'account name may itself be a contact')
  assert.equal(view.body.summary, good.summary); assert.equal(view.body.condition, 'Gagal jantung'); assert.deepEqual(view.body.organ, { key: 'heart', label: 'Jantung', system: 'Kardiovaskular' })
  // A non-cardiac organ goes through the same flow.
  const kid = await call('POST', '/api/visual-consult/sessions', doc.token, { ...good, organKey: 'kidneys', condition: 'Penyakit ginjal kronik', procedures: ['Hemodialisis'] })
  assert.equal(kid.status, 200)
  const kidTok = (await call('POST', `/api/visual-consult/sessions/${kid.body.session.id}/approve`, doc.token)).body.session.shareToken
  assert.equal((await call('GET', `/api/visual-consult/shared/${kidTok}`)).body.organ.system, 'Ginjal & Saluran Kemih')
  for (const k of ['id', 'clinicianId', 'shareToken', 'responses']) assert.equal(k in view.body, false, `public view hides ${k}`)
  assert.equal((await call('GET', '/api/visual-consult/shared/not-a-real-token')).status, 404)

  // 5. Teach-back: incomplete refused, complete stored, only the owning clinician sees and reviews it.
  assert.equal((await call('POST', `/api/visual-consult/shared/${token}/teach-back`, undefined, { answers: [] })).status, 400)
  assert.equal((await call('POST', `/api/visual-consult/shared/${token}/teach-back`, undefined, contactAnswer)).status, 400)
  assert.equal((await call('POST', `/api/visual-consult/shared/${token}/teach-back`, undefined, ans)).status, 200)
  const mine = (await call('GET', '/api/visual-consult/sessions', doc.token)).body.sessions
  const vc = mine.find((x: { id: string }) => x.id === sid)
  assert.equal(mine.length, 2); assert.equal(vc.responses.length, 1)
  assert.equal((await call('GET', '/api/visual-consult/sessions', doc2.token)).body.sessions.length, 0, 'no cross-clinician read')
  const rid = vc.responses[0].id as string
  assert.equal((await call('POST', `/api/visual-consult/sessions/${sid}/responses/${rid}/review`, doc2.token, { understood: true })).status, 404)
  assert.equal((await call('POST', `/api/visual-consult/sessions/${sid}/responses/${rid}/review`, doc.token, {})).status, 400)
  const rev = await call('POST', `/api/visual-consult/sessions/${sid}/responses/${rid}/review`, doc.token, { understood: false, note: 'Ulang edukasi obat' })
  assert.equal(rev.status, 200); assert.equal(rev.body.response.review.understood, false)

  // 6. Persisted across restart; revoke kills the link immediately.
  await running.restart()
  assert.equal((await call('GET', `/api/visual-consult/shared/${token}`)).status, 200)
  assert.equal((await call('POST', `/api/visual-consult/sessions/${sid}/revoke`, doc2.token)).status, 404)
  assert.equal((await call('POST', `/api/visual-consult/sessions/${sid}/revoke`, doc.token)).status, 200)
  assert.equal((await call('GET', `/api/visual-consult/shared/${token}`)).status, 404)
  assert.equal((await call('POST', `/api/visual-consult/shared/${token}/teach-back`, undefined, ans)).status, 404)

  console.log('visualConsultHttp: every twin organ accepted (catalog = organ map), draft validation and identifier refusal, MD gate (owner-only approve, frozen after), public non-PHI view, teach-back stored and reviewed by owning clinician only, survives restart, revoke kills link; passed')
} finally {
  await running.stop()
}
