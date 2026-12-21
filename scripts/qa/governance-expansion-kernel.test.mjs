// Tests for Horizon 2027 & Expansion Pathway canonical governance kernel:
//   T-H27-03 datasetProvenanceGate.ts
//   T-EXP-01 domainManifest.ts
//   T-EXP-02 kernel-reuse-audit.mjs
//   T-EXP-06 surveillanceContract.ts
//   T-EXP-07 blindSpotRegistry.ts
//   T-EXP-08 aggregateReleaseGate.ts
//   T-EXP-09 systemSafetyLedger.ts
//   T-EXP-10 epidemiology-surveillance/outbreakSurveillanceEngine.ts
// Strictly positive + negative + boundary + paired + determinism + anti-gaming coverage.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  validateDatasetProvenance,
  validateDatasetProvenanceRegistry,
  validateDomainManifest,
  validateDomainManifestCatalog,
  validateSurveillanceContract,
  evaluateBlindSpots,
  releaseAggregateCounts,
  canRecoverSuppressedSingleCell,
  MIN_ALLOWED_CELL_SIZE,
  createEmptySafetyLedger,
  appendPredictionOutcome,
  computeCalibrationReport,
  recordSafetyEvent,
  markSafetyEventReviewed,
  PROVENANCE_GATE_LIMIT
} from '../../src/domains/governance/index.ts'
import { evaluateGatedOutbreakSurveillance } from '../../src/domains/epidemiology-surveillance/index.ts'
import { auditKernelReuse, stripLineAndBlockComments } from './kernel-reuse-audit.mjs'

const NOW = Date.parse('2026-12-21T10:00:00.000Z')
const VALID_SHA = 'a'.repeat(64)

function validDataset(overrides = {}) {
  return {
    id: 'ds-synthetic-01',
    title: 'Synthetic Outpatient Fixture',
    source: 'https://example.org/fixtures/outpatient-v1',
    licenceKind: 'owner-internal-synthetic',
    licenceOrConsentScope: 'internal engineering QA only; synthetic identities',
    jurisdiction: 'ID',
    retrievedAt: '2026-12-20T09:00:00Z',
    sha256: VALID_SHA,
    intendedUseLimits: ['engineering tests only', 'not for clinical decisions'],
    truthClass: 'simulated',
    stewardDeclaration: {
      stewardId: 'steward-qa-01',
      statement: 'Confirmed synthetic data with no real patient identifiers.',
      declaredAt: '2026-12-20T10:00:00Z'
    },
    ...overrides
  }
}

function validManifest(overrides = {}) {
  return {
    id: 'outpatient-encounter',
    name: 'Longitudinal Clinical Encounter Orchestrator',
    ring: 0,
    evidenceLevel: 'E2',
    namedUsers: ['primary-care clinician', 'outpatient'],
    realProblem: 'Fragmented history and lab return across visits',
    lawfulSources: [validDataset()],
    kernelReuse: {
      identity: 'src/shared/kernel/personalHealthStorageScope.ts',
      consent: 'src/domains/privacy',
      provenance: 'src/domains/governance/datasetProvenanceGate.ts',
      time: 'src/shared/kernel/isoTimestamp.ts',
      units: 'src/lib/oxygenContentConventions.ts',
      noNewSilo: true
    },
    outcomeMeasure: {
      metric: 'median time from visit start to reconciled lab state',
      baseline: 'manual chart lookup',
      target: '25% faster without missing provenance',
      comparison: 'same clinician cohort before vs after',
      falsifiable: true
    },
    killCriterion: 'Stop expansion if provenance coverage drops below 100% or task success regresses',
    abuseHarmReview: {
      assessedAt: '2026-12-20T11:00:00Z',
      risks: ['stale lab displayed as current'],
      mitigations: ['blind-spot registry marks stale as unknown']
    },
    exitPath: {
      exportSupported: true,
      revocationSupported: true,
      verifiedByTest: 'scripts/qa/governance-expansion-kernel.test.mjs'
    },
    ...overrides
  }
}

