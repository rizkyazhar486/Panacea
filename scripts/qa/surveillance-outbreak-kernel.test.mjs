// Tests for surveillance, outbreak gating, aggregate release, and kernel-reuse audit:
//   T-EXP-02 kernel-reuse-audit.mjs
//   T-EXP-06 surveillanceContract.ts
//   T-EXP-08 aggregateReleaseGate.ts
//   T-EXP-10 epidemiology-surveillance/outbreakSurveillanceEngine.ts
// Positive + negative + boundary + paired + determinism + anti-reidentification coverage.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  validateSurveillanceContract,
  releaseAggregateCounts,
  canRecoverSuppressedSingleCell,
  MIN_ALLOWED_CELL_SIZE
} from '../../src/domains/governance/index.ts'
import { evaluateGatedOutbreakSurveillance } from '../../src/domains/epidemiology-surveillance/index.ts'
import { auditKernelReuse, stripLineAndBlockComments } from './kernel-reuse-audit.mjs'

const NOW = Date.parse('2026-12-21T10:00:00.000Z')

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

  for (const lane of ['B', 'D']) {
    assert.equal(validateSurveillanceContract(validSurveillance({ lane, aggregateReleaseGateRequired: false }), NOW).reason, 'aggregate-gate-required')
    assert.equal(validateSurveillanceContract(validSurveillance({ lane, aggregateReleaseGateRequired: true }), NOW).ok, true)
  }

  assert.equal(validateSurveillanceContract(validSurveillance({ consentRevocable: false }), NOW).reason, 'consent-not-revocable')
  assert.equal(validateSurveillanceContract(validSurveillance({ signalIsNotDiagnosis: false }), NOW).reason, 'signal-treated-as-diagnosis')
  assert.equal(validateSurveillanceContract(validSurveillance({ blindSpotsVisibleAsUnknown: false }), NOW).reason, 'blind-spots-not-visible')
  assert.equal(validateSurveillanceContract(validSurveillance({ retentionDays: 0 }), NOW).reason, 'invalid-retention')
})

// --- T-EXP-08: Aggregate Release Gate ---

test('aggregate_release_gate_supresi_primer_sekunder_dan_anti_reidentifikasi', () => {
  assert.equal(releaseAggregateCounts([{ cellKey: 'a', count: 10 }], { minCellSize: MIN_ALLOWED_CELL_SIZE - 1 }).reason, 'threshold-below-floor')

  assert.equal(
    releaseAggregateCounts([{ cellKey: 'a', count: 10, nested: { nik: 'SYNTH-ID-FORBIDDEN-KEY' } }]).reason,
    'individual-identifier-forbidden'
  )
  assert.equal(
    releaseAggregateCounts([{ cellKey: 'a', count: 10, patientId: 'pt-1' }]).reason,
    'individual-identifier-forbidden'
  )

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
  assert.equal(cells['district-b'].suppressed, false)
  assert.equal(cells['district-c'].suppressed, true)
  assert.equal(cells['district-c'].suppressionReason, 'secondary-complementary')
  assert.equal(cells['district-c'].count, null)
  assert.equal(cells['district-d'].count, 20)
  assert.equal(rel.publishedTotal, 30)
  assert.equal(canRecoverSuppressedSingleCell(rel), false)

  const smallPair = releaseAggregateCounts([
    { cellKey: 'a', count: 1 },
    { cellKey: 'b', count: 2 },
    { cellKey: 'c', count: 10 }
  ])
  assert.equal(smallPair.ok, true)
  assert.equal(smallPair.suppressedCellCount, 3)
  assert.equal(canRecoverSuppressedSingleCell(smallPair), false)

  const tiny = releaseAggregateCounts([
    { cellKey: 'a', count: 2 },
    { cellKey: 'b', count: 2 }
  ])
  assert.equal(tiny.ok, true)
  assert.equal(tiny.totalSuppressed, true)
  assert.equal(tiny.publishedTotal, null)
  assert.equal(canRecoverSuppressedSingleCell(tiny), false)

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
