// Keyed clinical contracts (LHID V2): patient pseudonyms from HMAC-SHA-256, sepsis bundle and ACWR.
// Used only when the caller supplies a secret key or 7d/28d loads. Fails closed on a weak key,
// omits missing observations, and never marks a proposal as an order without clinician authorization.
import { hmacSha256Hex, sha256Hex } from '../../../shared/kernel/sha256.ts'
import { evaluateSepsisOneHourBundle } from './sepsisOneHourBundleCds.ts'

const MIN_KEY_CHARS = 16

export const UUID_URN_REGEX = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** JSON with sorted keys, so the digest does not depend on property order. */
export function canonicalizeJsonForHash(value: unknown): string {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalizeJsonForHash).join(',')}]`
  const rec = value as Record<string, unknown>
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJsonForHash(rec[k])}`).join(',')}}`
}

/** HMAC-SHA-256 that refuses a missing or short key. */
export function computeKeyedHmacSha256Hex(secretKey: string, message: string): string {
  if (typeof secretKey !== 'string' || secretKey.trim().length < MIN_KEY_CHARS) {
    throw new Error(`FAIL_CLOSED_CRYPTO_ERROR: HMAC secretKey must be at least ${MIN_KEY_CHARS} characters.`)
  }
  return hmacSha256Hex(secretKey, message)
}

function deterministicUuid(ns: string, name: string): string {
  const h = sha256Hex(`${ns}::${name}`)
  const variant = (8 + (parseInt(h[16], 16) & 0x3)).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

function requireIso(value: string, field: string): string {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) throw new RangeError(`INVALID_TIMESTAMP: ${field}`)
  return value
}

export interface KeyedLhidInput {
  readonly canonicalPatientId: string
  readonly hmacSecretKey: string
  readonly clinicalPayload: Record<string, unknown>
  readonly issuedAtIso?: string
  readonly legacyV1EnvelopeIdToMigrate?: string
}

export function generateKeyedLhidEnvelope(input: KeyedLhidInput) {
  const rawId = typeof input.canonicalPatientId === 'string' ? input.canonicalPatientId.trim() : ''
  if (/^0*$/.test(rawId)) {
    throw new Error('INVALID_PATIENT_IDENTITY: canonicalPatientId must be a valid non-empty identifier.')
  }
  const pseudonymHmacSha256 = computeKeyedHmacSha256Hex(input.hmacSecretKey, `PANACEA_PATIENT_ID_V2::${rawId}`)
  const canonicalPayloadJson = canonicalizeJsonForHash(input.clinicalPayload)
  const legacyId = input.legacyV1EnvelopeIdToMigrate ?? null
  return {
    schemaVersion: 'PANACEA_LHID_V2' as const,
    publicLongitudinalId: `PANACEA-LHID-V2-${pseudonymHmacSha256.slice(0, 24).toUpperCase()}`,
    pseudonymHmacSha256,
    payloadSha256Digest: sha256Hex(canonicalPayloadJson),
    canonicalPayloadJson,
    issuedAtIso: input.issuedAtIso === undefined ? new Date().toISOString() : requireIso(input.issuedAtIso, 'issuedAtIso'),
    migrationCompatibility: {
      migratedFromLegacyV1Id: legacyId,
      legacyV1FormatRecognized: legacyId !== null && /^PANACEA-LHID-[A-Z0-9-]+$/i.test(legacyId),
    },
    didRegistryClaimed: false as const,
  }
}

export interface KeyedSepsisBundleInput {
  readonly canonicalPatientId: string
  readonly hmacSecretKey: string
  readonly encounterId: string
  readonly effectiveDateTimeIso: string
  readonly observedLactateMmolL: number | null
  readonly observedMapMmHg: number | null
  readonly observedSystolicBpMmHg?: number | null
  readonly sepsisLikelihood?: 'DEFINITE_OR_PROBABLE' | 'POSSIBLE_INFECTION_UNCERTAIN'
  readonly clinicianAuthorizedCarePlan?: boolean
}

export function buildKeyedSepsisBundle(input: KeyedSepsisBundleInput) {
  const at = requireIso(input.effectiveDateTimeIso, 'effectiveDateTimeIso')
  const lhid = generateKeyedLhidEnvelope({
    canonicalPatientId: input.canonicalPatientId,
    hmacSecretKey: input.hmacSecretKey,
    clinicalPayload: { encounterId: input.encounterId, effectiveDateTimeIso: at },
    issuedAtIso: at,
  })
  const uuid = (name: string) => deterministicUuid(lhid.pseudonymHmacSha256, name)
  const patientId = uuid('patient')
  const subject = { reference: `urn:uuid:${patientId}` }
  const entry: Array<{ fullUrl: string; resource: Record<string, unknown> }> = []
  const add = (id: string, resource: Record<string, unknown>) => entry.push({ fullUrl: `urn:uuid:${id}`, resource: { ...resource, id } })

  add(patientId, {
    resourceType: 'Patient',
    identifier: [{ system: 'urn:panaceamed:lhid:v2', value: lhid.publicLongitudinalId }],
    active: true,
  })

  const observe = (value: number | null, field: string, category: string, loinc: string, display: string, unit: string, ucum: string) => {
    if (value === null || value === undefined) return
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`INVALID_FHIR_OBSERVATION: ${field} must be finite and non-negative.`)
    // The instant is part of the identity: a repeat measurement must not reuse the first one's UUID.
    add(uuid(`${field}::${input.encounterId}::${at}`), {
      resourceType: 'Observation',
      status: 'final',
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: category }] }],
      code: { coding: [{ system: 'http://loinc.org', code: loinc, display }] },
      subject,
      effectiveDateTime: at,
      valueQuantity: { value, unit, system: 'http://unitsofmeasure.org', code: ucum },
    })
  }
  observe(input.observedLactateMmolL, 'observedLactateMmolL', 'laboratory', '2524-7', 'Lactate [Moles/volume] in Serum or Plasma', 'mmol/L', 'mmol/L')
  observe(input.observedMapMmHg, 'observedMapMmHg', 'vital-signs', '8478-0', 'Mean blood pressure', 'mmHg', 'mm[Hg]')

  const lowMap = input.observedMapMmHg !== null && input.observedMapMmHg < 65
  const highLactate = input.observedLactateMmolL !== null && input.observedLactateMmolL >= 4
  const authorized = input.clinicianAuthorizedCarePlan === true
  const cds = evaluateSepsisOneHourBundle({
    patientPopulation: 'ADULT_NON_PREGNANT',
    sepsisLikelihood: input.sepsisLikelihood ?? 'DEFINITE_OR_PROBABLE',
    meanArterialPressureMmHg: input.observedMapMmHg,
    systolicBpMmHg: input.observedSystolicBpMmHg ?? null,
    serumLactateMmolL: input.observedLactateMmolL,
    vasopressorRequiredForMap65: lowMap,
    hypoperfusionPresent: lowMap || highLactate,
    bloodCulturesOrderedBeforeAntimicrobials: false,
    empiricAntimicrobialsOrdered: false,
    crystalloidVolumeAdministeredMlPerKg: null,
    clinicianAuthorizedOrder: authorized,
  })

  add(uuid(`careplan-sepsis::${input.encounterId}::${at}`), {
    resourceType: 'CarePlan',
    status: authorized ? 'active' : 'draft',
    intent: authorized ? 'order' : 'proposal',
    title: 'Surviving Sepsis Campaign adult decision-support plan',
    subject,
    created: at,
    activity: [{ detail: {
      status: 'not-started',
      description: `Target antimicrobial window <= ${cds.antimicrobialTimingRecommendation.targetWindowMinutes} min. Not a record of administration.`,
    } }],
  })

  return { resourceType: 'Bundle' as const, id: uuid(`bundle::${input.encounterId}::${at}`), type: 'collection' as const, timestamp: at, total: entry.length, entry, cdsSummary: cds }
}

export interface WorkloadRatioInput {
  readonly acuteLoad7dTrimp: number
  readonly chronicLoad28dTrimp: number
  readonly wearableRecoveryPercent: number | null
}

function workloadZoneFor(ratio: number) {
  if (ratio < 0.8) return 'UNDERLOAD_RELATIVE_TO_BASELINE' as const
  if (ratio <= 1.3) return 'MODERATE_PROGRESSION_BAND' as const
  if (ratio <= 1.5) return 'ELEVATED_WORKLOAD_SPIKE' as const
  return 'HIGH_RELATIVE_WORKLOAD_SPIKE' as const
}

function sessionGuidanceFor(ratio: number, recovery: number | null): string {
  if (ratio > 1.5) return 'Recent 7-day load is above 1.5x the 28-day baseline. Consider a shorter or lower-impact session.'
  if (recovery !== null && recovery < 35) return 'Wearable recovery is below 35%. Consider a lighter session based on how you feel.'
  if (ratio < 0.8) return 'Recent load is below the 28-day baseline.'
  return 'Recent load is within the 0.80-1.50 monitoring band.'
}

/** Descriptive 7d/28d ratio. Not an injury predictor; a missing wearable value stays missing. */
export function describeWorkloadRatio(input: WorkloadRatioInput) {
  const { acuteLoad7dTrimp: acute, chronicLoad28dTrimp: chronic, wearableRecoveryPercent: recovery } = input
  if (!Number.isFinite(acute) || acute < 0) throw new RangeError('INVALID_WORKLOAD: acuteLoad7dTrimp must be finite and non-negative.')
  if (!Number.isFinite(chronic) || chronic <= 0) throw new RangeError('INVALID_CHRONIC_DENOMINATOR: chronicLoad28dTrimp must be > 0.')
  if (recovery !== null && (!Number.isFinite(recovery) || recovery < 0 || recovery > 100)) {
    throw new RangeError('INVALID_RECOVERY_PERCENT: wearableRecoveryPercent must be in [0, 100] or null.')
  }
  const ratio = acute / chronic
  return {
    acwr: Number(ratio.toFixed(2)),
    workloadZone: workloadZoneFor(ratio),
    wearableRecoveryMeasurement: recovery ?? ('MISSING_OBSERVATION' as const),
    heuristicSessionGuidance: sessionGuidanceFor(ratio, recovery),
    context: 'Descriptive workload ratio, not an individual injury predictor or diagnosis.',
  }
}