function validSurveillance(overrides = {}) {
  return {
    id: 'surv-lane-a-01',
    lane: 'A',
    purpose: 'Personal longitudinal vital-trend observability',
    dataHolder: 'the person',
    consentScopePerPurpose: 'self-monitoring-only',
    consentRevocable: true,
    revocationVerifiedByTest: 'scripts/qa/care-consent-revocation.test.mjs',
    retentionDays: 365,
    deletionMechanism: 'crypto-shred user DEK and purge raw records',
    blindSpotsVisibleAsUnknown: true,
    accessLineageReadableByPerson: true,
    aggregateReleaseGateRequired: false,
    signalIsNotDiagnosis: true,
    exitExportSupported: true,
    redLines: {
      covertTracking: false,
      pricingOrDenyingCare: false,
      mandatedMonitoring: false,
      unreviewedIndividualAuthorityReporting: false
    },
    reviewedAt: '2026-12-20T12:00:00Z',
    ...overrides
  }
}

// --- T-H27-03: Dataset Provenance Gate ---

test('provenance_gate_menerima_rekord_sah_dan_menyatakan_batas_hukum', () => {
  const res = validateDatasetProvenance(validDataset(), NOW)
  assert.equal(res.ok, true)
  assert.equal(res.legallyCertified, false)
  assert.equal(res.humanReverificationRequired, false)
  assert.equal(res.limit, PROVENANCE_GATE_LIMIT)
  assert.equal(Object.isFrozen(res.record), true)
})

test('provenance_gate_menolak_hash_huruf_besar_tanggal_masa_depan_dan_steward_hilang', () => {
  assert.equal(validateDatasetProvenance(validDataset({ sha256: 'A'.repeat(64) }), NOW).reason, 'invalid-sha256')
  assert.equal(validateDatasetProvenance(validDataset({ sha256: 'abc123' }), NOW).reason, 'invalid-sha256')
  assert.equal(validateDatasetProvenance(validDataset({ retrievedAt: '2026-12-21T10:00:00.001Z' }), NOW).reason, 'retrieved-in-future')
  assert.equal(validateDatasetProvenance(validDataset({ retrievedAt: '2026-12-20' }), NOW).reason, 'invalid-retrieved-at')
  assert.equal(validateDatasetProvenance(validDataset({ intendedUseLimits: [] }), NOW).reason, 'missing-intended-use-limits')
  assert.equal(validateDatasetProvenance(validDataset({ stewardDeclaration: null }), NOW).reason, 'invalid-steward-declaration')
  assert.equal(validateDatasetProvenance(validDataset({ truthClass: 'guessed' }), NOW).reason, 'invalid-truth-class')
  assert.equal(validateDatasetProvenance(validDataset({ licenceKind: 'scraped' }), NOW).reason, 'invalid-licence-kind')
  assert.equal(validateDatasetProvenance(validDataset({ source: '   ' }), NOW).reason, 'missing-field')
  assert.equal(validateDatasetProvenance(validDataset(), Number.NaN).reason, 'invalid-input')
})

test('provenance_gate_batas_tepat_waktu_dan_registry_menolak_id_ganda', () => {
  const exactNow = validateDatasetProvenance(validDataset({ retrievedAt: '2026-12-21T10:00:00.000Z' }), NOW)
  assert.equal(exactNow.ok, true)
  const dup = validateDatasetProvenanceRegistry([validDataset(), validDataset()], NOW)
  assert.equal(dup.ok, false)
  assert.equal(dup.reason, 'duplicate-dataset-id')
  const pair = validateDatasetProvenanceRegistry([validDataset({ id: 'ds-b' }), validDataset({ id: 'ds-a' })], NOW)
  assert.equal(pair.ok, true)
  assert.deepEqual(pair.ids, ['ds-a', 'ds-b'])
})

// --- T-EXP-01: Domain Manifest ---

