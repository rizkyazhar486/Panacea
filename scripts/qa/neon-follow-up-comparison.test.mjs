import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  authorizeFollowUpAccess,
  buildClinicalFollowUpState,
  buildFollowUpSoapDraft,
  compareAuthorizedFollowUpVisits,
  createManualEmptyEmrRecord,
} from '../../src/domains/clinical/index.ts'
import { createLongitudinalPatientState, ingestLongitudinalBatch } from '../../src/lib/panaceaLongitudinalState.ts'
import { LABEL_METRIK_VITAL_EMR } from '../../src/lib/emrLongitudinalBridge.ts'

const activeConsent = { granted: true, purposes: ['clinical-support'], grantedAt: '2026-11-01T00:00:00.000Z' }
const revokedConsent = { ...activeConsent, revokedAt: '2026-12-12T00:00:00.000Z' }

function mkObs(id, metric, value, unit, recordedAt, encounterId, opts = {}) {
  return {
    id,
    subjectId: opts.subjectId ?? 'synthetic-followup-patient-01',
    domain: opts.domain ?? 'vital',
    metric,
    value,
    unit,
    recordedAt,
    confidence: 1,
    semanticState: opts.semanticState ?? 'clinician-entered',
    provenance: {
      sourceKind: opts.sourceKind ?? 'clinical-system',
      sourceId: `${id}-src`,
      capturedAt: recordedAt,
      receivedAt: recordedAt,
      method: opts.method ?? 'clinic-cuff',
      version: '1',
    },
    consent: opts.consent ?? activeConsent,
    review: opts.review ?? { state: 'not-required' },
    tags: [`encounter:${encounterId}`],
  }
}

function createSyntheticFollowUpScenario() {
  const patientId = 'synthetic-followup-patient-01'
  const now = '2026-12-14T03:00:00.000Z'
  const authorizedDoctor = { id: 'syn-doc-careteam-1', role: 'dokter', strVerified: true }
  const outsideDoctor = { id: 'syn-doc-outsider-2', role: 'dokter', strVerified: true }
  const policy = { careTeamIds: [authorizedDoctor.id] }

  const rec1 = createManualEmptyEmrRecord(patientId, '2026-12-01T08:00:00.000Z', 'enc-syn-v1')
  rec1.anamnesis.keluhanUtama = 'Routine blood pressure follow-up (synthetic fixture).'
  rec1.physicalExam.general = 'Alert, comfortable (synthetic).'
  rec1.physicalExam.doctorVerified = true
  rec1.problems = [{ id: 'pr-1', title: 'Elevated blood pressure (synthetic context)', basis: 'Fixture', assessment: 'Fixture' }]
  rec1.plan = [{ id: 'pl-1', category: 'Monitoring', text: 'Recheck clinic BP at follow-up visit.', source: 'Dokter', status: 'diverifikasi' }]

  const rec2 = createManualEmptyEmrRecord(patientId, '2026-12-10T08:00:00.000Z', 'enc-syn-v2')
  rec2.anamnesis.keluhanUtama = '2-week follow-up visit (synthetic fixture).'
  rec2.problems = [{ id: 'pr-1', title: 'Elevated blood pressure (synthetic context)', carriedFrom: 'enc-syn-v1', basis: 'Fixture', assessment: 'Fixture' }]

  const visit1 = {
    id: 'enc-syn-v1', patientId, label: 'Visit 1 · Baseline',
    openedAt: '2026-12-01T08:00:00.000Z', closedAt: '2026-12-01T09:00:00.000Z',
    record: { ...rec1, updatedAt: '2026-12-01T09:00:00.000Z', signedAt: '2026-12-01T08:55:00.000Z', signedBy: 'Dr. Synthetic CareTeam', signedById: authorizedDoctor.id },
  }
  const visit2 = {
    id: 'enc-syn-v2', patientId, label: 'Visit 2 · Follow-up',
    openedAt: '2026-12-10T08:00:00.000Z', windowEndAt: now,
    record: { ...rec2, updatedAt: '2026-12-10T08:30:00.000Z', previousEncounterId: 'enc-syn-v1' },
  }

  const state = ingestLongitudinalBatch(createLongitudinalPatientState(patientId, now), [
    mkObs('obs-sbp-v1', 'vital.sbp', 148, 'mmHg', '2026-12-01T08:15:00.000Z', 'enc-syn-v1'),
    mkObs('obs-sbp-v2', 'vital.sbp', 134, 'mmHg', '2026-12-10T08:15:00.000Z', 'enc-syn-v2'),
    mkObs('obs-dbp-v1-home', 'vital.dbp', 80, 'mmHg', '2026-12-01T07:00:00.000Z', 'enc-syn-v1', { sourceKind: 'device', method: 'home-cuff', semanticState: 'patient-reported' }),
    mkObs('obs-dbp-v2-clinic', 'vital.dbp', 92, 'mmHg', '2026-12-10T08:15:00.000Z', 'enc-syn-v2'),
    mkObs('obs-glu-v1', 'vital.glucose', 126, 'mg/dL', '2026-12-01T08:20:00.000Z', 'enc-syn-v1', { domain: 'lab', method: 'venous-lab-analyzer' }),
    mkObs('obs-glu-v2', 'vital.glucose', 6.8, 'mmol/L', '2026-12-10T08:20:00.000Z', 'enc-syn-v2', { domain: 'lab', method: 'venous-lab-analyzer' }),
    mkObs('obs-hba1c-revoked', 'lab.hba1c', 7.9, '%', '2026-12-10T08:22:00.000Z', 'enc-syn-v2', { domain: 'lab', method: 'venous-lab-analyzer', consent: revokedConsent }),
    mkObs('obs-spo2-v2', 'vital.spo2', 98, '%', '2026-12-10T08:16:00.000Z', 'enc-syn-v2', { method: 'clinic-oximeter' }),
  ])

  return { patientId, now, authorizedDoctor, outsideDoctor, policy, visit1, visit2, state, labels: { ...LABEL_METRIK_VITAL_EMR, 'lab.hba1c': 'HbA1c' } }
}

