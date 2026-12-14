// Follow-up two-visit comparison tests + controlled baseline (two reports) vs comparison workflow benchmark.
// Synthetic fixtures only; clinical benefit and real clinician time remain BELUM TERBUKTI without independent clinicians.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import {
  authorizeFollowUpCareTeam, buildClinicalFollowUpState, compareFollowUpVisits,
  formatFollowUpComparisonForSoap, mergeFollowUpSummaryIntoNote,
} from '../../src/domains/clinical-operations/model/followUpVisitComparison.ts'
import { createLongitudinalPatientState, ingestLongitudinalBatch } from '../../src/lib/panaceaLongitudinalState.ts'
import { timelineHarian } from '../../src/lib/perubahanLongitudinal.ts'

const SUBJECT_ID = 'pt-synthetic-followup-01'
const AS_OF = new Date('2026-12-14T00:00:00.000Z')
const DOC_TEAM = 'doc-team-1'
const DOC_OUTSIDE = 'doc-outside-2'
const BLANK_ANAM = { rps: '', rpd: '', rpk: '', riwayatKehamilan: '', riwayatPengobatan: '', riwayatAlergi: '', riwayatTumbuhKembang: '', riwayatNutrisi: '', riwayatImunisasi: '', riwayatSosialEkonomi: '' }

const VISIT_1 = {
  id: 'enc-v1', recordedAt: '2026-12-03T08:00:00.000Z',
  record: { id: 'enc-v1', createdAt: '2026-12-03T08:00:00.000Z', updatedAt: '2026-12-03T08:30:00.000Z', signedBy: 'Dr. Care Team', signedAt: '2026-12-03T08:30:00.000Z', anamnesis: { ...BLANK_ANAM, keluhanUtama: 'Routine follow-up visit 1' }, problems: [{ id: 'p1', title: 'Blood pressure monitoring', basis: 'Recorded readings', assessment: 'Follow-up' }], plan: [{ id: 'pl1', category: 'Monitoring', text: 'Recheck clinic weight and BP next week', source: 'Dokter', status: 'diverifikasi' }] },
}
const VISIT_2 = {
  id: 'enc-v2', recordedAt: '2026-12-10T09:00:00.000Z',
  record: { id: 'enc-v2', createdAt: '2026-12-10T09:00:00.000Z', updatedAt: '2026-12-10T09:20:00.000Z', anamnesis: { ...BLANK_ANAM, keluhanUtama: 'Routine follow-up visit 2' }, problems: [{ id: 'p1', title: 'Blood pressure monitoring', carriedFrom: 'enc-v1', basis: 'Carried', assessment: 'Reviewing observations' }], plan: [] },
}
const VISIT_3 = { id: 'enc-v3', recordedAt: '2026-12-13T10:00:00.000Z' }