test('domain_manifest_menerima_kontrak_sah_dan_menolak_silo_baru_serta_non_falsifiable', () => {
  assert.equal(validateDomainManifest(validManifest(), NOW).ok, true)
  assert.equal(
    validateDomainManifest(validManifest({ kernelReuse: { ...validManifest().kernelReuse, noNewSilo: false } }), NOW).reason,
    'new-silo-forbidden'
  )
  assert.equal(
    validateDomainManifest(validManifest({ outcomeMeasure: { ...validManifest().outcomeMeasure, falsifiable: false } }), NOW).reason,
    'not-falsifiable'
  )
  assert.equal(
    validateDomainManifest(validManifest({ exitPath: { ...validManifest().exitPath, revocationSupported: false } }), NOW).reason,
    'exit-path-incomplete'
  )
  assert.equal(validateDomainManifest(validManifest({ ring: 6 }), NOW).reason, 'invalid-ring')
  assert.equal(validateDomainManifest(validManifest({ id: 'Bad_ID' }), NOW).reason, 'missing-field')
  assert.equal(validateDomainManifest(validManifest({ lawfulSources: [] }), NOW).reason, 'missing-lawful-sources')
  assert.equal(
    validateDomainManifest(validManifest({ lawfulSources: [validDataset({ sha256: 'bad' })] }), NOW).reason,
    'invalid-lawful-source'
  )
})

test('domain_manifest_catalog_menegakkan_gerbang_progresi_ring_e2', () => {
  const blocked = validateDomainManifestCatalog([
    validManifest({ id: 'ring0', ring: 0, evidenceLevel: 'E1' }),
    validManifest({ id: 'ring1', ring: 1, evidenceLevel: 'E1' })
  ], NOW)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'ring-expansion-blocked')

  const allowed = validateDomainManifestCatalog([
    validManifest({ id: 'ring0', ring: 0, evidenceLevel: 'E2' }),
    validManifest({ id: 'ring1', ring: 1, evidenceLevel: 'E1' })
  ], NOW)
  assert.equal(allowed.ok, true)
  assert.deepEqual(allowed.rings, [0, 1])

  // E0 ideation in ring 1 is allowed even when ring 0 is still E1.
  const ideaOnly = validateDomainManifestCatalog([
    validManifest({ id: 'ring0', ring: 0, evidenceLevel: 'E1' }),
    validManifest({ id: 'ring1', ring: 1, evidenceLevel: 'E0' })
  ], NOW)
  assert.equal(ideaOnly.ok, true)
})

// --- T-EXP-06: Surveillance Contract ---

test('surveillance_contract_memblokir_semua_garis_merah_dan_mewajibkan_aggregate_gate_b_d', () => {
  assert.equal(validateSurveillanceContract(validSurveillance(), NOW).ok, true)

  for (const redFlag of ['covertTracking', 'pricingOrDenyingCare', 'mandatedMonitoring', 'unreviewedIndividualAuthorityReporting']) {
    const res = validateSurveillanceContract(
      validSurveillance({ redLines: { ...validSurveillance().redLines, [redFlag]: true } }),
      NOW
    )
    assert.equal(res.ok, false)
    assert.equal(res.reason, 'red-line-violation', `red line ${redFlag} must fail closed`)
  }

  // Paired test for Lane B & D requiring aggregateReleaseGateRequired: true.
  for (const lane of ['B', 'D']) {
    assert.equal(validateSurveillanceContract(validSurveillance({ lane, aggregateReleaseGateRequired: false }), NOW).reason, 'aggregate-gate-required')
    assert.equal(validateSurveillanceContract(validSurveillance({ lane, aggregateReleaseGateRequired: true }), NOW).ok, true)
  }

  assert.equal(validateSurveillanceContract(validSurveillance({ consentRevocable: false }), NOW).reason, 'consent-not-revocable')
  assert.equal(validateSurveillanceContract(validSurveillance({ signalIsNotDiagnosis: false }), NOW).reason, 'signal-treated-as-diagnosis')
  assert.equal(validateSurveillanceContract(validSurveillance({ blindSpotsVisibleAsUnknown: false }), NOW).reason, 'blind-spots-not-visible')
  assert.equal(validateSurveillanceContract(validSurveillance({ retentionDays: 0 }), NOW).reason, 'invalid-retention')
})

// --- T-EXP-07: Blind-Spot Registry ---

