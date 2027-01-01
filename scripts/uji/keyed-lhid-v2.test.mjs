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

import { CanonicalLongitudinalClinicalStore } from '../../src/domains/clinical-operations/engine/clinicalOneOsAndDicomwebWorkflowEngine.ts'

const encounter = {
  encounterId: 'E1', canonicalPatientId: 'SYN-1', hmacSecretKey,
  actorRole: 'ATTENDING_PHYSICIAN', actorId: 'D1', timestampIso: '2026-01-01T00:00:00Z',
  observedLactateMmolL: null, observedMapMmHg: null, authorizeCarePlanOrder: false,
}

test('encounter replay cannot return another author or replace a prior event', () => {
  const store = new CanonicalLongitudinalClinicalStore()
  const write = (patch = {}) => store.executeEncounterToLongitudinalHistory({ ...encounter, ...patch })
  const original = write()
  original.auditTrail.actorId = 'changed'
  const history = store.getLongitudinalHistory(original.publicLongitudinalId)
  history[0].fhirBundle.entry.length = 0
  history.pop()
  const replay = write()
  assert.equal(replay.idempotentReplay, true)
  assert.equal(replay.auditTrail.actorId, 'D1')
  assert.ok(replay.fhirBundle.entry.length > 0)
  for (const patch of [{ actorId: 'D2' }, { authorizeCarePlanOrder: true },
    { actorRole: 'RESIDENT_PHYSICIAN' }, { observedMapMmHg: 74 }]) {
    assert.throws(() => write(patch), /RECONCILIATION_REQUIRED/)
  }
  assert.equal(write({ timestampIso: '2026-01-02T00:00:00Z' }).idempotentReplay, false)
  assert.equal(store.getLongitudinalHistory(original.publicLongitudinalId).length, 2)
  for (const patch of [{ canonicalPatientId: 'SYN-2' }, { hmacSecretKey: hmacSecretKey + '-other' }]) {
    const separate = write(patch)
    assert.notEqual(separate.publicLongitudinalId, original.publicLongitudinalId)
    assert.equal(store.getLongitudinalHistory(separate.publicLongitudinalId).length, 1)
  }
})

test('invalid actor, encounter and order claims never enter local history', () => {
  const store = new CanonicalLongitudinalClinicalStore()
  for (const patch of [{ actorId: ' ' }, { encounterId: '' }, { actorRole: 'UNKNOWN' },
    { timestampIso: '2026-02-30T00:00:00Z' }, { timestampIso: '2026-01-01T00:00:00' },
    { authorizeCarePlanOrder: 'true' }, { actorRole: 'CLINICAL_CLERK_UNSUPERVISED', authorizeCarePlanOrder: true }]) {
    assert.throws(() => store.executeEncounterToLongitudinalHistory({ ...encounter, ...patch }),
      /UNAUTHORIZED_CLINICAL_ACTION|INVALID_ENCOUNTER/)
  }
})

test('equivalent offsets replay but distinct sub-millisecond samples survive', () => {
  const store = new CanonicalLongitudinalClinicalStore()
  const write = timestampIso => store.executeEncounterToLongitudinalHistory({ ...encounter, timestampIso })
  const first = write('2026-01-01T07:00:00.000001+07:00')
  assert.equal(write('2026-01-01T00:00:00.000001000Z').idempotentReplay, true)
  assert.equal(write('2026-01-01T00:00:00.000002Z').idempotentReplay, false)
  assert.equal(store.getLongitudinalHistory(first.publicLongitudinalId).length, 2)
})
