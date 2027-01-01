import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { buildFhirBundleForSepsisCare, generatePanaceaLhidEnvelope } from '../../src/domains/clinical-operations/model/downstreamHilirisasiFhirPacsBridge.ts'

const hmacSecretKey = 'SYNTHETIC_TEST_KEY_NOT_A_SECRET'
const bundle = (over = {}) => buildFhirBundleForSepsisCare({
  canonicalPatientId: 'SYN-1', hmacSecretKey, encounterId: 'E1', effectiveDateTimeIso: '2026-01-01T00:00:00.000Z',
  observedLactateMmolL: 3.1, observedMapMmHg: 60, ...over,
})
const resources = (b, type) => b.entry.map((e) => e.resource).filter((r) => r.resourceType === type)

test('a supplied key never falls back to the unkeyed pseudonym', () => {
  for (const key of ['', null, 'short', ' '.repeat(20)]) {
    assert.throws(() => generatePanaceaLhidEnvelope({ canonicalPatientId: 'SYN-1', hmacSecretKey: key, clinicalPayload: {} }), /FAIL_CLOSED/)
  }
})

test('pseudonym is HMAC-SHA-256 and depends on the key', () => {
  const make = (key) => generatePanaceaLhidEnvelope({ canonicalPatientId: 'SYN-1', hmacSecretKey: key, clinicalPayload: {} }).pseudonymHmacSha256
  assert.equal(make(hmacSecretKey), createHmac('sha256', hmacSecretKey).update('PANACEA_PATIENT_ID_V2::SYN-1').digest('hex'))
  assert.notEqual(make(hmacSecretKey), make(`${hmacSecretKey}2`))
})

test('blank and all-zero patient ids are refused', () => {
  for (const id of ['', '  ', '000']) assert.throws(() => bundle({ canonicalPatientId: id }), /INVALID_PATIENT_IDENTITY/)
})

test('missing observations are omitted and a repeat measurement gets its own identity', () => {
  assert.equal(resources(bundle({ observedLactateMmolL: null, observedMapMmHg: null }), 'Observation').length, 0)
  const later = bundle({ effectiveDateTimeIso: '2026-01-01T01:00:00.000Z', observedLactateMmolL: 2 })
  assert.notEqual(resources(bundle(), 'Observation')[0].id, resources(later, 'Observation')[0].id)
  assert.throws(() => bundle({ observedMapMmHg: -1 }), /INVALID_FHIR_OBSERVATION/)
})

test('a care plan is an order only after explicit clinician authorization', () => {
  for (const flag of [undefined, false, 'true', 1]) {
    const [plan] = resources(bundle({ clinicianAuthorizedCarePlan: flag }), 'CarePlan')
    assert.deepEqual([plan.status, plan.intent], ['draft', 'proposal'])
  }
  const [plan] = resources(bundle({ clinicianAuthorizedCarePlan: true }), 'CarePlan')
  assert.deepEqual([plan.status, plan.intent], ['active', 'order'])
})