test('blind_spot_registry_membedakan_fresh_delayed_stale_missing_future_dan_unit_salah', () => {
  const specs = [
    { signalId: 'hr', organSystem: 'cardiovascular', source: 'watch', unit: 'bpm', freshWithinMs: 30_000, delayedWithinMs: 120_000 },
    { signalId: 'spo2', organSystem: 'respiratory', source: 'oximeter', unit: '%', freshWithinMs: 30_000, delayedWithinMs: 120_000 },
    { signalId: 'temp', organSystem: 'systemic', source: 'thermometer', unit: 'C', freshWithinMs: 30_000, delayedWithinMs: 120_000 },
    { signalId: 'glucose', organSystem: 'endocrine', source: 'cgm', unit: 'mg/dL', freshWithinMs: 30_000, delayedWithinMs: 120_000 },
    { signalId: 'bp', organSystem: 'cardiovascular', source: 'cuff', unit: 'mmHg', freshWithinMs: 30_000, delayedWithinMs: 120_000 },
    { signalId: 'resp', organSystem: 'respiratory', source: 'belt', unit: 'brpm', freshWithinMs: 30_000, delayedWithinMs: 120_000 }
  ]
  const obs = [
    { signalId: 'hr', value: 68, unit: 'bpm', observedAt: new Date(NOW - 30_000).toISOString() },      // exact boundary: fresh
    { signalId: 'spo2', value: 98, unit: '%', observedAt: new Date(NOW - 30_001).toISOString() },     // 1 ms past fresh: delayed
    { signalId: 'temp', value: 36.7, unit: 'C', observedAt: new Date(NOW - 120_001).toISOString() },  // 1 ms past delayed: stale (value -> null!)
    // glucose missing -> missing (value -> null, NEVER 0!)
    { signalId: 'bp', value: 120, unit: 'mmHg', observedAt: new Date(NOW + 5_000).toISOString() },    // future -> rejected
    { signalId: 'resp', value: 14, unit: 'bpm', observedAt: new Date(NOW - 1_000).toISOString() }     // unit mismatch -> rejected
  ]
  const report = evaluateBlindSpots(specs, obs, NOW)
  assert.equal(report.ok, true)
  const byId = Object.fromEntries(report.slots.map((s) => [s.signalId, s]))
  assert.equal(byId.hr.status, 'fresh')
  assert.equal(byId.hr.value, 68)
  assert.equal(byId.spo2.status, 'delayed')
  assert.equal(byId.spo2.value, 98)
  assert.equal(byId.temp.status, 'stale')
  assert.equal(byId.temp.value, null)
  assert.equal(byId.temp.truthClass, 'unknown')
  assert.equal(byId.glucose.status, 'missing')
  assert.equal(byId.glucose.value, null)
  assert.equal(byId.bp.status, 'invalid-future')
  assert.equal(byId.bp.value, null)
  assert.equal(byId.resp.status, 'invalid-value')
  assert.equal(byId.resp.value, null)
  assert.equal(report.freshCount, 1)
  assert.equal(report.delayedCount, 1)
  assert.equal(report.staleCount, 1)
  assert.equal(report.missingCount, 1)
  assert.equal(report.invalidCount, 2)
  assert.equal(report.blindSpotCount, 4)
  assert.equal(report.freshCoverageRatio, 0.1667)
})

// --- T-EXP-08: Aggregate Release Gate ---