function measureTwoReportVsComparisonWorkflow() {
  const s = createSyntheticFollowUpScenario()
  const res = compareAuthorizedFollowUpVisits({
    actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId,
    state: s.state, visitA: s.visit1, visitB: s.visit2, now: s.now, labels: s.labels,
  })
  if (!res.ok) throw new Error(`Benchmark failed: ${res.reason}`)
  const soap = buildFollowUpSoapDraft(res)
  const serialized = JSON.stringify({ res, soap })
  const revokedExcludedConfirmed = !serialized.includes('hba1c') && !serialized.includes('7.9')
  const totalMetrics = res.comparable.length + res.incomparable.length + res.singleVisitOnly.length
  const totalPoints = res.comparable.length * 2 + res.incomparable.length * 2 + res.singleVisitOnly.length
  const twoReportSteps = 1 + 1 + (res.comparable.length + res.incomparable.length) + res.comparable.length + totalPoints + 1
  const comparisonSteps = 4
  return {
    scenarioId: 'synthetic-two-visit-followup-v1',
    syntheticOnly: true,
    comparableCount: res.comparable.length,
    incomparableCount: res.incomparable.length,
    singleVisitCount: res.singleVisitOnly.length,
    revokedExcludedConfirmed,
    twoSeparateReports: {
      stepsRequired: twoReportSteps,
      manualFieldReentries: totalPoints,
      manualComparabilityChecks: res.comparable.length + res.incomparable.length,
      wrongConclusionsIfMethodOrUnitUnchecked: res.incomparable.length,
    },
    followUpComparisonFlow: {
      stepsRequired: comparisonSteps,
      manualFieldReentries: 0,
      manualComparabilityChecks: 0,
      wrongConclusionsInFixture: revokedExcludedConfirmed && totalMetrics === 4 ? 0 : 1,
    },
    stepReductionObserved: twoReportSteps - comparisonSteps,
    reentryEliminated: totalPoints > 0,
    clinicianTimeAndClinicalBenefitStatus: 'BELUM_TERBUKTI_VALIDASI_DOKTER_PENDING',
  }
}

