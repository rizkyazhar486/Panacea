// Real HTTP integration & dual-restart tests for Bidirectional Clinical Spatial Findings:
// enforces 401 fail-closed, prototype-key rejection, anti-IDOR isolation, idempotent create,
// authorized single-item read, version-aware PATCH updates + 409 conflict prevention,
// calibrated measurement & annotation persistence, Owner Phase Policy (clinicallyReviewed: false),
// verified-doctor provenance review, audit trail, and full restart survivability.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const srv = await startIsolatedServer('spatial-findings', 'owner@example.test')

try {
  const login = async (email: string, role: string, name = email) => {
    const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name })
    assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`)
    return res.body as { token: string; user: { id: string; email: string; role: string } }
  }

  // 1. Unauthenticated fail-closed across all 5 endpoints
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', undefined, {})).status, 401)
  assert.equal((await srv.call('GET', '/api/clinical/spatial-findings/pat_1')).status, 401)
  assert.equal((await srv.call('GET', '/api/clinical/spatial-findings/item/spf_1')).status, 401)
  assert.equal((await srv.call('PATCH', '/api/clinical/spatial-findings/spf_1', undefined, {})).status, 401)
  assert.equal((await srv.call('PATCH', '/api/clinical/spatial-findings/spf_1/review', undefined, { verdict: 'verified' })).status, 401)

  const owner = await login('owner@example.test', 'owner', 'Clinic Owner')
  const patA = await login('pat-a@example.test', 'pasien', 'Patient A')
  const patB = await login('pat-b@example.test', 'pasien', 'Patient B')
  const doc = await login('doc-rad@example.test', 'dokter', 'dr. Radiologi, Sp.Rad')
  const selfIdA = `self-u-${patA.user.id}`

  const validBody = (patientId: string, label = 'Right Upper Lobe Nodule', idem?: string) => ({
    patientId,
    idempotencyKey: idem,
    encounterId: 'enc_2026_001',
    studyUid: '1.2.840.113619.2.55.1',
    seriesUid: '1.2.840.113619.2.55.3.604688',
    frameOfReferenceUid: '1.2.840.113619.2.55.9.1',
    volumeKey: 'v1:1:abcdef0123456789',
    anatomicalEntity: 'Right upper lobe of lung',
    poseIris: { dasar: 'aksial', sudut: [12.5, -5.0, 0], geserMm: [4.2, -3.1, 18.0] },
    slab: { mode: 'mip', tebalMm: 10 },
    waktuIdx: 0,
    clinicallyReviewed: true, // client spoof — MUST remain false
    modality: 'CT',
    volumeSha256Prefix: 'abcdef0123456789',
    coordinateFrame: 'dicom_lps',
    voxelCoord: [12, 18, 24],
    patientCoordMm: [14.5, -22.3, 108.0],
    slicePlaneSummary: 'aksial tilt=[13°,-5°,0°] shift=[4,-3,18 mm]',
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

  // 3. Patient A writes own self-record finding with idempotency key; replay returns 200 without duplicate
  const selfCreate = await srv.call('POST', '/api/clinical/spatial-findings', patA.token, validBody(selfIdA, 'Self Thorax ROI', 'idem-self-001'))
  assert.equal(selfCreate.status, 201)
  assert.equal(selfCreate.body.finding.clinicallyReviewed, false)
  assert.equal(selfCreate.body.finding.version, 1)
  const selfFindingId = selfCreate.body.finding.id as string

  const selfReplay = await srv.call('POST', '/api/clinical/spatial-findings', patA.token, validBody(selfIdA, 'Self Thorax ROI', 'idem-self-001'))
  assert.equal(selfReplay.status, 200)
  assert.equal(selfReplay.body.idempotentReplay, true)
  assert.equal(selfReplay.body.finding.id, selfFindingId)

  // 4. Anti-IDOR: Patient B cannot read list, read single item, create, or PATCH Patient A's finding
  assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/${selfIdA}`, patB.token)).status, 403)
  assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/item/${selfFindingId}`, patB.token)).status, 403)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', patB.token, validBody(selfIdA))).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${selfFindingId}`, patB.token, { labelNama: 'Tampered' })).status, 403)

  // 5. Unverified doctor blocked from cross-patient access, update & review
  assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/item/${selfFindingId}`, doc.token)).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${selfFindingId}`, doc.token, { labelNama: 'Unverified' })).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${selfFindingId}/review`, doc.token, { verdict: 'verified' })).status, 403)

  // 6. Owner verifies doctor STR -> verified doctor creates practice-patient finding
  assert.equal((await srv.call('POST', `/api/doctors/${doc.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  // Tim perawatan (2026-12-13): sebelum ditugaskan, dokter terverifikasi pun ditolak untuk pasien praktik ini.
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, validBody('pat_ct_01', 'Off-team', 'idem-off-team'))).status, 403, 'off-team clinician refused')
  assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, { userId: doc.user.id, patientId: 'pat_ct_01' })).status, 200)

  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), voxelCount: 0 })).status, 400)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), voxelCoord: [null, 0, 0] })).status, 400)
  assert.equal((await srv.call('POST', '/api/clinical/spatial-findings', doc.token, { ...validBody('pat_ct_01'), poseIris: { dasar: 'invalid', sudut: [0, 0, 0], geserMm: [0, 0, 0] } })).status, 400)

  const docCreate = await srv.call('POST', '/api/clinical/spatial-findings', doc.token, validBody('pat_ct_01', 'RUL Nodule', 'idem-doc-001'))
  assert.equal(docCreate.status, 201)
  const docFindingId = docCreate.body.finding.id as string
  assert.equal(docCreate.body.finding.version, 1)
  assert.equal(docCreate.body.finding.poseIris.dasar, 'aksial')

  // 7. Single-item authorized lookup & version-aware PATCH attaching calibrated measurements + annotation
  const singleGet = await srv.call('GET', `/api/clinical/spatial-findings/item/${docFindingId}`, doc.token)
  assert.equal(singleGet.status, 200)
  assert.equal(singleGet.body.finding.id, docFindingId)

  const patched = await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}`, doc.token, {
    expectedVersion: 1,
    clinicallyReviewed: true, // MUST remain false
    poseIris: { dasar: 'koronal', sudut: [18.0, 4.5, -2.0], geserMm: [2.0, 6.0, 12.0] },
    slab: { mode: 'rata', tebalMm: 5 },
    voxelCoord: [15, 20, 26],
    patientCoordMm: [18.2, -19.0, 112.4],
    measurements: [
      {
        id: 'm_lin_1',
        kind: 'linear',
        label: 'Max axial diameter',
        controlPointsMm: [[10, -20, 110], [24, -20, 110]],
        value: 14.0,
        unit: 'mm',
        precisionDigits: 2,
        calibrationStatus: 'calibrated_mm',
        coordinateFrame: 'dicom_lps',
        processingMethod: 'euclidean_3d_patient_space_mm',
        sourceVolumeKey: 'v1:1:abcdef0123456789',
        pose: { dasar: 'koronal', sudut: [18.0, 4.5, -2.0], geserMm: [2.0, 6.0, 12.0] },
        slab: { mode: 'rata', tebalMm: 5 },
        createdAt: '2026-12-07T00:00:00.000Z',
        revision: 1,
        clinicallyReviewed: true, // MUST be forced false
      },
    ],
    annotations: [
      {
        id: 'ann_1',
        label: 'Spiculated margin',
        note: 'Anterior-superior pleura proximity 6.4 mm on coronal oblique slab.',
        patientCoordMm: [18.2, -19.0, 112.4],
        voxelCoord: [15, 20, 26],
        coordinateFrame: 'dicom_lps',
        createdAt: '2026-12-07T00:00:00.000Z',
        clinicallyReviewed: false,
      },
    ],
    changeSummary: 'attached_calibrated_diameter_and_annotation',
  })
  assert.equal(patched.status, 200)
  assert.equal(patched.body.finding.version, 2)
  assert.equal(patched.body.finding.clinicallyReviewed, false)
  assert.equal(patched.body.finding.measurements.length, 1)
  assert.equal(patched.body.finding.measurements[0].clinicallyReviewed, false)
  assert.equal(patched.body.finding.annotations.length, 1)

  // Stale expectedVersion returns 409 version_conflict without overwriting
  const conflict = await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}`, doc.token, {
    expectedVersion: 1,
    labelNama: 'Stale overwrite attempt',
  })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error, 'version_conflict')
  assert.equal(conflict.body.currentVersion, 2)

  // 8. Full server restart #1 -> poseIris, measurements, annotations, version survive intact
  await srv.restart()

  const readAfterRestart1 = await srv.call('GET', `/api/clinical/spatial-findings/item/${docFindingId}`, doc.token)
  assert.equal(readAfterRestart1.status, 200)
  assert.equal(readAfterRestart1.body.finding.version, 2)
  assert.equal(readAfterRestart1.body.finding.poseIris.dasar, 'koronal')
  assert.equal(readAfterRestart1.body.finding.measurements[0].value, 14.0)
  assert.equal(readAfterRestart1.body.finding.annotations[0].label, 'Spiculated margin')
  assert.equal(readAfterRestart1.body.finding.clinicallyReviewed, false)

  // 9. Doctor review provenance preserves clinicallyReviewed: false (Owner Phase Policy C6 deferred)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, patA.token, { verdict: 'verified' })).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, patB.token, { verdict: 'verified' })).status, 403)
  assert.equal((await srv.call('GET', `/api/clinical/spatial-findings/item/${selfFindingId}`, patB.token)).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${selfFindingId}`, patB.token, { labelNama: 'Cross-patient tamper' })).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, owner.token, { verdict: 'verified' })).status, 403)
  assert.equal((await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, doc.token, { verdict: 'amended', clinicianNote: '' })).status, 400)
  assert.equal((await srv.call('PATCH', '/api/clinical/spatial-findings/spf_missing/review', doc.token, { verdict: 'verified' })).status, 404)

  const reviewed = await srv.call('PATCH', `/api/clinical/spatial-findings/${docFindingId}/review`, doc.token, {
    verdict: 'verified',
    clinicianNote: 'Authorship & measurement provenance recorded; C6 clinical validation deferred.',
  })
  assert.equal(reviewed.status, 200)
  assert.equal(reviewed.body.finding.clinicallyReviewed, false)
  assert.equal(reviewed.body.finding.review.verdict, 'verified')
  assert.equal(reviewed.body.finding.review.clinicalValidationPhase, 'C6_DEFERRED')
  assert.equal(reviewed.body.finding.review.reviewerUserId, doc.user.id)

  // 10. Full server restart #2 + audit ledger check
  await srv.restart()

  const readAfterRestart2 = await srv.call('GET', '/api/clinical/spatial-findings/pat_ct_01', doc.token)
  assert.equal(readAfterRestart2.status, 200)
  assert.equal(readAfterRestart2.body.findings[0].clinicallyReviewed, false)
  assert.equal(readAfterRestart2.body.findings[0].review.verdict, 'verified')

  const auditRes = await srv.call('GET', '/api/audit', owner.token)
  assert.equal(auditRes.status, 200)
  const actions = new Set((auditRes.body.entries as Array<{ action: string }>).map((e) => e.action))
  for (const act of [
    'clinical.spatial_finding.create',
    'clinical.spatial_finding.read',
    'clinical.spatial_finding.read_item',
    'clinical.spatial_finding.update',
    'clinical.spatial_finding.review',
  ]) {
    assert.ok(actions.has(act), `missing audit action ${act}`)
  }

  console.log('spatialFindingsPersistence.uji: ALL RBAC, idempotency, version-conflict 409, measurements, C6 policy, audit & dual-restart checks PASSED')
} finally {
  await srv.stop()
}
