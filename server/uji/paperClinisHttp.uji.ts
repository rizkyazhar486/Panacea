// PaperClinis lewat HTTP nyata: penulis mengirim, penelaah independen menelaah, editor memutuskan.
// Mesinnya sudah ada (workflowSurgeryPublishingEngine); yang diuji di sini adalah bahwa jalur HTTP-nya
// benar-benar bisa dipakai dari ujung ke ujung, dan bahwa gerbangnya tidak bisa ditembus dari klien.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const ownerEmail = 'paper-owner@localhost.test'
const running = await startIsolatedServer('paperclinis', ownerEmail)
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200, `login ${email}`)
    return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail, 'pasien')
  const author = await login('paper-author@localhost.test', 'dokter')
  const reviewer = await login('paper-reviewer@localhost.test', 'verifikator')
  const patient = await login('paper-patient@localhost.test', 'pasien')
  const unverified = await login('paper-unverified@localhost.test', 'verifikator')
  assert.equal((await call('POST', `/api/doctors/${author.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await call('POST', `/api/doctors/${reviewer.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // 1. The list and the submission need an account.
  assert.equal((await call('GET', '/api/orchestration/manuscripts')).status, 401)
  assert.equal((await call('POST', '/api/orchestration/manuscripts', undefined, { title: 'x' })).status, 401)

  // 2. An author submits, and gets the manuscript back in its first state.
  const made = await call('POST', '/api/orchestration/manuscripts', author.token, {
    title: 'Laporan kasus: nyeri dada atipikal pada dewasa muda',
    licenseType: 'CC-BY-4.0',
    distributionRightsAuthorized: true,
    priceIdr: 0,
  })
  assert.equal(made.status, 201)
  const ms = made.body.manuscript as { manuscriptId: string; state: string; reviews: unknown[]; title: string }
  assert.equal(ms.title, 'Laporan kasus: nyeri dada atipikal pada dewasa muda')
  assert.equal(ms.reviews.length, 0)
  assert.ok(ms.manuscriptId.length > 0)

  // 3. The author sees it in their own list.
  const mine = await call('GET', '/api/orchestration/manuscripts', author.token)
  assert.equal(mine.status, 200)
  assert.ok((mine.body.manuscripts as { manuscriptId: string }[]).some((m) => m.manuscriptId === ms.manuscriptId))

  // 3b. The review queue: a verified reviewer sees someone else's submitted manuscript, which is
  //     the only way a reviewer can find work. This grants no new authority — recordIndependentReview
  //     already lets a non-author reviewer review any manuscript — it only makes the queue findable.
  const antrean = await call('GET', '/api/orchestration/manuscripts', reviewer.token)
  assert.equal(antrean.status, 200)
  assert.ok((antrean.body.manuscripts as { manuscriptId: string }[]).some((m) => m.manuscriptId === ms.manuscriptId),
    'penelaah tidak melihat antrean telaah, jadi telaah tidak akan pernah bisa dimulai')

  // 3c. A patient account is not a reviewer, so an unpublished manuscript stays out of their list.
  const bukanPenelaah = await call('GET', '/api/orchestration/manuscripts', patient.token)
  assert.equal(bukanPenelaah.status, 200)
  assert.equal((bukanPenelaah.body.manuscripts as { manuscriptId: string }[]).some((m) => m.manuscriptId === ms.manuscriptId),
    false, 'akun pasien melihat naskah yang belum terbit')

  // 4. A patient account cannot review and cannot decide.
  assert.deepEqual((await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/reviews`, patient.token,
    { recommendation: 'accept' })).body, { error: 'verifier_role_required' })
  assert.deepEqual((await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/decision`, patient.token,
    { decision: 'PUBLISHED' })).body, { error: 'editorial_role_required' })

  // 5. A verifikator whose STR/SIP the server has not verified is refused at the gate, so an
  //    unverified professional never reaches the manuscript at all.
  assert.deepEqual((await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/reviews`, unverified.token,
    { reviewerRole: 'medical_verifier', recommendation: 'reject', strSipVerified: true })).body,
    { error: 'verifier_role_required' })

  // 6. A reviewer the server has verified carries the flag even while the request denies it:
  //    the value is derived from server state, never from the client.
  const reviewed = await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/reviews`, reviewer.token, {
    reviewerRole: 'methodological_reviewer',
    coiDeclared: true,
    recommendation: 'minor_revision',
    notes: 'Metode jelas; tambahkan jumlah kasus pembanding.',
    strSipVerified: false,
  })
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body))
  const reviews = (reviewed.body.manuscript as { reviews: Record<string, unknown>[] }).reviews
  assert.equal(reviews.length, 1)
  const methodological = reviews.find((r) => r.reviewerRole === 'methodological_reviewer')!
  assert.equal(methodological.coiDeclared, true)
  assert.equal(methodological.notes, 'Metode jelas; tambahkan jumlah kasus pembanding.')
  assert.equal(methodological.authoredBy, 'human_reviewer')
  assert.equal(methodological.strSipVerified, true, 'server-verified STR/SIP is recorded without a client claim')

  // 7. A review offered as AI-authored is refused outright, for either reviewer role: an AI
  //    may not stand in for a human verifier, and the refusal says so by name.
  for (const role of ['medical_verifier', 'methodological_reviewer']) {
    assert.deepEqual((await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/reviews`, reviewer.token,
      { reviewerRole: role, recommendation: 'minor_revision', notes: 'Ringkasan otomatis.', authoredBy: 'ai_assistant' })).body,
      { error: 'ai_cannot_impersonate_human_verifier' })
  }
  const afterAi = (await call('GET', '/api/orchestration/manuscripts', author.token)).body.manuscripts as { manuscriptId: string; reviews: Record<string, unknown>[] }[]
  const rowsNow = afterAi.find((m) => m.manuscriptId === ms.manuscriptId)!.reviews
  assert.equal(rowsNow.length, 1, 'the refused AI reviews left nothing behind')
  assert.equal(rowsNow.every((r) => r.authoredBy === 'human_reviewer'), true)

  // 8. An author cannot review their own manuscript.
  assert.deepEqual((await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/reviews`, author.token,
    { reviewerRole: 'medical_verifier', recommendation: 'accept', notes: 'Bagus sekali.' })).body,
    { error: 'self_verification_forbidden' })

  // 9. An invalid editorial decision is refused by name.
  assert.deepEqual((await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/decision`, reviewer.token,
    { decision: 'ACCEPTED_SOMEHOW' })).body, { error: 'invalid_editorial_decision' })

  // 10. The editor asks for a revision, then the state the engine reports is what the author reads back.
  const revised = await call('POST', `/api/orchestration/manuscripts/${ms.manuscriptId}/decision`, reviewer.token, { decision: 'REVISION' })
  assert.equal(revised.status, 200)
  const afterRevision = (revised.body.manuscript as { state: string }).state
  const authorsView = (await call('GET', '/api/orchestration/manuscripts', author.token)).body.manuscripts as { manuscriptId: string; state: string }[]
  assert.equal(authorsView.find((m) => m.manuscriptId === ms.manuscriptId)?.state, afterRevision)

  // 11. A decision on a manuscript that does not exist fails closed rather than inventing one.
  assert.notEqual((await call('POST', '/api/orchestration/manuscripts/ms_does_not_exist/decision', reviewer.token,
    { decision: 'PUBLISHED' })).status, 200)

  console.log('paperclinis: submit, list, review queue visible to reviewers only, role gates, unverified refused, server-derived STR/SIP, AI review refused, no self-review, decision OK')
} finally {
  await running.stop()
}
