// Neon clinical follow-up slice — real isolated HTTP proof of:
//  (1) access boundary (authorized doctor vs anonymous / unrelated patient / unverified doctor / unassigned nurse),
//      plus honest runtime pinning of the unmerged #3323 cross-doctor care-team gap on origin/main;
//  (2) AI-off manual follow-up workflow (POST /api/ai/messages -> 503 ai_not_configured, zero cloud fallback,
//      zero fake drafts, zero auto-sign);
//  (3) full 2-visit encounter -> canonical follow-up comparison -> manual SOAP objective insert -> unsigned save
//      + fresh HTTP GET readback (synthetic accounts/fixtures only; never touches prod or real patient data).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { startIsolatedServer, serverRoot } from './support/isolatedServer.ts'
import {
  buildClinicalFollowUpState,
  buildFollowUpSoapDraft,
  compareAuthorizedFollowUpVisits,
  createManualEmptyEmrRecord,
} from '../../src/domains/clinical/index.ts'

const ownerEmail = 'neon-fu-owner@localhost.test'
const running = await startIsolatedServer('neon-followup', ownerEmail)

try {
  const { call } = running
  const okPost = async (path: string, token: string, body: unknown) => {
    const r = await call('POST', path, token, body)
    assert.equal(r.status, 200, `POST ${path} failed: ${JSON.stringify(r.body)}`)
    return r.body
  }
  const login = async (email: string, role: string, name: string) =>
    (await okPost('/api/auth/dev-login', '', { email, role, name })) as { token: string; user: { id: string; role: string; name: string } }

  const owner = await login(ownerEmail, 'pasien', 'Synthetic Owner')
  const doctorA = await login('neon-doc-a@localhost.test', 'dokter', 'Dr. Synthetic Alpha')
  const doctorB = await login('neon-doc-b@localhost.test', 'dokter', 'Dr. Synthetic Outsider')
  const unverifiedDoc = await login('neon-doc-unver@localhost.test', 'dokter', 'Dr. Synthetic Unverified')
  const unrelatedPatient = await login('neon-patient-other@localhost.test', 'pasien', 'Synthetic Unrelated')
  const nurseCandidate = await login('neon-nurse-unassigned@localhost.test', 'pasien', 'Synthetic Nurse')

  await okPost(`/api/doctors/${doctorA.user.id}/verify`, owner.token, { status: 'verified' })
  await okPost(`/api/doctors/${doctorB.user.id}/verify`, owner.token, { status: 'verified' })
  await okPost('/api/owner/staff-role', owner.token, { userId: nurseCandidate.user.id, role: 'perawat' })

  // Part A: AI strictly OFF (503 ai_not_configured, zero cloud fallback, zero fake draft)
  const aiRes = await call('POST', '/api/ai/messages', doctorA.token, {
    system: 'Synthetic test',
    messages: [{ role: 'user', content: 'Draft follow-up SOAP' }],
    max_tokens: 256,
  })
  assert.equal(aiRes.status, 503)
  assert.deepEqual(aiRes.body, { error: 'ai_not_configured' })

  // Part B: Authorized doctor creates synthetic patient + Visit 1 (manual SOAP, no AI)
  const patientId = 'syn-neon-followup-p1'
  const patientName = 'Synthetic FollowUp Patient'
  const patientMrn = 'SYN-FU-9001'
  await okPost('/api/clinical/patient', doctorA.token, {
    patient: {
      id: patientId, name: patientName, sex: 'L', dob: '1985-05-10', mrn: patientMrn, heightCm: 170, weightKg: 74,
      allergies: [], chronicConditions: ['Hypertension (synthetic)'], riskFlags: ['chronic'], avatarColor: '#00BF63',
    },
  })

  await okPost('/api/clinical/vital', doctorA.token, {
    patientId,
    vital: { id: 'syn-v1-clinic', takenAt: '2026-12-01T08:15:00.000Z', systolic: 148, diastolic: 92, heartRate: 82, respRate: 16, tempC: 36.7, spo2: 98 },
  })
  await okPost('/api/clinical/supportive', doctorA.token, {
    patientId,
    result: { id: 'syn-lab-glu-v1', takenAt: '2026-12-01T08:20:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '126', unit: 'mg/dL' },
  })

  const v1Draft = createManualEmptyEmrRecord(patientId, '2026-12-01T08:00:00.000Z', 'syn-enc-1')
  v1Draft.anamnesis.keluhanUtama = 'Baseline follow-up intake (synthetic, manual, no AI)'
  v1Draft.physicalExam.general = 'Alert and oriented (synthetic)'
  const v1SavedUnsigned = await okPost('/api/clinical/record', doctorA.token, { patientId, record: v1Draft })
  assert.equal(v1SavedUnsigned.record.signedAt, undefined, 'saving manual SOAP must NEVER auto-sign')
  assert.equal(v1SavedUnsigned.record.signedById, undefined)

  // Non-clinician cannot sign or modify examination.
  assert.equal(
    (await call('POST', '/api/clinical/record', unrelatedPatient.token, {
      patientId,
      record: { ...v1Draft, signedAt: 'forge-sign', physicalExam: { ...v1Draft.physicalExam, doctorVerified: true } },
    })).status,
    403,
  )

  const v1Signed = await okPost('/api/clinical/record', doctorA.token, {
    patientId,
    record: {
      ...v1SavedUnsigned.record,
      physicalExam: { ...v1SavedUnsigned.record.physicalExam, doctorVerified: true },
      signedAt: 'sign-intent',
      signedBy: doctorA.user.name,
    },
  })
  assert.equal(v1Signed.record.signedById, doctorA.user.id)
  assert.equal(v1Signed.record.clinically_reviewed, undefined)

  const v1Closed = await okPost('/api/clinical/encounter/close', doctorA.token, { patientId })
  const v2Record = v1Closed.record
  assert.equal(v2Record.previousEncounterId, 'syn-enc-1')
  assert.equal(v2Record.signedAt, undefined, 'successor follow-up encounter starts unsigned')

  await okPost('/api/clinical/vital', doctorA.token, {
    patientId,
    vital: { id: 'syn-v2-clinic', takenAt: '2026-12-10T08:15:00.000Z', systolic: 134, diastolic: 84, heartRate: 76, respRate: 16, tempC: 36.6, spo2: 99 },
  })
  await okPost('/api/clinical/supportive', doctorA.token, {
    patientId,
    result: { id: 'syn-lab-glu-v2', takenAt: '2026-12-10T08:20:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '6.8', unit: 'mmol/L' },
  })

  // Part C: HTTP Access Boundary — zero values and zero patient metadata for unauthorized roles
  const forbiddenMarkers = [patientId, patientName, patientMrn, 'syn-enc-1', '148', '134', '126', '6.8']
  for (const [label, token, expectedStatus] of [
    ['anonymous', undefined, 401],
    ['unrelated patient', unrelatedPatient.token, 403],
    ['unverified doctor', unverifiedDoc.token, 403],
    ['unassigned nurse', nurseCandidate.token, 403],
  ] as const) {
    for (const path of [`/api/clinical/records/${patientId}`, `/api/clinical/encounters/${patientId}`, `/api/clinical/record-history/${patientId}`]) {
      const r = await call('GET', path, token)
      assert.equal(r.status, expectedStatus, `${label} GET ${path}`)
      const serialized = JSON.stringify(r.body)
      for (const marker of forbiddenMarkers) assert.ok(!serialized.includes(marker), `${label} ${path} leaked "${marker}"`)
    }
    const clin = await call('GET', '/api/clinical', token)
    assert.equal(clin.status, token === undefined ? 401 : 200)
    const serialized = JSON.stringify(clin.body)
    for (const marker of forbiddenMarkers) assert.ok(!serialized.includes(marker), `${label} GET /api/clinical leaked "${marker}"`)
  }

  // Honest pin of unmerged #3323 HTTP blocker on origin/main vs fail-closed domain check:
  const docBHttpRead = await call('GET', `/api/clinical/records/${patientId}`, doctorB.token)
  assert.equal(docBHttpRead.status, 200, 'origin/main blocker: doctorB outside care team gets HTTP 200 until PR #3323 lands')

  // Part D: Comparison over HTTP-fetched state -> insert into manual SOAP -> save unsigned -> fresh GET verify
  const clinicalA = await call('GET', '/api/clinical', doctorA.token)
  const recordsA = await call('GET', `/api/clinical/records/${patientId}`, doctorA.token)
  assert.equal(clinicalA.status, 200)
  assert.equal(recordsA.status, 200)
  assert.equal(recordsA.body.records.length, 2)

  const nowIso = '2026-12-14T03:00:00.000Z'
  const { state, labels } = buildClinicalFollowUpState({
    patientId,
    vitals: clinicalA.body.vitals[patientId] ?? [],
    supportive: clinicalA.body.supportive[patientId] ?? [],
    consent: { granted: true, purposes: ['clinical-support'], grantedAt: '2026-11-01T00:00:00.000Z' },
    receivedAt: nowIso,
  })
  const visit1 = recordsA.body.records.find((r: { id: string }) => r.id === 'syn-enc-1')
  const visit2 = recordsA.body.records.find((r: { id: string }) => r.id === v2Record.id)
  assert.ok(visit1 && visit2)

  assert.deepEqual(
    compareAuthorizedFollowUpVisits({
      actor: { id: doctorB.user.id, role: 'dokter', strVerified: true }, policy: { careTeamIds: [doctorA.user.id] },
      patientId, state, visitA: { id: visit1.id, patientId, openedAt: '2026-12-01T08:00:00.000Z', record: visit1 }, visitB: { id: visit2.id, patientId, openedAt: '2026-12-10T08:00:00.000Z', record: visit2 }, now: nowIso, labels,
    }),
    { ok: false, reason: 'outside_care_team' },
  )

  const docACmp = compareAuthorizedFollowUpVisits({
    actor: { id: doctorA.user.id, role: 'dokter', strVerified: true }, policy: { careTeamIds: [doctorA.user.id] },
    patientId, state, visitA: { id: visit1.id, patientId, openedAt: '2026-12-01T08:00:00.000Z', record: visit1 }, visitB: { id: visit2.id, patientId, openedAt: '2026-12-10T08:00:00.000Z', record: visit2 }, now: nowIso, labels,
  })
  assert.equal(docACmp.ok, true)
  if (!docACmp.ok) throw new Error('unreachable')
  assert.equal(docACmp.comparable.find((x) => x.metric === 'vital.sbp')?.absoluteDelta, -14)
  assert.equal(docACmp.incomparable.find((x) => x.metric === 'emr-lab.fasting-glucose')?.reason, 'units')

  const soap = buildFollowUpSoapDraft(docACmp)
  const v2Saved = await okPost('/api/clinical/record', doctorA.token, {
    patientId,
    record: {
      ...visit2,
      anamnesis: { ...visit2.anamnesis, keluhanUtama: 'Routine follow-up review (manual SOAP, AI off)' },
      physicalExam: { ...visit2.physicalExam, vitalsNote: soap.objectiveNote, doctorVerified: false },
    },
  })
  assert.equal(v2Saved.record.signedAt, undefined, 'inserting comparison into SOAP must NOT auto-sign')
  const freshRead = await call('GET', `/api/clinical/records/${patientId}`, doctorA.token)
  const persistedV2 = freshRead.body.records.find((r: { id: string }) => r.id === v2Record.id)
  assert.match(persistedV2.physicalExam.vitalsNote, /148 → 134 mmHg/)
  assert.match(persistedV2.physicalExam.vitalsNote, /126 mg\/dL.*6\.8 mmol\/L/)

  const hasHospitalLocalRuntime = readFileSync(join(serverRoot, 'src/ai.ts'), 'utf8').includes('resolveAiRuntime')
  console.log(`followUpAccessAndAiOffHttp: PASS (AI-off 503, manual 2-visit->SOAP readback, #3323 docB HTTP=${docBHttpRead.status}, localRuntime=${hasHospitalLocalRuntime})`)
} finally {
  await running.stop()
}