test('aggregate_release_gate_supresi_primer_sekunder_dan_anti_reidentifikasi', () => {
  // Floor enforcement
  assert.equal(releaseAggregateCounts([{ cellKey: 'a', count: 10 }], { minCellSize: MIN_ALLOWED_CELL_SIZE - 1 }).reason, 'threshold-below-floor')

  // Deep forbidden individual identifier rejection
  assert.equal(
    releaseAggregateCounts([{ cellKey: 'a', count: 10, nested: { nik: 'SYNTH-ID-FORBIDDEN-KEY' } }]).reason,
    'individual-identifier-forbidden'
  )
  assert.equal(
    releaseAggregateCounts([{ cellKey: 'a', count: 10, patientId: 'pt-1' }]).reason,
    'individual-identifier-forbidden'
  )

  // Single small cell triggers secondary complementary suppression of next smallest positive cell!
  const rel = releaseAggregateCounts([
    { cellKey: 'district-a', count: 2 },
    { cellKey: 'district-b', count: 0 },
    { cellKey: 'district-c', count: 8 },
    { cellKey: 'district-d', count: 20 }
  ])
  assert.equal(rel.ok, true)
  const cells = Object.fromEntries(rel.cells.map((c) => [c.cellKey, c]))
  assert.equal(cells['district-a'].suppressed, true)
  assert.equal(cells['district-a'].suppressionReason, 'primary-small-cell')
  assert.equal(cells['district-a'].count, null)
  // Zero cell must NOT be used to mask district-a!
  assert.equal(cells['district-b'].suppressed, false)
  assert.equal(cells['district-c'].suppressed, true)
  assert.equal(cells['district-c'].suppressionReason, 'secondary-complementary')
  assert.equal(cells['district-c'].count, null)
  assert.equal(cells['district-d'].count, 20)
  assert.equal(rel.publishedTotal, 30)
  assert.equal(canRecoverSuppressedSingleCell(rel), false)

  // Two small cells summing < minCellSize also pull a third positive cell or suppress total!
  const smallPair = releaseAggregateCounts([
    { cellKey: 'a', count: 1 },
    { cellKey: 'b', count: 2 },
    { cellKey: 'c', count: 10 }
  ])
  assert.equal(smallPair.ok, true)
  assert.equal(smallPair.suppressedCellCount, 3)
  assert.equal(canRecoverSuppressedSingleCell(smallPair), false)

  // Total < minCellSize must suppress total too.
  const tiny = releaseAggregateCounts([
    { cellKey: 'a', count: 2 },
    { cellKey: 'b', count: 2 }
  ])
  assert.equal(tiny.ok, true)
  assert.equal(tiny.totalSuppressed, true)
  assert.equal(tiny.publishedTotal, null)
  assert.equal(canRecoverSuppressedSingleCell(tiny), false)

  // Sabotage check on detector: if someone returned only 1 suppressed cell with publishedTotal, detector catches it.
  assert.equal(
    canRecoverSuppressedSingleCell({
      ok: true,
      minCellSize: 5,
      publishedTotal: 12,
      totalSuppressed: false,
      suppressedCellCount: 1,
      cells: [
        { cellKey: 'a', count: null, suppressed: true, suppressionReason: 'primary-small-cell' },
        { cellKey: 'b', count: 10, suppressed: false, suppressionReason: 'none' }
      ],
      individualLevelOutputPermitted: false,
      signalIsNotDiagnosis: true
    }),
    true
  )
})

// --- T-EXP-09: System-Safety Ledger ---

test('system_safety_ledger_menyimpan_bulan_buruk_dan_menolak_reviewer_ai', () => {
  let ledger = createEmptySafetyLedger()
  const p1 = appendPredictionOutcome(ledger, {
    id: 'pred-1', period: '2026-10', modelId: 'drift-v1', predictedValue: 0.2, observedValue: 0, unit: 'prob', probabilityRange01: true, recordedAt: '2026-10-15T00:00:00Z'
  }, NOW)
  assert.equal(p1.ok, true)
  ledger = p1.ledger

  const p2 = appendPredictionOutcome(ledger, {
    id: 'pred-2', period: '2026-11', modelId: 'drift-v1', predictedValue: 0.9, observedValue: 0, unit: 'prob', probabilityRange01: true, recordedAt: '2026-11-15T00:00:00Z'
  }, NOW)
  assert.equal(p2.ok, true)
  ledger = p2.ledger

  // Invalid probability range rejected
  assert.equal(
    appendPredictionOutcome(ledger, {
      id: 'pred-bad', period: '2026-12', modelId: 'drift-v1', predictedValue: 1.2, observedValue: 0, unit: 'prob', probabilityRange01: true, recordedAt: '2026-12-01T00:00:00Z'
    }, NOW).reason,
    'probability-out-of-range'
  )

  const cal = computeCalibrationReport(ledger)
  assert.equal(cal.totalEntries, 2)
  assert.equal(cal.badPeriodsPreserved, true)
  assert.deepEqual(cal.periods.map((p) => p.period), ['2026-10', '2026-11'])
  // Brier: (0.2^2 + 0.9^2) / 2 = (0.04 + 0.81) / 2 = 0.425
  assert.equal(cal.overallBrierScore, 0.425)
  assert.equal(cal.periods[1].brierScore, 0.81)

  // Adverse event cannot start pre-reviewed.
  assert.equal(
    recordSafetyEvent(ledger, {
      id: 'ev-1', occurredAt: '2026-12-10T08:00:00Z', severity: 'near-miss', summary: 'Late sync warning', status: 'reviewed'
    }, NOW).reason,
    'human-reviewer-required'
  )

  const evRes = recordSafetyEvent(ledger, {
    id: 'ev-1', occurredAt: '2026-12-10T08:00:00Z', severity: 'near-miss', summary: 'Late sync warning'
  }, NOW)
  assert.equal(evRes.ok, true)
  const beforeReview = evRes.ledger

  // AI reviewer names rejected; human reviewer accepted (immutably).
  for (const aiName of ['ai-safety-bot', 'Gemini Helium', 'claude-code', 'agent_01', 'llm:reviewer']) {
    assert.equal(markSafetyEventReviewed(beforeReview, 'ev-1', aiName, '2026-12-11T09:00:00Z', NOW).reason, 'ai-reviewer-forbidden')
  }
  const reviewed = markSafetyEventReviewed(beforeReview, 'ev-1', 'dr. Sari Kusuma', '2026-12-11T09:00:00Z', NOW)
  assert.equal(reviewed.ok, true)
  assert.equal(beforeReview.events[0].status, 'open')
  assert.equal(reviewed.ledger.events[0].status, 'reviewed')
  assert.equal(reviewed.ledger.events[0].humanReviewerId, 'dr. Sari Kusuma')
})

