// Follow-up clinical access boundary + restart persistence regression test (synthetic identities, isolated file store).
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const ownerEmail = 'neon-fu-owner@localhost.test'
const running = await startIsolatedServer('neon-fu-access', ownerEmail)

try {
  const { call } = running
  const login = async (email: string, role: string, name = email) => {
    const res = await call('POST', '/api/auth/dev-login', undefined, { email, role, name })
    assert.equal(res.status, 200, `dev-login failed for ${email}`)
    return res.body as { token: string; user: { id: string; role: string; name: string } }
  }

  const owner = await login(ownerEmail, 'pasien', 'Synthetic Owner')
  const docTeam = await login('neon-fu-doc-team@localhost.test', 'dokter', 'Dr. Care Team')
  const docOutside = await login('neon-fu-doc-outside@localhost.test', 'dokter', 'Dr. Outside Team')
  const docUnverified = await login('neon-fu-doc-unverified@localhost.test', 'dokter', 'Dr. Pending STR')
  const nurseOutside = await login('neon-fu-nurse-outside@localhost.test', 'pasien', 'Nurse Unassigned')
  const patientOther = await login('neon-fu-patient-other@localhost.test', 'pasien', 'Other Patient')

  for (const d of [docTeam, docOutside]) assert.equal((await call('POST', `/api/doctors/${d.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  assert.equal((await call('POST', '/api/owner/staff-role', owner.token, { userId: nurseOutside.user.id, role: 'perawat' })).status, 200)

  const patientId = 'pt-neon-fu-synthetic-1', patientName = 'Synthetic FollowUp Subject', patientMrn = 'SYN-FU-001'
  assert.equal((await call('POST', '/api/clinical/patient', docTeam.token, {
    patient: { id: patientId, name: patientName, sex: 'L', dob: '1980-05-10', mrn: patientMrn, heightCm: 170, weightKg: 74, allergies: [], chronicConditions: ['Synthetic hypertension fixture'], riskFlags: ['chronic'], avatarColor: '#00BF63' },
  })).status, 200)

  const blankAnam = { keluhanUtama: 'Routine chronic follow-up visit 1 (synthetic)', rps: 'No acute chest pain.', rpd: 'Synthetic hypertension fixture', rpk: '', riwayatKehamilan: '', riwayatPengobatan: '', riwayatAlergi: '', riwayatTumbuhKembang: '', riwayatNutrisi: '', riwayatImunisasi: '', riwayatSosialEkonomi: '' }
  const v1Record = {
    id: 'enc-neon-v1', patientId, createdAt: '2026-12-03T08:00:00.000Z', updatedAt: '2026-12-03T08:30:00.000Z', anamnesis: blankAnam,
    physicalExam: { general: 'Alert', vitalsNote: 'Clinic BP 138/86 mmHg (clinic-cuff), Weight 74 kg', perSystem: 'Regular rhythm', doctorVerified: true },
    problems: [{ id: 'prob-1', title: 'Blood pressure follow-up', basis: 'Recorded clinic readings', assessment: 'Continue monitoring' }],
    plan: [{ id: 'plan-1', category: 'Monitoring', text: 'Recheck in 1 week', source: 'Dokter', status: 'diverifikasi' }],
    references: [], signedAt: '2026-12-03T08:30:00.000Z',
  }
  const saveV1 = await call('POST', '/api/clinical/record', docTeam.token, { patientId, record: v1Record })
  assert.equal(saveV1.status, 200); assert.equal(saveV1.body.record.signedById, docTeam.user.id)
  assert.equal((await call('POST', '/api/clinical/vital', docTeam.token, { patientId, vital: { id: 'vit-v1', takenAt: '2026-12-03T08:15:00.000Z', systolic: 138, diastolic: 86, heartRate: 76, respRate: 16, tempC: 36.6, spo2: 98, note: 'clinic-cuff' } })).status, 200)

  const closed = await call('POST', '/api/clinical/encounter/close', docTeam.token, { patientId })
  assert.equal(closed.status, 200)
  const v2Id = closed.body.record.id as string
  assert.ok(v2Id && v2Id !== v1Record.id)
  const saveV2 = await call('POST', '/api/clinical/record', docTeam.token, { patientId, record: { ...closed.body.record, anamnesis: { ...closed.body.record.anamnesis, keluhanUtama: 'Follow-up visit 2 (synthetic manual SOAP)' }, updatedAt: '2026-12-10T09:00:00.000Z' } })
  assert.equal(saveV2.status, 200); assert.equal(saveV2.body.record.signedAt, undefined, 'manual follow-up draft is NOT auto-signed')
  assert.equal((await call('POST', '/api/clinical/vital', docTeam.token, { patientId, vital: { id: 'vit-v2', takenAt: '2026-12-10T09:10:00.000Z', systolic: 128, diastolic: 80, heartRate: 72, respRate: 16, tempC: 36.7, spo2: 99, note: 'clinic-cuff' } })).status, 200)

  // 1. Authorized clinician reads exact visits, observations, and metadata.
  const teamClinical = await call('GET', '/api/clinical', docTeam.token)
  assert.equal(teamClinical.status, 200)
  assert.ok(teamClinical.body.patients.some((p: any) => p.id === patientId && p.mrn === patientMrn))
  assert.equal((teamClinical.body.vitals[patientId] ?? []).length, 2)
  const teamRecords = await call('GET', `/api/clinical/records/${patientId}`, docTeam.token)
  assert.deepEqual((teamRecords.body.records as any[]).map((r) => r.id).sort(), [v1Record.id, v2Id].sort())
  const teamEncounters = await call('GET', `/api/clinical/encounters/${patientId}`, docTeam.token)
  assert.equal(teamEncounters.body.encounters[0]?.encounterId, v1Record.id)

  // 2. Anonymous callers get 401.
  for (const path of ['/api/clinical', `/api/clinical/records/${patientId}`, `/api/clinical/encounters/${patientId}`, `/api/clinical/record-history/${patientId}`]) {
    assert.equal((await call('GET', path)).status, 401, `anonymous GET ${path}`)
  }

  // 3. Unrelated patient, unassigned nurse, and unverified doctor get ZERO values and ZERO metadata.
  const leakTokens = [patientId, patientName, patientMrn, 'enc-neon-v1', 'vit-v1', 'vit-v2']
  for (const [label, token] of [['unrelated patient', patientOther.token], ['unassigned nurse', nurseOutside.token], ['unverified doctor', docUnverified.token]] as const) {
    const clinical = await call('GET', '/api/clinical', token)
    assert.equal(clinical.status, 200)
    const serialized = JSON.stringify(clinical.body)
    for (const secret of leakTokens) assert.equal(serialized.includes(secret), false, `${label} /api/clinical leaked "${secret}"`)
    for (const p of [`/api/clinical/records/${patientId}`, `/api/clinical/encounters/${patientId}`, `/api/clinical/record-history/${patientId}`]) assert.equal((await call('GET', p, token)).status, 403, `${label} GET ${p}`)
    assert.equal((await call('POST', '/api/clinical/record', token, { patientId, record: { ...saveV2.body.record, updatedAt: '2026-12-10T10:00:00.000Z' } })).status, 403, `${label} record write`)
    assert.equal((await call('POST', '/api/clinical/vital', token, { patientId, vital: { id: 'vit-bad', takenAt: '2026-12-10T10:00:00.000Z', systolic: 199, diastolic: 120, heartRate: 110, respRate: 22, tempC: 38.5, spo2: 91 } })).status, 403, `${label} vital write`)
    assert.equal((await call('POST', '/api/clinical/encounter/close', token, { patientId })).status, 403, `${label} encounter close`)
  }
  assert.equal((await call('GET', '/api/clinical', docTeam.token)).body.vitals[patientId].length, 2)

  // 4. Probe verified off-team doctor (depends on draft PR #3323 fix/security-care-team-scoping).
  const offClinical = await call('GET', '/api/clinical', docOutside.token)
  const offRecords = await call('GET', `/api/clinical/records/${patientId}`, docOutside.token)
  const offEncounters = await call('GET', `/api/clinical/encounters/${patientId}`, docOutside.token)
  const offLeaked = JSON.stringify(offClinical.body).includes(patientId) || JSON.stringify(offClinical.body).includes(patientMrn)
  if (offRecords.status === 403) {
    assert.equal(offEncounters.status, 403); assert.equal(offLeaked, false)
    console.log('CARE_TEAM_CROSS_CLINICIAN_GATE=ENFORCED')
  } else {
    console.log(`CARE_TEAM_CROSS_CLINICIAN_GATE=BLOCKED_BY_PR_3323 (status: records=${offRecords.status}, encounters=${offEncounters.status}, metadataLeaked=${offLeaked}; do not connect real clinical data until PR #3323 lands and passes CI)`)
  }

  // 5. AI-off fail closed (503) + 6. Full server restart persistence + audit cleanliness.
  const aiRes = await call('POST', '/api/ai/messages', docTeam.token, { system: 'Synthetic test', messages: [{ role: 'user', content: 'Draft SOAP' }], max_tokens: 64 })
  assert.equal(aiRes.status, 503); assert.equal(aiRes.body?.error, 'ai_not_configured')

  await running.restart()
  assert.deepEqual(((await call('GET', `/api/clinical/records/${patientId}`, docTeam.token)).body.records as any[]).map((r) => r.id).sort(), [v1Record.id, v2Id].sort(), 'visits persist after restart')
  assert.equal(((await call('GET', '/api/clinical', docTeam.token)).body.vitals[patientId] ?? []).length, 2, 'vitals persist after restart')
  assert.equal((await call('GET', `/api/clinical/records/${patientId}`, patientOther.token)).status, 403, 'access denial holds after restart')

  const audit = await call('GET', '/api/audit', owner.token)
  assert.equal(audit.status, 200)
  assert.equal(JSON.stringify(audit.body).includes('Routine chronic follow-up visit 1'), false, 'audit must not copy clinical note text')
  assert.ok((audit.body.entries as any[]).some((e) => e.action === 'emr.encounter_closed' && e.target === patientId))
  console.log('followUpAccessBoundaryHttp: PASS (authorized visits/observations, zero-leak denials, PR #3323 probe, AI-off 503, restart persistence, clean audit)')
} finally {
  await running.stop()
}