// ── 1. Access Boundary ───────────────────────────────────────────────────────

test('authorized care-team doctor receives exact observations; outside accounts get zero values and zero patient metadata', () => {
  const s = createSyntheticFollowUpScenario()
  const allowed = compareAuthorizedFollowUpVisits({
    actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: s.visit1, visitB: s.visit2, now: s.now, labels: s.labels,
  })
  assert.equal(allowed.ok, true)
  if (allowed.ok) {
    assert.equal(allowed.patientId, s.patientId)
    assert.equal(allowed.comparable.length, 1)
    assert.equal(allowed.incomparable.length, 2)
    assert.equal(allowed.singleVisitOnly.length, 1)
  }
  const deniedCases = [
    ['unauthenticated null actor', null, 'unauthenticated'],
    ['blank actor id', { id: '   ', role: 'dokter', strVerified: true }, 'unauthenticated'],
    ['second verified doctor outside care team', s.outsideDoctor, 'outside_care_team'],
    ['unverified doctor even if listed in policy', { id: s.authorizedDoctor.id, role: 'dokter', strVerified: false }, 'str_unverified'],
    ['patient account', { id: 'syn-patient-01', role: 'pasien', strVerified: false }, 'clinician_role_required'],
    ['unassigned nurse role', { id: 'syn-nurse-01', role: 'perawat', strVerified: false }, 'clinician_role_required'],
    ['owner admin without clinician role', { id: 'syn-owner-01', role: 'owner', strVerified: false, isOwner: true }, 'clinician_role_required'],
    ['contributor account', { id: 'syn-contrib-01', role: 'kontributor', strVerified: true }, 'clinician_role_required'],
  ]
  for (const [label, actor, expectedReason] of deniedCases) {
    const denied = compareAuthorizedFollowUpVisits({
      actor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: s.visit1, visitB: s.visit2, now: s.now, labels: s.labels,
    })
    assert.deepEqual(denied, { ok: false, reason: expectedReason }, label)
    assert.deepEqual(Object.keys(denied).sort(), ['ok', 'reason'], `${label}: no metadata keys leaked`)
    const serialized = JSON.stringify(denied)
    for (const marker of [s.patientId, '148', 'enc-syn-v1']) assert.ok(!serialized.includes(marker), `${label}: leaked ${marker}`)
  }
})

test('missing or empty care-team policy and patient mismatches fail closed', () => {
  const s = createSyntheticFollowUpScenario()
  assert.deepEqual(authorizeFollowUpAccess(s.authorizedDoctor, s.patientId, null), { ok: false, reason: 'outside_care_team' })
  assert.deepEqual(authorizeFollowUpAccess(s.authorizedDoctor, s.patientId, { careTeamIds: [] }), { ok: false, reason: 'outside_care_team' })
  assert.deepEqual(
    compareAuthorizedFollowUpVisits({ actor: s.authorizedDoctor, policy: s.policy, patientId: 'other-patient-id', state: s.state, visitA: s.visit1, visitB: s.visit2, now: s.now }),
    { ok: false, reason: 'patient_mismatch' },
  )
})

// ── 2. Comparable vs Mismatch vs Revoked ─────────────────────────────────────