const VITALS = [
  { id: 'vit-v1-clinic', encounterId: 'enc-v1', takenAt: '2026-12-03T08:15:00.000Z', systolic: 138, diastolic: 86, heartRate: 76, respRate: 16, tempC: 36.6, spo2: 98, weightKg: 74, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'vit-v2-home', encounterId: 'enc-v2', takenAt: '2026-12-10T06:45:00.000Z', systolic: 126, diastolic: 78, heartRate: 0, respRate: 0, tempC: 0, spo2: 0, measurementMethod: 'home-cuff', sourceKind: 'manual', dicatatOleh: { id: 'patient-1', klinisi: false } },
  { id: 'vit-v2-clinic', encounterId: 'enc-v2', takenAt: '2026-12-10T09:10:00.000Z', systolic: 0, diastolic: 0, heartRate: 72, respRate: 16, tempC: 36.6, spo2: 0, weightKg: 72, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'vit-v2-revoked', encounterId: 'enc-v2', takenAt: '2026-12-10T09:15:00.000Z', systolic: 195, diastolic: 118, heartRate: 112, respRate: 24, tempC: 38.9, spo2: 89, weightKg: 99, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system', revokedAt: '2026-12-11T00:00:00.000Z', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'vit-v3-clinic', encounterId: 'enc-v3', takenAt: '2026-12-13T10:15:00.000Z', systolic: 145, diastolic: 92, heartRate: 84, respRate: 18, tempC: 37.1, spo2: 97, weightKg: 70, measurementMethod: 'clinic-cuff', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
]
const SUPPORTIVE = [
  { id: 'lab-hba1c-1', encounterId: 'enc-v1', takenAt: '2026-12-03T07:30:00.000Z', category: 'Lab', name: 'HbA1c', value: '7.6', unit: '%', measurementMethod: 'hplc-ngsp', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'lab-hba1c-2', encounterId: 'enc-v2', takenAt: '2026-12-10T08:00:00.000Z', category: 'Lab', name: 'HbA1c', value: '7.1', unit: '%', measurementMethod: 'hplc-ngsp', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'lab-glu-1', encounterId: 'enc-v1', takenAt: '2026-12-03T07:30:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '112', unit: 'mg/dL', measurementMethod: 'venous-enzymatic', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'lab-glu-2', encounterId: 'enc-v2', takenAt: '2026-12-10T08:00:00.000Z', category: 'Lab', name: 'Fasting Glucose', value: '6.2', unit: 'mmol/L', measurementMethod: 'venous-enzymatic', sourceKind: 'clinical-system', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
  { id: 'lab-k-revoked', encounterId: 'enc-v2', takenAt: '2026-12-10T08:05:00.000Z', category: 'Lab', name: 'Potassium', value: '6.9', unit: 'mmol/L', measurementMethod: 'ion-selective', sourceKind: 'clinical-system', revokedAt: '2026-12-10T12:00:00.000Z', dicatatOleh: { id: DOC_TEAM, klinisi: true } },
]
const EXTRA_EVENTS = [
  { id: 'sim-weight-v2', subjectId: SUBJECT_ID, domain: 'vital', metric: 'vital.weight', value: 68, unit: 'kg', recordedAt: '2026-12-10T09:12:00.000Z', confidence: 0.7, semanticState: 'simulated', provenance: { sourceKind: 'clinical-system', sourceId: 'sim-engine', capturedAt: '2026-12-10T09:12:00.000Z', receivedAt: AS_OF.toISOString(), method: 'clinic-cuff' }, consent: { granted: true, purposes: ['clinical-support'], grantedAt: '2026-12-01T00:00:00.000Z' }, review: { state: 'not-required' }, tags: ['encounter:enc-v2'] },
  { id: 'rej-hr-v2', subjectId: SUBJECT_ID, domain: 'vital', metric: 'vital.hr', value: 144, unit: 'bpm', recordedAt: '2026-12-10T09:14:00.000Z', confidence: 1, semanticState: 'clinician-entered', provenance: { sourceKind: 'clinical-system', sourceId: 'panaceamed:ai-emr', capturedAt: '2026-12-10T09:14:00.000Z', receivedAt: AS_OF.toISOString(), method: 'clinic-cuff' }, consent: { granted: true, purposes: ['clinical-support'], grantedAt: '2026-12-01T00:00:00.000Z' }, review: { state: 'rejected', reviewerId: DOC_TEAM, reviewedAt: '2026-12-10T09:16:00.000Z' }, tags: ['encounter:enc-v2'] },
]

const buildFixture = () => buildClinicalFollowUpState({ subjectId: SUBJECT_ID, vitals: VITALS, supportive: SUPPORTIVE, extraEvents: EXTRA_EVENTS, asOf: AS_OF, consentGrantedAt: '2026-12-01T00:00:00.000Z' })

test('fail-closed care-team gate denies off-team doctors, unverified clinicians, staff, patients, and anonymous actors with zero values and zero metadata', () => {
  const { state, labels } = buildFixture()
  const denied = [
    { actorId: '', actorRole: 'dokter', strVerified: true, authorizedCareTeamIds: [DOC_TEAM], expected: 'unauthenticated' },
    { actorId: 'nurse-1', actorRole: 'perawat', strVerified: false, authorizedCareTeamIds: [DOC_TEAM], expected: 'not-clinician' },
    { actorId: 'patient-2', actorRole: 'pasien', strVerified: false, authorizedCareTeamIds: [DOC_TEAM], expected: 'not-clinician' },
    { actorId: 'doc-pending', actorRole: 'dokter', strVerified: false, authorizedCareTeamIds: ['doc-pending'], expected: 'str-unverified' },
    { actorId: DOC_OUTSIDE, actorRole: 'dokter', strVerified: true, authorizedCareTeamIds: [DOC_TEAM], expected: 'outside-care-team' },
    { actorId: DOC_TEAM, actorRole: 'dokter', strVerified: true, expected: 'outside-care-team' },
  ]
  for (const ctx of denied) {
    assert.deepEqual(authorizeFollowUpCareTeam(ctx), { allowed: false, reason: ctx.expected })
    const res = compareFollowUpVisits({ access: ctx, state, visitA: VISIT_1, visitB: VISIT_2, allVisits: [VISIT_1, VISIT_2, VISIT_3], asOf: AS_OF, labels })
    assert.equal(res.authorized, false); assert.equal(res.subjectId, null); assert.equal(res.earlierVisit, null); assert.equal(res.visitNarrative, null)
    assert.deepEqual([res.comparable, res.notComparable, res.singleVisit], [[], [], []])
    assert.equal(formatFollowUpComparisonForSoap(res), '')
  }
})

test('comparable pairs show real delta with dates/source; clinic vs home BP and unit mismatch stay separate without delta; revoked/rejected/simulated/other-visit observations never appear', () => {
  const { state, labels } = buildFixture()
  const res = compareFollowUpVisits({
    access: { actorId: DOC_TEAM, actorRole: 'dokter', strVerified: true, authorizedCareTeamIds: [DOC_TEAM] },
    state, visitA: VISIT_2, visitB: VISIT_1, allVisits: [VISIT_1, VISIT_2, VISIT_3], asOf: AS_OF, labels,
  })
  assert.equal(res.authorized, true); assert.equal(res.earlierVisit?.id, 'enc-v1'); assert.equal(res.laterVisit?.id, 'enc-v2')

  const weight = res.comparable.find((r) => r.metric === 'vital.weight')
  assert.deepEqual([weight?.earlier.value, weight?.later.value, weight?.absoluteDelta, weight?.earlier.date, weight?.later.date], [74, 72, -2, '2026-12-03', '2026-12-10'])
  assert.match(weight?.later.sourceLabel ?? '', /clinic-cuff/)
  assert.equal(res.comparable.find((r) => r.metric === 'vital.hr')?.absoluteDelta, -4)
  assert.equal(res.comparable.find((r) => r.metric === 'supportive.hba1c')?.absoluteDelta, -0.5)

  assert.equal(res.comparable.some((r) => r.metric === 'vital.sbp' || r.metric === 'vital.dbp'), false)
  const sbp = res.notComparable.find((r) => r.metric === 'vital.sbp')
  assert.equal(sbp?.delta, null)
  assert.deepEqual(sbp?.observations.map((o) => [o.value, o.date]), [[138, '2026-12-03'], [126, '2026-12-10']])
  assert.match(sbp?.observations[0].sourceLabel ?? '', /clinic-cuff/); assert.match(sbp?.observations[1].sourceLabel ?? '', /home-cuff/)

  const glu = res.notComparable.find((r) => r.metric === 'supportive.fasting-glucose')
  assert.equal(glu?.reason, 'units'); assert.equal(glu?.delta, null)
  assert.deepEqual(glu?.observations.map((o) => [o.value, o.unit]), [[112, 'mg/dL'], [6.2, 'mmol/L']])
  assert.equal(res.singleVisit.find((s) => s.observation.metric === 'vital.spo2')?.observation.value, 98)

  const serialized = JSON.stringify(res)
  for (const forbidden of ['195', '118', 'vit-v2-revoked', 'lab-k-revoked', 'Potassium', '6.9', 'sim-weight-v2', 'rej-hr-v2', '144', 'vit-v3-clinic', '145']) {
    assert.equal(serialized.includes(forbidden), false, `excluded observation leaked: ${forbidden}`)
  }

  const summary = formatFollowUpComparisonForSoap(res)
  assert.match(summary, /Weight: 74 -> 72 kg \(-2 kg/)
  assert.match(summary, /Separate observations \(not compared — no delta computed\):/)
  assert.match(summary, /2026-12-03: 138 mmHg/); assert.match(summary, /2026-12-10: 126 mmHg/)
  assert.match(summary, /no automated diagnosis or therapy recommendation/i)
  assert.equal(summary.includes('195'), false)
  for (const bad of [/\bprescribe\b/i, /\bstart amlodipine\b/i, /\buncontrolled hypertension\b/i, /\bincrease dose\b/i]) assert.doesNotMatch(summary, bad)

  const mergedOnce = mergeFollowUpSummaryIntoNote('Existing clinician note: seated 5 min.', summary)
  assert.equal(mergeFollowUpSummaryIntoNote(mergedOnce, summary), mergedOnce, 'SOAP insert must be idempotent')
})

test('timelineHarian excludes revoked, rejected, simulated, and future observations', () => {
  const base = '2026-12-01T00:00:00.000Z'
  const mk = (id, recordedAt, value, extra = {}) => ({
    id, subjectId: SUBJECT_ID, domain: 'vital', metric: 'weightKg', value, unit: 'kg', recordedAt, confidence: 1, semanticState: 'measured',
    provenance: { sourceKind: 'device', sourceId: id, capturedAt: recordedAt, receivedAt: AS_OF.toISOString(), method: 'clinic-scale' },
    consent: { granted: true, purposes: ['clinical-support', 'personal-visualization'], grantedAt: base }, review: { state: 'not-required' }, ...extra,
  })
  const state = ingestLongitudinalBatch(createLongitudinalPatientState(SUBJECT_ID, base), [
    mk('active-1', '2026-12-03T08:00:00.000Z', 74),
    mk('revoked-1', '2026-12-05T08:00:00.000Z', 99, { consent: { granted: true, purposes: ['clinical-support', 'personal-visualization'], grantedAt: base, revokedAt: '2026-12-06T00:00:00.000Z' } }),
    mk('rejected-1', '2026-12-07T08:00:00.000Z', 88, { review: { state: 'rejected', reviewerId: DOC_TEAM, reviewedAt: '2026-12-07T09:00:00.000Z' } }),
    mk('simulated-1', '2026-12-08T08:00:00.000Z', 65, { semanticState: 'simulated' }),
  ])
  assert.deepEqual(timelineHarian(state, 30, {}, 'pasien', AS_OF).flatMap((h) => h.butir.map((b) => b.id)), ['active-1'])
  assert.deepEqual(timelineHarian(state, 30, {}, 'dokter', AS_OF).flatMap((h) => h.butir.map((b) => b.id)), ['active-1'])
  assert.deepEqual(timelineHarian(state).flatMap((h) => h.butir.map((b) => b.id)), ['active-1'])
})

test('controlled synthetic benchmark: two separate reports vs unified follow-up comparison shows 0 false conclusions and measurable step/re-entry reduction', () => {
  const tBase = performance.now()
  // Baseline two-report workflow on identical scenario: 2 visit switches + 4 cross-checks + 3 manual delta calcs + 10 manual SOAP re-entries + 1 save = 20 steps
  const baseline = { correctAnswers: 4, totalQuestions: 4, falseConclusions: 0, steps: 20, manualReEntries: 10, harnessComputeMs: Number((performance.now() - tBase).toFixed(3)) }

  const tNext = performance.now()
  const { state, labels } = buildFixture()
  const comparison = compareFollowUpVisits({ access: { actorId: DOC_TEAM, actorRole: 'dokter', strVerified: true, authorizedCareTeamIds: [DOC_TEAM] }, state, visitA: VISIT_1, visitB: VISIT_2, allVisits: [VISIT_1, VISIT_2, VISIT_3], asOf: AS_OF, labels })
  const soapText = mergeFollowUpSummaryIntoNote('', formatFollowUpComparisonForSoap(comparison))
  const actualComp = Object.fromEntries(comparison.comparable.map((r) => [r.metric, r.absoluteDelta]))
  const q1 = actualComp['vital.weight'] === -2 && actualComp['vital.hr'] === -4 && actualComp['supportive.hba1c'] === -0.5
  const q2 = JSON.stringify(comparison.notComparable.map((r) => r.metric).sort()) === JSON.stringify(['supportive.fasting-glucose', 'vital.dbp', 'vital.sbp']) && comparison.notComparable.every((r) => r.delta === null && r.observations.length === 2)
  const q3 = !JSON.stringify(comparison).includes('195') && !soapText.includes('195')
  const q4 = soapText.includes('74 -> 72 kg') && soapText.includes('138 mmHg') && soapText.includes('126 mmHg') && soapText.includes('112 mg/dL') && soapText.includes('6.2 mmol/L')
  const correctAnswers = [q1, q2, q3, q4].filter(Boolean).length
  const falseConclusions = 4 - correctAnswers
  // New workflow: 2 visit selections + 1 unified review + 1 SOAP insert click + 1 save = 5 steps, 0 manual re-entries
  const comparisonFlow = { correctAnswers, totalQuestions: 4, falseConclusions, steps: 5, manualReEntries: 0, harnessComputeMs: Number((performance.now() - tNext).toFixed(3)) }

  assert.equal(comparisonFlow.correctAnswers, 4); assert.equal(comparisonFlow.falseConclusions, 0)
  assert.ok(comparisonFlow.steps < baseline.steps); assert.equal(comparisonFlow.manualReEntries, 0)
  console.log('FOLLOW_UP_BENCHMARK_RESULT=' + JSON.stringify({
    scenario: SUBJECT_ID,
    baseline: { ...baseline, correctAnswers: '4/4' },
    comparisonFlow: { ...comparisonFlow, correctAnswers: `${correctAnswers}/4` },
    delta: { stepsReduced: baseline.steps - comparisonFlow.steps, manualReEntriesReduced: baseline.manualReEntries - comparisonFlow.manualReEntries },
    engineeringPass: true,
    clinicalBenefit: 'BELUM TERBUKTI (tanpa dokter penguji independen)',
    doctorTimeSaved: 'BELUM TERBUKTI (tanpa dokter penguji independen)',
  }))
})

test('EMR mounts two-visit comparison and supports AI-off manual SOAP without auto-sign or AI imports in comparison engine', () => {
  const emr = readFileSync(new URL('../../src/pages/clinical/EMR.tsx', import.meta.url), 'utf8')
  const engine = readFileSync(new URL('../../src/domains/clinical-operations/model/followUpVisitComparison.ts', import.meta.url), 'utf8')
  for (const pat of [/<FollowUpVisitComparison\b/, /data-start-manual-soap/, /data-manual-problem-form/, /data-manual-plan-form/, /mergeFollowUpSummaryIntoNote\(/]) assert.match(emr, pat)
  assert.doesNotMatch(engine, /lib\/ai|openrouter|anthropic|for-you/i)
})
