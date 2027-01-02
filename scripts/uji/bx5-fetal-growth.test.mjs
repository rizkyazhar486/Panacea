import assert from 'node:assert/strict'
import test from 'node:test'

import {
  evaluateHadlockFetalGrowth,
  evaluateSerialFetalGrowthVelocity,
  HADLOCK_ONE_SD_PERCENT,
  WHO_REFERENCE_FORMULA_NOTE,
} from '../../src/domains/body-exposure/engine/fetalGrowthEngine.ts'

/**
 * Published anchors, WHO fetal growth chart for estimated fetal weight regardless of
 * fetal sex (Kiserud T, et al. PLoS Med. 2017;14(1):e1002220, Table 11, PMID 28118360).
 * Grams at 32+0 weeks. Kept here so the engine can never again be asserted against a
 * reference curve it invented.
 */
const WHO_EFW_32W = Object.freeze({ p10: 1635, p25: 1757, p50: 1901, p75: 2047, p90: 2187 })

const SCAN_32W = Object.freeze({ gestationalAgeWeeks: 32, bpdCm: 8.2, hcCm: 29.5, acCm: 28.0, flCm: 6.2 })
const SCAN_28W = Object.freeze({ gestationalAgeWeeks: 28, bpdCm: 7.2, hcCm: 26.2, acCm: 24.0, flCm: 5.3 })

test('BX-5 1. Golden case: 32-week biometry computes the Hadlock EFW with its stated uncertainty', () => {
  const scan32 = evaluateHadlockFetalGrowth(SCAN_32W)
  assert.strictEqual(scan32.ok, true)
  assert.strictEqual(scan32.efwGrams, 1924.69)
  assert.strictEqual(scan32.oneSdPercent, HADLOCK_ONE_SD_PERCENT)
  assert.strictEqual(scan32.oneSdGrams, 144.35)
  assert.strictEqual(scan32.truthClass, 'derived')
  assert.match(scan32.formula, /log10\(EFW\) = 1\.3596/)
  assert.strictEqual(scan32.referenceFormulaNote, WHO_REFERENCE_FORMULA_NOTE)
  assert.deepStrictEqual(scan32.source.pmids, ['3881966', '28118360'])
})

test('BX-5 2. The engine states a weight and refuses to state a percentile or a growth class', () => {
  const scan32 = evaluateHadlockFetalGrowth(SCAN_32W)
  assert.strictEqual(scan32.ok, true)
  for (const forbidden of ['percentile', 'zScore', 'classification', 'referenceMedianGrams']) {
    assert.strictEqual(
      forbidden in scan32,
      false,
      `${forbidden} belongs to the published percentile tables, not to this engine`,
    )
  }
})

test('BX-5 3. The 32-week golden EFW sits between the published WHO p50 and p75, not above p90', () => {
  const scan32 = evaluateHadlockFetalGrowth(SCAN_32W)
  assert.strictEqual(scan32.ok, true)
  assert.strictEqual(scan32.efwGrams > WHO_EFW_32W.p50, true)
  assert.strictEqual(scan32.efwGrams < WHO_EFW_32W.p75, true)
  assert.strictEqual(scan32.efwGrams < WHO_EFW_32W.p90, true)
})

test('BX-5 4. Paired serial velocity: 28w -> 32w gives grams per day and rejects reversed scan order', () => {
  const vel = evaluateSerialFetalGrowthVelocity(SCAN_28W, SCAN_32W)
  assert.strictEqual(vel.ok, true)
  assert.strictEqual(vel.intervalWeeks, 4)
  assert.strictEqual(vel.gramsPerDay > 20, true)
  assert.strictEqual('deltaZScore' in vel, false)

  const reversed = evaluateSerialFetalGrowthVelocity(SCAN_32W, SCAN_28W)
  assert.strictEqual(reversed.ok, false)
  assert.strictEqual(reversed.reason, 'non-chronological-scans')
})

test('BX-5 5. Boundary +-epsilon on gestational age [14, 40] weeks and invalid inputs fail closed', () => {
  const eps = 1e-4
  const at14 = evaluateHadlockFetalGrowth({ gestationalAgeWeeks: 14, bpdCm: 2.8, hcCm: 10.0, acCm: 8.5, flCm: 1.5 })
  assert.strictEqual(at14.ok, true)

  const below14 = evaluateHadlockFetalGrowth({ gestationalAgeWeeks: 14 - eps, bpdCm: 2.8, hcCm: 10.0, acCm: 8.5, flCm: 1.5 })
  assert.strictEqual(below14.ok, false)
  assert.strictEqual(below14.reason, 'gestational-age-out-of-range')

  const above40 = evaluateHadlockFetalGrowth({ gestationalAgeWeeks: 40 + eps, bpdCm: 9.5, hcCm: 34.0, acCm: 34.0, flCm: 7.5 })
  assert.strictEqual(above40.ok, false)
  assert.strictEqual(above40.reason, 'gestational-age-out-of-range')

  const notFinite = evaluateHadlockFetalGrowth({ gestationalAgeWeeks: 32, bpdCm: Number.NaN, hcCm: 29.5, acCm: 28.0, flCm: 6.2 })
  assert.strictEqual(notFinite.ok, false)
  assert.strictEqual(notFinite.reason, 'invalid-input')

  const outOfBounds = evaluateHadlockFetalGrowth({ gestationalAgeWeeks: 32, bpdCm: 8.2, hcCm: 29.5, acCm: 60, flCm: 6.2 })
  assert.strictEqual(outOfBounds.ok, false)
  assert.strictEqual(outOfBounds.reason, 'invalid-input')
})