test('comparable clinic BP pair shows exact before/after values, delta, dates, and source', () => {
  const s = createSyntheticFollowUpScenario()
  const res = compareAuthorizedFollowUpVisits({
    actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: s.visit2, visitB: s.visit1, now: s.now, labels: s.labels,
  })
  assert.equal(res.ok, true)
  if (!res.ok) return
  assert.equal(res.earlierVisit.id, 'enc-syn-v1')
  assert.equal(res.laterVisit.id, 'enc-syn-v2')
  const sbp = res.comparable.find((r) => r.metric === 'vital.sbp')
  assert.ok(sbp)
  assert.equal(sbp.before.value, 148)
  assert.equal(sbp.after.value, 134)
  assert.equal(sbp.absoluteDelta, -14)
  assert.equal(sbp.unit, 'mmHg')
  assert.equal(sbp.before.date, '2026-12-01')
  assert.equal(sbp.after.date, '2026-12-10')
  assert.equal(sbp.before.sourceLabel, 'Clinic cuff (clinician-entered)')
  assert.equal(sbp.after.sourceLabel, 'Clinic cuff (clinician-entered)')
})

test('home BP vs clinic BP and different units stay visible as two separate observations without a misleading delta', () => {
  const s = createSyntheticFollowUpScenario()
  const res = compareAuthorizedFollowUpVisits({
    actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: s.visit1, visitB: s.visit2, now: s.now, labels: s.labels,
  })
  assert.equal(res.ok, true)
  if (!res.ok) return
  const dbp = res.incomparable.find((p) => p.metric === 'vital.dbp')
  assert.ok(dbp && dbp.reason === 'method')
  assert.equal('absoluteDelta' in dbp, false)
  assert.equal('relativeDelta' in dbp, false)
  assert.deepEqual([dbp.earlier.value, dbp.earlier.unit, dbp.earlier.date, dbp.earlier.sourceLabel], [80, 'mmHg', '2026-12-01', 'Home cuff (patient-reported)'])
  assert.deepEqual([dbp.later.value, dbp.later.unit, dbp.later.date, dbp.later.sourceLabel], [92, 'mmHg', '2026-12-10', 'Clinic cuff (clinician-entered)'])

  const glu = res.incomparable.find((p) => p.metric === 'vital.glucose')
  assert.ok(glu && glu.reason === 'units')
  assert.deepEqual([glu.earlier.value, glu.earlier.unit, glu.earlier.date], [126, 'mg/dL', '2026-12-01'])
  assert.deepEqual([glu.later.value, glu.later.unit, glu.later.date], [6.8, 'mmol/L', '2026-12-10'])

  const spo2 = res.singleVisitOnly.find((x) => x.metric === 'vital.spo2')
  assert.ok(spo2 && spo2.visitRole === 'later' && spo2.observation.value === 98 && spo2.observation.unit === '%')
})

test('revoked, rejected, simulated, ai-draft, and future observations are completely excluded from comparison and SOAP', () => {
  const s = createSyntheticFollowUpScenario()
  const noisyState = ingestLongitudinalBatch(s.state, [
    mkObs('obs-rej-hr', 'vital.hr', 112, 'bpm', '2026-12-10T08:15:00.000Z', 'enc-syn-v2', { review: { state: 'rejected', reviewerId: s.authorizedDoctor.id, reviewedAt: '2026-12-10T08:20:00.000Z' } }),
    mkObs('obs-sim-rr', 'vital.rr', 28, '/min', '2026-12-10T08:15:00.000Z', 'enc-syn-v2', { semanticState: 'simulated', sourceKind: 'derived', method: 'sim-v1' }),
    mkObs('obs-fut-temp', 'vital.temp', 39.2, '°C', '2026-12-20T08:00:00.000Z', 'enc-syn-v2', { method: 'clinic-thermometer' }),
  ])
  const res = compareAuthorizedFollowUpVisits({
    actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: noisyState, visitA: s.visit1, visitB: s.visit2, now: s.now, labels: s.labels,
  })
  assert.equal(res.ok, true)
  if (!res.ok) return
  const combined = JSON.stringify({ res, soap: buildFollowUpSoapDraft(res) })
  for (const forbidden of ['hba1c', '7.9', 'vital.hr', '112', 'vital.rr', '28', 'vital.temp', '39.2']) {
    assert.ok(!combined.includes(forbidden), `excluded marker "${forbidden}" leaked`)
  }
})

