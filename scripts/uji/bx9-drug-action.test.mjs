import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DRUG_MULTISCALE_TARGET_TABLE,
  evaluateMultiscaleDrugAction,
} from '../../src/domains/body-exposure/engine/drugActionEngine.ts'

// Tabel bawaan belum terverifikasi (lihat header drugActionEngine.ts): engine harus menolak, bukan
// menghitung okupansi dari Ki/EC50 tanpa sumber. Matematika Hill-Langmuir diuji dengan baris FIXTURE
// uji yang ditandai terverifikasi — nilainya bukan klaim farmakologi.
const fixtureSource = Object.freeze({ citation: 'test fixture', pmid: '0', verifiedFrom: 'reference-table', tableVerified: true })
const fixture = (id, unit, ec50) => Object.freeze({
  ...DRUG_MULTISCALE_TARGET_TABLE[id],
  canonicalConcUnit: unit,
  referenceEc50OrKi: ec50,
  source: fixtureSource,
})
const TABLE = Object.freeze({
  'metoprolol-beta1-antagonist': fixture('metoprolol-beta1-antagonist', 'nM', 47),
  'furosemide-nkcc2-inhibitor': fixture('furosemide-nkcc2-inhibitor', 'uM', 10),
  'lisinopril-ace-inhibitor': fixture('lisinopril-ace-inhibitor', 'nM', 1.2),
})

test('BX-9 0. Regression: shipped table is unverified, every drug fails closed with source-not-verified', () => {
  for (const [drugId, row] of Object.entries(DRUG_MULTISCALE_TARGET_TABLE)) {
    const res = evaluateMultiscaleDrugAction({ drugId, concentration: row.referenceEc50OrKi, unit: row.canonicalConcUnit })
    assert.strictEqual(res.ok, false, drugId)
    assert.strictEqual(res.reason, 'source-not-verified', drugId)
    assert.strictEqual('fractionalOccupancy' in res, false, `${drugId} must not return an occupancy`)
  }
  assert.strictEqual(DRUG_MULTISCALE_TARGET_TABLE['metoprolol-beta1-antagonist'].source.tableVerified, false)
  assert.strictEqual(DRUG_MULTISCALE_TARGET_TABLE['metoprolol-beta1-antagonist'].source.verifiedFrom, 'unverified')
})

test('BX-9 1. Golden case (fixture row): concentration equal to EC50/Ki yields exactly 0.50 occupancy and maps ADRB1 -> heart', () => {
  const res = evaluateMultiscaleDrugAction({ drugId: 'metoprolol-beta1-antagonist', concentration: 47, unit: 'nM', tableOverride: TABLE })
  assert.strictEqual(res.ok, true)
  assert.strictEqual(res.l8TargetGene, 'ADRB1')
  assert.strictEqual(res.l2TargetOrgan, 'heart')
  assert.strictEqual(res.fractionalOccupancy, 0.5)
})

test('BX-9 2. Paired (fixture row): 3x EC50 gives 0.75; the same input with a wrong unit fails closed', () => {
  const highConc = evaluateMultiscaleDrugAction({ drugId: 'furosemide-nkcc2-inhibitor', concentration: 30, unit: 'uM', tableOverride: TABLE })
  assert.strictEqual(highConc.ok, true)
  assert.strictEqual(highConc.fractionalOccupancy, 0.75)

  const mismatch = evaluateMultiscaleDrugAction({ drugId: 'furosemide-nkcc2-inhibitor', concentration: 30, unit: 'mg/L', tableOverride: TABLE })
  assert.strictEqual(mismatch.ok, false)
  assert.strictEqual(mismatch.reason, 'unit-mismatch')
})

test('BX-9 3. Boundary (fixture row): [C]=0 gives 0, [C]<0 fails closed', () => {
  const atZero = evaluateMultiscaleDrugAction({ drugId: 'lisinopril-ace-inhibitor', concentration: 0, unit: 'nM', tableOverride: TABLE })
  assert.strictEqual(atZero.ok, true)
  assert.strictEqual(atZero.fractionalOccupancy, 0)

  const belowZero = evaluateMultiscaleDrugAction({ drugId: 'lisinopril-ace-inhibitor', concentration: -1e-6, unit: 'nM', tableOverride: TABLE })
  assert.strictEqual(belowZero.ok, false)
  assert.strictEqual(belowZero.reason, 'invalid-input')
})

test('BX-9 4. Paired: a fixture row identical except tableVerified=false is refused', () => {
  const unverified = Object.freeze({
    'metoprolol-beta1-antagonist': Object.freeze({ ...TABLE['metoprolol-beta1-antagonist'], source: Object.freeze({ ...fixtureSource, tableVerified: false }) }),
  })
  const res = evaluateMultiscaleDrugAction({ drugId: 'metoprolol-beta1-antagonist', concentration: 47, unit: 'nM', tableOverride: unverified })
  assert.strictEqual(res.ok, false)
  assert.strictEqual(res.reason, 'source-not-verified')
})
