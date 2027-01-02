import assert from 'node:assert/strict'
import { startIsolatedServer, assignCareTeam } from './support/isolatedServer.ts'
// Rute asli lewat HTTP: draf klinisi tidak keluar lewat jalur baca mana pun milik pasien sebelum ditandatangani.
const running = await startIsolatedServer('draf-untuk-pasien', 'gate-owner@localhost.test')
try {
  const { call } = running
  const login = async (email: string, role: string) => (await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })).body
  const owner = await login('gate-owner@localhost.test', 'pasien')
  const doctor = await login('gate-doctor@localhost.test', 'dokter')
  const patient = await login('gate-patient@localhost.test', 'pasien')
  assert.equal((await call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)
  const patientId = `self-u-${patient.user.id}`
  await assignCareTeam(call, owner.token, doctor.user.id, [patientId])
  const save = (token: string, record: any) => call('POST', '/api/clinical/record', token, { patientId, record })
  const RAHASIA = 'SYNTHETIC-UNSIGNED-DRAFT'
  // A sheet saved before any record exists waits for nothing, but no doctor has signed anything yet either.
  const earlySheet = await call('POST', '/api/clinical/education', doctor.token, { patientId, sheet: { diagnosis: RAHASIA } })
  assert.equal(earlySheet.status, 200)
  assert.equal(JSON.stringify((await call('GET', '/api/clinical', patient.token)).body).includes(RAHASIA), false, 'an education sheet with no signed record reached the patient')
  const consent = (agreed: boolean) => [{ stage: 'Tindakan/Operasi', agreed }]
  const draft = await save(doctor.token, {
    id: 'gate', patientId, updatedAt: '2026-12-22T07:00:00Z', anamnesis: { keluhanUtama: 'Synthetic' }, physicalExam: {}, references: [],
    problems: [{ id: 'm1', title: RAHASIA, source: 'AI' }], plan: [{ id: 'b1', category: 'Definitif', text: RAHASIA, source: 'AI', status: 'usulan' }],
    prognosis: RAHASIA, primaryDiagnosis: { code: 'Z00', title: RAHASIA, source: 'AI' }, careEpisodes: [{ id: 'ce1', title: RAHASIA, diagnosisCode: 'Z00', stages: [] }], surgery: { recommended: true, procedure: RAHASIA, consent: consent(false) },
  })
  assert.equal(draft.status, 200); assert.equal(draft.body.record.prognosis, RAHASIA, 'the clinician still sees the draft')
  await save(doctor.token, { ...draft.body.record, prognosis: `${RAHASIA} v2` }) // creates an archived draft version
  // Two stores beside the record that a clinician fills from the draft: education sheet and spatial finding.
  assert.equal((await call('POST', '/api/clinical/education', doctor.token, { patientId, sheet: { diagnosis: RAHASIA } })).status, 200)
  assert.equal((await call('POST', '/api/clinical/education', patient.token, { patientId, sheet: { diagnosis: 'mine' } })).status, 409, 'a patient save cannot erase the withheld sheet')
  const finding = await call('POST', '/api/clinical/spatial-findings', doctor.token, {
    patientId, modality: 'CT', labelNama: RAHASIA, slicePlaneSummary: 'synthetic', coordinateFrame: 'dicom_lps', voxelCoord: [1, 1, 1], patientCoordMm: [1, 1, 1], voxelCount: 10, meanIntensity: 1,
  })
  assert.equal(finding.status, 201, JSON.stringify(finding.body))
  const item = `/api/clinical/spatial-findings/item/${finding.body.finding.id}`
  assert.equal((await call('GET', item, patient.token)).status, 404); assert.equal((await call('GET', item, doctor.token)).status, 200)
  assert.equal((await call('PATCH', `/api/clinical/spatial-findings/${finding.body.finding.id}`, patient.token, { labelNama: 'x' })).status, 404)
  const jalur = ['/api/clinical', `/api/clinical/records/${patientId}`, `/api/clinical/record-history/${patientId}`, '/api/keadaan-longitudinal', `/api/offline-sync/snapshot/${patientId}`, `/api/clinical/spatial-findings/${patientId}`]
  for (const p of jalur) {
    const r = await call('GET', p, patient.token)
    assert.equal(r.status, 200, p); assert.ok(!JSON.stringify(r.body).includes(RAHASIA), `${p} leaks an unsigned draft`)
  }
  assert.ok(JSON.stringify((await call('GET', '/api/clinical', doctor.token)).body).includes(RAHASIA))
  const baca = async (token: string) => (await call('GET', `/api/clinical/records/${patientId}`, token)).body.records.find((r: any) => r.id === 'gate')

  // Patient save on the withheld copy: nothing lost, nothing leaked, consent refused and audited.
  const mine = await baca(patient.token)
  assert.ok(mine.menungguTandaTangan.includes('surgery'))
  const echo = await save(patient.token, { ...mine, anamnesis: { keluhanUtama: 'Patient update' }, surgery: { recommended: true, procedure: 'x', consent: consent(true) } })
  assert.equal(echo.status, 200); assert.ok(!JSON.stringify(echo.body).includes(RAHASIA), 'save response leaks the draft')
  const full = await baca(doctor.token)
  assert.equal(full.problems[0].title, RAHASIA); assert.equal(full.surgery.procedure, RAHASIA); assert.equal(full.surgery.consent[0].agreed, false)

  // Explicit clinician signature releases it; only then can the patient consent, without losing the signature.
  assert.equal((await save(doctor.token, { ...full, signedAt: 'explicit-sign-intent' })).status, 200)
  const released = await baca(patient.token)
  assert.equal(released.problems[0].title, RAHASIA); assert.equal(released.menungguTandaTangan, undefined)
  assert.equal((await call('GET', '/api/clinical', patient.token)).body.education[patientId].diagnosis, RAHASIA, 'signing releases the education sheet')
  assert.equal((await call('PATCH', `/api/clinical/spatial-findings/${finding.body.finding.id}/review`, doctor.token, { verdict: 'verified' })).status, 200)
  assert.equal((await call('GET', item, patient.token)).status, 200, 'a clinician review releases the finding')
  const agreed = await save(patient.token, { ...released, updatedAt: '2030-01-01T00:00:00Z', surgery: { ...released.surgery, consent: consent(true) } })
  assert.equal(agreed.body.record.surgery.consent[0].olehId, patient.user.id)
  assert.equal(agreed.body.record.signedById, doctor.user.id)
  const audit = (await call('GET', '/api/audit', owner.token)).body
  const entries = audit.entries ?? audit.audit ?? audit
  assert.ok(entries.some((e: any) => e.action === 'emr.consent_refused' && e.target === patientId), 'consent on a draft is audited')
  // The patient still holds the copy loaded before the signature and saves it now: the signed assessment must survive.
  const stale = await save(patient.token, { ...mine, anamnesis: { keluhanUtama: 'Saved from the old copy' } })
  assert.equal(stale.status, 200)
  const kept = await baca(doctor.token)
  assert.deepEqual([kept.problems[0]?.title, kept.plan[0]?.text, kept.prognosis, kept.primaryDiagnosis?.title], [RAHASIA, RAHASIA, `${RAHASIA} v2`, RAHASIA], 'a save from a copy loaded before signing erased the signed assessment')
  assert.equal(kept.anamnesis.keluhanUtama, 'Saved from the old copy')
  console.log('drafUntukPasienHttp: unsigned drafts withheld on 6 patient read paths, preserved on patient save, released by signature; consent bound to the signed record; passed')
} finally { await running.stop() }