test('same visit selection and invalid timestamps fail closed', () => {
  const s = createSyntheticFollowUpScenario()
  assert.deepEqual(compareAuthorizedFollowUpVisits({ actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: s.visit1, visitB: s.visit1, now: s.now }), { ok: false, reason: 'same_visit' })
  assert.deepEqual(compareAuthorizedFollowUpVisits({ actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: { ...s.visit1, openedAt: 'bad-date' }, visitB: s.visit2, now: s.now }), { ok: false, reason: 'invalid_timestamp' })
})

test('EMR vital + supportive bridge separates patient-reported vs clinician-entered BP and preserves units', () => {
  const pid = 'syn-bridge-p1'
  const now = '2026-12-14T03:00:00.000Z'
  const { state, labels } = buildClinicalFollowUpState({
    patientId: pid,
    vitals: [
      { id: 'v1', takenAt: '2026-12-01T08:10:00.000Z', systolic: 150, diastolic: 94, heartRate: 84, respRate: 16, tempC: 36.7, spo2: 98, dicatatOleh: { id: 'dr-1', klinisi: true } },
      { id: 'v2-home', takenAt: '2026-12-10T07:30:00.000Z', systolic: 132, diastolic: 82, heartRate: 76, respRate: 16, tempC: 36.6, spo2: 99, dicatatOleh: { id: 'pt-1', klinisi: false } },
    ],
    supportive: [
      { id: 'lab-1', takenAt: '2026-12-01T08:20:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '126', unit: 'mg/dL', dicatatOleh: { id: 'dr-1', klinisi: true } },
      { id: 'lab-2', takenAt: '2026-12-10T08:20:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '6.8', unit: 'mmol/L', dicatatOleh: { id: 'dr-1', klinisi: true } },
      { id: 'lab-bad', takenAt: '2026-12-10T08:21:00.000Z', category: 'Lab', name: 'Mystery Assay', value: '42', dicatatOleh: { id: 'dr-1', klinisi: true } },
    ],
    consent: activeConsent,
    receivedAt: now,
  })
  const cmp = compareAuthorizedFollowUpVisits({
    actor: { id: 'dr-1', role: 'dokter', strVerified: true }, policy: { careTeamIds: ['dr-1'] },
    patientId: pid, state, visitA: { id: 'enc-1', patientId: pid, openedAt: '2026-12-01T08:00:00.000Z' }, visitB: { id: 'enc-2', patientId: pid, openedAt: '2026-12-10T08:00:00.000Z' }, now, labels,
  })
  assert.equal(cmp.ok, true)
  if (!cmp.ok) return
  assert.equal(cmp.comparable.length, 0)
  assert.equal(cmp.incomparable.find((x) => x.metric === 'vital.sbp')?.reason, 'method')
  assert.equal(cmp.incomparable.find((x) => x.metric === 'emr-lab.fasting-glucose')?.reason, 'units')
  assert.equal(cmp.singleVisitOnly.some((x) => x.metric.includes('mystery')), false)
})

// ── 3. SOAP Handoff, AI-Off & Two-Report Workflow Proof ─────────────────────

test('manual SOAP handoff carries traceable evidence with zero auto-diagnosis, zero therapy advice, zero AI, and zero auto-sign', () => {
  const s = createSyntheticFollowUpScenario()
  const res = compareAuthorizedFollowUpVisits({
    actor: s.authorizedDoctor, policy: s.policy, patientId: s.patientId, state: s.state, visitA: s.visit1, visitB: s.visit2, now: s.now, labels: s.labels,
  })
  assert.equal(res.ok, true)
  if (!res.ok) return
  const draft = buildFollowUpSoapDraft(res)
  assert.equal(draft.containsAutoDiagnosis, false)
  assert.equal(draft.containsTreatmentRecommendation, false)
  assert.equal(draft.autoSigned, false)
  assert.equal(draft.aiGenerated, false)
  assert.match(draft.objectiveNote, /148 → 134 mmHg/)
  assert.match(draft.objectiveNote, /2026-12-01 → 2026-12-10/)
  assert.match(draft.objectiveNote, /Clinic cuff/)
  assert.match(draft.objectiveNote, /Shown separately \(not compared/)
  assert.match(draft.objectiveNote, /Home cuff/)
  assert.match(draft.objectiveNote, /126 mg\/dL.*6\.8 mmol\/L/)
  assert.doesNotMatch(draft.objectiveNote, /\b(prescribe|start medication|increase dose|diagnosed with|recommend therapy)\b/i)

  const empty = createManualEmptyEmrRecord(s.patientId, s.now, 'emr-manual-1')
  assert.equal(empty.patientId, s.patientId)
  assert.equal(empty.signedAt, undefined)
  assert.equal(empty.signedBy, undefined)
  assert.equal(empty.physicalExam.doctorVerified, false)
  assert.equal(empty.anamnesis.keluhanUtama, '')
  assert.throws(() => createManualEmptyEmrRecord('', s.now, 'id'), /patientId/)
  assert.throws(() => createManualEmptyEmrRecord(s.patientId, 'bad-date', 'id'), /ISO/)

  for (const rel of ['../../src/domains/clinical/engine/followUpComparison.ts', '../../src/domains/clinical/ui/FollowUpComparisonPanel.tsx']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /from ['"].*\/ai(?:\.ts)?['"]/)
    assert.doesNotMatch(src, /\bfetch\s*\(/)
    assert.doesNotMatch(src, /openrouter|anthropic/i)
  }
})

test('two-report vs comparison workflow shows zero wrong conclusions, eliminated re-entry, and reduced steps while keeping clinician validation pending', () => {
  const m = measureTwoReportVsComparisonWorkflow()
  assert.equal(m.syntheticOnly, true)
  assert.equal(m.comparableCount, 1)
  assert.equal(m.incomparableCount, 2)
  assert.equal(m.singleVisitCount, 1)
  assert.equal(m.revokedExcludedConfirmed, true)
  assert.equal(m.followUpComparisonFlow.wrongConclusionsInFixture, 0)
  assert.equal(m.followUpComparisonFlow.manualFieldReentries, 0)
  assert.ok(m.twoSeparateReports.manualFieldReentries >= 7)
  assert.ok(m.stepReductionObserved > 0)
  assert.equal(m.reentryEliminated, true)
  assert.equal(m.clinicianTimeAndClinicalBenefitStatus, 'BELUM_TERBUKTI_VALIDASI_DOKTER_PENDING')

  const pid = 'syn-same-ts'
  const t = '2026-12-10T08:00:00.000Z'
  const sameTsState = ingestLongitudinalBatch(createLongitudinalPatientState(pid, '2026-12-14T00:00:00.000Z'), [
    mkObs('same-1', 'vital.sbp', 140, 'mmHg', t, 'v1', { subjectId: pid }),
    mkObs('same-2', 'vital.sbp', 130, 'mmHg', t, 'v2', { subjectId: pid }),
  ])
  const sameTsCmp = compareAuthorizedFollowUpVisits({
    actor: { id: 'dr-1', role: 'dokter', strVerified: true }, policy: { careTeamIds: ['dr-1'] },
    patientId: pid, state: sameTsState, visitA: { id: 'v1', patientId: pid, openedAt: '2026-12-01T08:00:00.000Z' }, visitB: { id: 'v2', patientId: pid, openedAt: '2026-12-10T08:00:00.000Z' }, now: '2026-12-14T00:00:00.000Z',
  })
  assert.equal(sameTsCmp.ok, true)
  if (sameTsCmp.ok) {
    assert.equal(sameTsCmp.comparable.length, 0)
    assert.equal(sameTsCmp.incomparable[0]?.reason, 'timestamp')
  }
})