// --- T-EXP-02: Kernel-Reuse Silo Audit ---

test('kernel_reuse_audit_mengabaikan_komentar_dan_mendeteksi_silo_di_engine', () => {
  const cleaned = stripLineAndBlockComments('// localStorage.getItem("x")\n/* indexedDB.open("y") */\nconst ok = 1')
  assert.equal(cleaned.includes('localStorage'), false)
  assert.equal(cleaned.includes('indexedDB'), false)

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'panacea-kernel-audit-'))
  try {
    fs.mkdirSync(path.join(tmpDir, 'src/domains/demo/engine'), { recursive: true })
    fs.mkdirSync(path.join(tmpDir, 'src/domains/demo/adapters'), { recursive: true })
    fs.mkdirSync(path.join(tmpDir, 'src/pages'), { recursive: true })
    fs.writeFileSync(path.join(tmpDir, 'src/domains/demo/engine/bad.ts'), 'export const x = () => localStorage.getItem("silo")\n')
    fs.writeFileSync(path.join(tmpDir, 'src/domains/demo/adapters/ok.ts'), 'export const y = () => localStorage.getItem("canon")\n')
    fs.writeFileSync(path.join(tmpDir, 'src/pages/Page.tsx'), '// sessionStorage.setItem("c","1")\nexport const P = () => indexedDB.open("p")\n')

    const r1 = auditKernelReuse(tmpDir)
    const r2 = auditKernelReuse(tmpDir)
    assert.deepEqual(r1, r2)
    assert.equal(r1.engineOrModelSiloCount, 1)
    assert.equal(r1.countsByLayer.adapter, 1)
    assert.equal(r1.uiOrPageSiloCount, 1)
    assert.equal(r1.countsByApi.localStorage, 2)
    assert.equal(r1.countsByApi.indexedDB, 1)
    assert.equal(r1.countsByApi.sessionStorage, 0)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

// --- T-EXP-10: Gated Outbreak Surveillance Engine ---

function validLaneBContract(overrides = {}) {
  return validSurveillance({
    id: 'surv-lane-b-outbreak-01',
    lane: 'B',
    purpose: 'Aggregate syndromic outbreak surveillance for public health epidemiologists',
    dataHolder: 'authorized public health unit',
    consentScopePerPurpose: 'aggregate-public-health-only',
    aggregateReleaseGateRequired: true,
    ...overrides
  })
}

test('outbreak_surveillance_mendeteksi_klaster_kritis_agregat_preliminary_dan_deterministik', () => {
  const input = {
    contract: validLaneBContract(),
    strata: [
      { facilityKey: 'fac-alpha', totalCases: 6, highFeverCases: 5, respiratorySyndromeCases: 5 },
      { facilityKey: 'fac-beta', totalCases: 10, highFeverCases: 1, respiratorySyndromeCases: 2 }
    ],
    nowMs: NOW
  }
  const r1 = evaluateGatedOutbreakSurveillance(input)
  const r2 = evaluateGatedOutbreakSurveillance(input)
  assert.deepEqual(r1, r2)
  assert.equal(r1.ok, true)
  assert.equal(r1.epidemiologicalRiskLevel, 'OUTBREAK_WARNING_CRITICAL')
  assert.equal(r1.publishedTotalCases, 16)
  assert.equal(r1.totalSuppressed, false)
  assert.equal(r1.suppressedFacilityCount, 0)
  assert.equal(r1.fhirDiagnosticReportResource.status, 'preliminary')
  assert.equal(r1.isClinicallyAuthoritative, false)
  assert.equal(r1.signalIsNotDiagnosis, true)
  assert.equal(r1.individualLevelOutputPermitted, false)
  assert.equal(r1.clinicallyReviewed, false)
})

test('outbreak_surveillance_menekan_sel_kecil_dan_mitra_komplementer_serta_mencegah_bocor_klaster', () => {
  const res = evaluateGatedOutbreakSurveillance({
    contract: validLaneBContract(),
    strata: [
      { facilityKey: 'fac-small', totalCases: 3, highFeverCases: 3, respiratorySyndromeCases: 3 },
      { facilityKey: 'fac-partner', totalCases: 7, highFeverCases: 0, respiratorySyndromeCases: 0 },
      { facilityKey: 'fac-large', totalCases: 20, highFeverCases: 10, respiratorySyndromeCases: 4 }
    ],
    nowMs: NOW
  })
  assert.equal(res.ok, true)
  const byFac = Object.fromEntries(res.strata.map((s) => [s.facilityKey, s]))
  assert.equal(byFac['fac-small'].suppressed, true)
  assert.equal(byFac['fac-small'].totalCases, null)
  assert.equal(byFac['fac-small'].highFeverCases, null)
  assert.equal(byFac['fac-small'].respiratorySyndromeCases, null)
  assert.equal(byFac['fac-small'].riskLevel, 'SUPPRESSED_BELOW_THRESHOLD')
  assert.equal(byFac['fac-partner'].suppressed, true)
  assert.equal(byFac['fac-partner'].suppressionReason, 'secondary-complementary')
  assert.equal(byFac['fac-large'].suppressed, false)
  assert.equal(byFac['fac-large'].riskLevel, 'CLUSTER_WATCH')
  assert.equal(res.epidemiologicalRiskLevel, 'CLUSTER_WATCH')
  assert.equal(res.publishedTotalCases, 30)
})

test('outbreak_surveillance_menolak_patient_id_lane_a_min_cell_dibawah_5_dan_subcount_melebihi_total', () => {
  const validStrata = [
    { facilityKey: 'fac-alpha', totalCases: 6, highFeverCases: 5, respiratorySyndromeCases: 5 }
  ]
  assert.equal(
    evaluateGatedOutbreakSurveillance({
      contract: validSurveillance({ lane: 'A', aggregateReleaseGateRequired: false }),
      strata: validStrata,
      nowMs: NOW
    }).reason,
    'lane-b-required'
  )
  assert.equal(
    evaluateGatedOutbreakSurveillance({
      contract: validLaneBContract({ redLines: { ...validLaneBContract().redLines, covertTracking: true } }),
      strata: validStrata,
      nowMs: NOW
    }).reason,
    'invalid-surveillance-contract'
  )
  assert.equal(
    evaluateGatedOutbreakSurveillance({
      contract: validLaneBContract(),
      strata: [{ facilityKey: 'fac-alpha', totalCases: 6, highFeverCases: 5, respiratorySyndromeCases: 5, patientId: 'P-1' }],
      nowMs: NOW
    }).reason,
    'individual-identifier-forbidden'
  )
  assert.equal(
    evaluateGatedOutbreakSurveillance({
      contract: validLaneBContract(),
      strata: validStrata,
      minCellSize: 4,
      nowMs: NOW
    }).reason,
    'threshold-below-floor'
  )
  assert.equal(
    evaluateGatedOutbreakSurveillance({
      contract: validLaneBContract(),
      strata: [{ facilityKey: 'fac-alpha', totalCases: 6, highFeverCases: 7, respiratorySyndromeCases: 2 }],
      nowMs: NOW
    }).reason,
    'invalid-stratum'
  )
})

