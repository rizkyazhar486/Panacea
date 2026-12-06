// Real HTTP integration & restart-survivability tests for persistent clinical spatial findings:
// enforces 401 unauthenticated fail-closed, prototype-key rejection, anti-IDOR isolation,
// server-forced unverified initial state, verified-doctor-only sign-off, audit logging, and persistence across restart.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const srv = await startIsolatedServer('spatial-findings', 'owner@example.test')

try {
  const login = async (email: string, role: string, name = email) => {
    const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name })
    assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`)
    return res.body as { token: string; user: { id: string; email: string; role: string } }
  }

  // 1. Unauthenticated fail-closed across all 3 endpoints
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', undefined, {})).status, 401)
  assert.equal((await srv.call('GET', '/api/clinical/spatial-findings/pat_1')).status, 401)
  assert.equal((await srv.call('PATCH', '/api/clinical/spatial-findings/spf_1/review', undefined, { verdict: 'verified' })).status, 401)

  const owner = await login('owner@example.test', 'owner', 'Clinic Owner')
  const patA = await login('pat-a@example.test', 'pasien', 'Patient A')
  const patB = await login('pat-b@example.test', 'pasien', 'Patient B')
  const doc = await login('doc-rad@example.test', 'dokter', 'dr. Radiologi, Sp.Rad')
  const selfIdA = `self-u-${patA.user.id}`

  const validBody = (patientId: string, label = 'Right Upper Lobe Nodule') => ({
    patientId,
    clinicallyReviewed: true, // malicious client spoof — MUST be overridden to false by server
    modality: 'CT',
    seriesUid: '1.2.840.113619.2.55.3.604688',
    volumeSha256Prefix: 'abcdef0123456789',
    coordinateFrame: 'dicom_lps',
    voxelCoord: [12, 18, 24],
    patientCoordMm: [14.5, -22.3, 108.0],
    slicePlaneSummary: 'axial tilt=[0°,0°,0°] shift=[0,0,0 mm]',
    labelNama: label,
    voxelCount: 125,
    volumeCm3: 1.0,
    crossSectionalAreaMm2: 100.0,
    surfaceAreaMm2: 600.0,
    meanIntensity: 320.5,
  })

  // 2. Prototype pollution keys rejected with 400
  for (const badId of ['__proto__', 'constructor', 'toString']) {
    assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', owner.token, validBody(badId))).status, 400)
    assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/${badId}`, owner.token)).status, 400)
  }

  // 3. Patient A writes own self-record finding; server forces clinicallyReviewed=false
  const selfCreate = await srv.call('POST', '/api/clinical/spatial-findings', patA.token, validBody(selfIdA, 'Self Thorax ROI'))
  assert.equal(selfCreate.status, 201)
  assert.equal(selfCreate.body.finding.clinicallyReviewed, false)
  assert.equal(selfCreate.body.finding.requiresClinicianVerification, true)
  const selfFindingId = selfCreate.body.finding.id as string

  // 4. Anti-IDOR: Patient B cannot read or write Patient A's spatial findings
  assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/${selfIdA}`, patB.token)).status, 403)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', patB.token, validBody(selfIdA))).status, 403)

  // 5. Unverified doctor is blocked from accessing another patient or reviewing findings
  assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/${selfIdA}`, doc.token)).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${selfFindingId}/review`, doc.token, { verdict: 'verified' })).status, 403)

  // 6. Owner verifies doctor STR -> verified doctor can create practice-patient findings
  assert.equal((await srv.call('POST', `/api/doctors/${doc.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // Invalid numeric payloads fail closed with 400
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), voxelCount: 0 })).status, 400)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), voxelCoord: [null, 0, 0] })).status, 400)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), coordinateFrame: 'bad' })).status, 400)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), volumeCm3: -4 })).status, 400)

  const docCreate = await srv.call('POST', '/api/clinical/spatial-findings', doc.token, validBody('pat_ct_01'))
  assert.equal(docCreate.status, 201)
  assert.equal(docCreate.body.finding.clinicallyReviewed, false)
  const docFindingId = docCreate.body.finding.id as string

  // 7. Full server restart #1 -> verify persisted findings survive reload intact
  await srv.restart()

  const readDocAfterRestart = await srv.call('GET', '/api/clinical/spatial-findings/pat_ct_01', doc.token)
  assert.equal(readDocAfterRestart.status, 200)
  assert.equal(readDocAfterRestart.body.findings.length, 1)
  assert.equal(readDocAfterRestart.body.findings[0].id, docFindingId)
  assert.equal(readDocAfterRestart.body.findings[0].volumeCm3, 1.0)
  assert.equal(readDocAfterRestart.body.findings[0].clinicallyReviewed, false)

  const readSelfAfterRestart = await srv.call('GET', `/api/clinical/spatial-findings/${selfIdA}`, patA.token)
  assert.equal(readSelfAfterRestart.status, 200)
  assert.equal(readSelfAfterRestart.body.findings.length, 1)
  assert.equal(readSelfAfterRestart.body.findings[0].id, selfFindingId)

  // 8. Only verified doctor (NOT patient, NOT unverified owner) can clinically sign off
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, patA.token, { verdict: 'verified' })).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, owner.token, { verdict: 'verified' })).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, doc.token, { verdict: 'amended', clinicianNote: '' })).status, 400)
  assert.equal((await srv.call('PATCH', '/api/clinical/spatial-findings/spf_missing/review', doc.token, { verdict: 'verified' })).status, 404)

  const reviewed = await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, doc.token, {
    verdict: 'verified',
    clinicianNote: 'Verified 1.0 cm3 RUL nodule on axial CT with DICOM LPS alignment.',
  })
  assert.equal(reviewed.status, 200)
  assert.equal(reviewed.body.finding.clinicallyReviewed, true)
  assert.equal(reviewed.body.finding.review.verdict, 'verified')
  assert.equal(reviewed.body.finding.review.reviewerUserId, doc.user.id)

  // 9. Full server restart #2 -> verify clinical sign-off and audit trail survive restart
  await srv.restart()

  const readVerifiedAfterRestart = await srv.call('GET', '/api/clinical/spatial-findings/pat_ct_01', doc.token)
  assert.equal(readVerifiedAfterRestart.status, 200)
  assert.equal(readVerifiedAfterRestart.body.findings[0].clinicallyReviewed, true)
  assert.equal(readVerifiedAfterRestart.body.findings[0].review.verdict, 'verified')
  assert.match(readVerifiedAfterRestart.body.findings[0].review.clinicianNote, /Verified 1\.0 cm3 RUL nodule/)

  const auditRes = await srv.call('GET', '/api/audit', owner.token)
  assert.equal(auditRes.status, 200)
  const actions = new Set((auditRes.body.entries as Array<{ action: string }>).map((e) => e.action))
  assert.ok(actions.has('clinical.spatial_finding.create'))
  assert.ok(actions.has('clinical.spatial_finding.read'))
  assert.ok(actions.has('clinical.spatial_finding.review'))

  console.log('spatialFindingsPersistence.uji: ALL RBAC, anti-IDOR, sign-off, audit, and dual-restart persistence checks PASSED')
} finally {
  await srv.stop()
}
