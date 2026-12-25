// Skenario C lewat HTTP nyata: wewenang operasi dibaca dari server, bukan dari isian klien. Semua data sintetis.
import assert from 'node:assert/strict'
import { startIsolatedServer, assignCareTeam } from './support/isolatedServer.ts'

const ownerEmail = 'authority-owner@localhost.test'
const running = await startIsolatedServer('clinical-authority', ownerEmail, { env: { CLINICAL_PRIVILEGE_ENFORCEMENT: 'on' } })
try {
  const { call } = running
  const login = async (email: string, role: string) => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200); return r.body as { token: string; user: { id: string } }
  }
  const owner = await login(ownerEmail, 'pasien'), patient = await login('authority-patient@localhost.test', 'pasien')
  const [surgeon, anes, second, unverified] = [await login('authority-surgeon@localhost.test', 'dokter'), await login('authority-anes@localhost.test', 'dokter'), await login('authority-second@localhost.test', 'dokter'), await login('authority-new@localhost.test', 'dokter')]
  for (const d of [surgeon, anes, second]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const pid = `self-u-${patient.user.id}`
  await assignCareTeam(call, owner.token, surgeon.user.id, [pid]); await assignCareTeam(call, owner.token, second.user.id, [pid])

  const T = Date.now() + 86_400_000
  const kasus = (x = {}) => ({
    organizationId: 'rs-a', patientUserId: patient.user.id, procedureName: 'Appendectomy', operatingRoomId: 'OR-1', surgeonUserId: surgeon.user.id, anesthesiologistUserId: anes.user.id,
    startMs: T, endMs: T + 3_600_000, equipmentAvailable: true, sterileInstrumentsReady: true, postOpBedAvailable: true, ...x,
  })
  const jadwal = (x = {}) => call('POST', '/api/orchestration/surgeries', surgeon.token, kasus(x))
  const wewenang = (token: string, x = {}) => call('POST', '/api/orchestration/authorities', token, {
    organizationId: 'rs-a', kind: 'surgeon', subjectId: surgeon.user.id, procedures: ['Appendectomy'], documentRef: 'SK-001 synthetic', decidedBy: 'Credentials committee', validFrom: '2026-01-01', expiresAt: new Date(T + 30 * 86_400_000).toISOString(), ...x,
  })

  // Pernyataan klien bahwa operator berwenang tidak dipercaya lagi.
  const klaim = await jadwal({ surgeonPrivileged: true, anesthesiologistPrivileged: true })
  assert.equal(klaim.status, 403); assert.equal(klaim.body.error, 'required_clinical_privileges_missing')
  assert.deepEqual(klaim.body.authorization.reasons, ['surgeon-not-recorded', 'anesthesiologist-not-recorded', 'facility-not-recorded'])

  // Hanya pemilik yang mencatat, tidak untuk dirinya sendiri, dan hanya untuk dokter yang registrasinya terverifikasi.
  assert.equal((await wewenang(surgeon.token)).status, 403); assert.equal((await wewenang(patient.token)).status, 403); assert.equal((await call('GET', '/api/orchestration/authorities', patient.token)).status, 403)
  assert.equal((await wewenang(owner.token, { subjectId: owner.user.id })).body.error, 'self_grant_not_allowed')
  assert.equal((await wewenang(owner.token, { subjectId: unverified.user.id })).status, 422)
  assert.deepEqual((await wewenang(owner.token, { documentRef: '' })).body.missing, ['documentRef'])
  const g = await wewenang(owner.token); assert.equal(g.status, 201)
  assert.equal((await wewenang(owner.token, { kind: 'anesthesiologist', subjectId: anes.user.id, procedures: 'all' })).status, 201)
  assert.deepEqual((await jadwal()).body.authorization.reasons, ['facility-not-recorded'])
  assert.equal((await wewenang(owner.token, { kind: 'surgical-facility' })).status, 201)

  const sah = await jadwal(); assert.equal(sah.status, 201); assert.equal(sah.body.surgicalCase.authorization.decision, 'ALLOW')
  assert.equal((await jadwal({ operatingRoomId: 'OR-2', procedureName: 'Craniotomy' })).body.authorization.decision, 'REQUIRE_QUALIFIED_SUPERVISION')
  assert.equal((await jadwal({ operatingRoomId: 'OR-2', organizationId: 'rs-b' })).status, 403, 'wewenang tidak berlaku di rumah sakit lain')
  assert.equal((await jadwal({ operatingRoomId: 'OR-2', postOpBedAvailable: undefined })).status, 409)
  assert.equal((await jadwal({ operatingRoomId: 'OR-2', proposedByAiOnly: true })).status, 403)

  // Kesiapan pra-operasi tidak bisa menyatakan Sign-In WHO yang tidak pernah dicatat.
  const siap = { preopWorkupComplete: true, anesthesiaCleared: true, informedConsentSigned: true, whoSignInComplete: true }
  assert.equal((await call('POST', `/api/orchestration/surgeries/${sah.body.surgicalCase.caseId}/readiness`, surgeon.token, siap)).status, 409)

  // Pencabutan langsung berlaku untuk jadwal berikutnya.
  assert.equal((await call('POST', `/api/orchestration/authorities/${g.body.authority.id}/revoke`, surgeon.token, { reason: 'x' })).status, 403)
  assert.equal((await call('POST', `/api/orchestration/authorities/${g.body.authority.id}/revoke`, owner.token, {})).status, 400)
  assert.equal((await call('POST', `/api/orchestration/authorities/${g.body.authority.id}/revoke`, owner.token, { reason: 'Synthetic' })).status, 200)
  assert.ok((await jadwal({ operatingRoomId: 'OR-3', startMs: T + 7_200_000, endMs: T + 9_000_000 })).body.authorization.reasons.includes('surgeon-revoked'))

  // Darurat tidak buntu: alasan ditulis, kejadian keselamatan tercatat, dan hanya dokter LAIN yang bisa menyelesaikannya.
  const usul = await call('POST', '/api/orchestration/surgeries/emergency-proposals', surgeon.token, kasus({ operatingRoomId: 'OR-4', startMs: T + 10_800_000, endMs: T + 12_600_000 }))
  assert.equal(usul.status, 201)
  const konfirmasi = (b = {}) => call('POST', `/api/orchestration/surgeries/emergency-proposals/${usul.body.proposal.proposalId}/confirm`, surgeon.token, { equipmentAvailable: true, sterileInstrumentsReady: true, postOpBedAvailable: true, ...b })
  assert.ok((await konfirmasi()).body.authorization.reasons.includes('emergency-reason-missing'))
  const darurat = await konfirmasi({ emergencyReason: 'Synthetic perforation, no other surgeon available' })
  assert.equal(darurat.status, 200); assert.equal(darurat.body.surgicalCase.authorization.decision, 'EMERGENCY_BREAK_GLASS')
  assert.equal((await konfirmasi({ emergencyReason: 'again' })).body.error, 'proposal_already_confirmed')
  const evt = darurat.body.surgicalCase.authorization.reviewEventId as string
  const lihat = await call('GET', `/api/safety-events/${evt}`, second.token); assert.equal(lihat.status, 200); assert.equal(lihat.body.level, 3); assert.equal(lihat.body.source, 'authority-override')
  const kesampingkan = { to: 'dismissed', dismissal: { rationale: 'a', evidence: 'b', alternativePlan: 'c' } }
  assert.equal((await call('POST', `/api/safety-events/${evt}/advance`, surgeon.token, kesampingkan)).status, 403)
  assert.equal((await call('POST', `/api/safety-events/${evt}/advance`, second.token, kesampingkan)).status, 200)
  console.log('clinicalAuthorityHttp: ok')
} finally { await running.stop() }
