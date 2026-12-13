import test from 'node:test'
import assert from 'node:assert/strict'
import { createLongitudinalPatientState, ingestLongitudinalBatch } from '../../src/lib/panaceaLongitudinalState.ts'
import { perubahanTeratas, evaluasiPerubahan } from '../../src/lib/perubahanLongitudinal.ts'

const who = 'synthetic-follow-up'
const now = new Date('2026-12-13T00:00:00.000Z')
const time = (n) => `2026-12-${String(n).padStart(2, '0')}T00:00:00.000Z`
const sample = (id, n, value, extra = {}) => {
  const at = time(n)
  return {
    id, subjectId: who, domain: 'vital', metric: 'weightKg', value, unit: 'kg',
    recordedAt: at, confidence: 1, semanticState: 'measured',
    provenance: { sourceKind: 'device', sourceId: id, capturedAt: at, receivedAt: at, method: 'clinic-scale', version: '1' },
    consent: { granted: true, purposes: ['personal-visualization'], grantedAt: time(1) },
    review: { state: 'not-required' }, ...extra,
  }
}
const before = sample('a', 3, 74)
const latest = sample('b', 10, 72)
const rows = (...events) => perubahanTeratas(ingestLongitudinalBatch(createLongitudinalPatientState(who, time(1)), events), now)

test('a comparable pair gives its real before/after values, dates and source', () => {
  const [r] = rows(before, latest)
  assert.deepEqual([r.before.id, r.latest.id, r.before.value, r.latest.value, r.t.absoluteDelta], ['a', 'b', 74, 72, -2])
  assert.equal(r.before.recordedAt, time(3))
  assert.equal(r.latest.recordedAt, time(10))
  assert.equal(r.latest.provenance.method, 'clinic-scale')
})

test('different recorded method or units are not presented as change', () => {
  assert.deepEqual(rows(before, { ...latest, provenance: { ...latest.provenance, method: 'home-scale' } }), [])
  assert.deepEqual(rows(before, { ...latest, unit: 'lb' }), [])
})

test('future, revoked and simulated observations do not become visible in the comparison', () => {
  const future = sample('c', 16, 99)
  const revoked = sample('d', 11, 91, { consent: { ...latest.consent, revokedAt: time(12) } })
  const simulated = sample('e', 12, 88, { semanticState: 'simulated' })
  const [r] = rows(before, latest, future, revoked, simulated)
  assert.equal(r.latest.id, 'b')
  assert.equal(r.t.sampleCount, 2)
})

test('two measurements with the same timestamp do not imply a longitudinal change', () => {
  assert.deepEqual(rows(before, sample('z', 3, 77)), [])
})

const assessment = (...events) => evaluasiPerubahan(
  ingestLongitudinalBatch(createLongitudinalPatientState(who, time(1)), events), now,
)

test('withholding points to the actual incompatible reading without showing a delta', () => {
  const middle = sample('c', 6, 70, { provenance: { ...before.provenance, sourceId: 'c', receivedAt: time(6), capturedAt: time(6), method: 'home-scale' } })
  assert.deepEqual(assessment(before, middle, latest), {
    rows: [],
    withheld: [{ m: 'weightKg', reason: 'method', earlierAt: time(6), laterAt: time(10) }],
  })
})

test('different units and duplicate times explain different reasons', () => {
  assert.equal(assessment(before, { ...latest, unit: 'lb' }).withheld[0]?.reason, 'units')
  assert.equal(assessment(before, sample('z', 3, 77)).withheld[0]?.reason, 'timestamp')
})

test('a revoked conflicting record does not generate an explanation or a trend discontinuity', () => {
  const revoked = sample('d', 11, 91, { unit: 'lb', consent: { ...latest.consent, revokedAt: time(12) } })
  assert.deepEqual(assessment(before, latest, revoked).withheld, [])
  assert.equal(assessment(before, latest, revoked).rows[0]?.latest.id, 'b')
})
