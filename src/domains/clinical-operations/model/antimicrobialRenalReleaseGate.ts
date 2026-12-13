// src/domains/clinical-operations/model/antimicrobialRenalReleaseGate.ts
// The ONLY sanctioned entry point for the five-drug antimicrobial renal dosing CDS (#3302).
// Fail closed: authorization is checked BEFORE any dose is computed, and a dose is returned only when every
// layer holds at once (directive 2026-12-12, "Universal human verification & e-sign governance"):
//   A. release approval  — a signed attestation (humanReview attestation, PR #3308) for THIS evidence version;
//   B. professional access — role + human-verified STR/SIP (server/src/shared/restrictedCapability decideAccess);
//   C. patient-level authorization — the responsible clinician, same identity as B, for this patient;
//   plus an explicit regulatory determination and reviewer/contributor separation.
// No layer substitutes for another. AI and PanaceaMed are suppliers: nothing here creates or simulates a signature.
// Pure: no clock, randomness or I/O. Callers inject the gate state they fetched (server-side when wired).

import {
  evaluateAntimicrobialStewardship,
  type AntimicrobialStewardshipEvaluation,
  type PatientRenalParameters,
  type PrescribedAntimicrobialOrder,
} from './antimicrobialStewardshipRenalCds.ts'

/** Feature id used with POST/GET /api/clinical-attestations (PR #3308). */
export const ANTIMICROBIAL_RENAL_FEATURE_ID = 'CDS-ABX-RENAL-DOSING'

/**
 * SHA-256 over the reviewed evidence bundle: the engine source and the review package, in that order, joined by
 * "\n--panacea-evidence-boundary--\n". scripts/qa/antimicrobial-renal-release-gate.test.mjs recomputes it from disk
 * and fails on any mismatch, so a change to a band, a citation or the package cannot ship without updating this pin,
 * and updating the pin makes every earlier signature stale (REVALIDATION_REQUIRED).
 */
export const ANTIMICROBIAL_RENAL_EVIDENCE_SHA256 = 'c9e7768c98d43aeddb3e4fe8c9da8288965203e3be9839f2be310c27e6b170c8'

/** Version string a reviewer signs (attestation API accepts 7–40 hex): first 40 hex of the evidence SHA-256. */
export const ANTIMICROBIAL_RENAL_EVIDENCE_VERSION = ANTIMICROBIAL_RENAL_EVIDENCE_SHA256.slice(0, 40)

export const ANTIMICROBIAL_RENAL_EVIDENCE_FILES = [
  'src/domains/clinical-operations/model/antimicrobialStewardshipRenalCds.ts',
  'docs/governance/clinical-review/PR-3302-antibiotic-renal-dosing.md',
] as const

export type GovernanceLifecycle =
  | 'DRAFT' | 'EVIDENCE_PREPARED' | 'UNDER_REVIEW' | 'APPROVED' | 'AUTHORIZED_FOR_CLINICAL_USE'
  | 'REVALIDATION_REQUIRED' | 'SUSPENDED' | 'REVOKED'

/** Shipped state. Only a real human review changes this; an AI must never edit it upward. */
export const ANTIMICROBIAL_RENAL_LIFECYCLE: GovernanceLifecycle = 'EVIDENCE_PREPARED'

/** Shape of the attestation gate returned by GET /api/clinical-attestations/<featureId>?version=<v> (PR #3308). */
export type ReleaseAttestationGate =
  | { status: 'locked'; reason: string }
  | { status: 'unlocked'; attestationId: string; version: string; signerUserId: string; expiresOn: string | null }

/** Result of decideAccess() for the clinical capability; userId is the authenticated principal. */
export type ProfessionalAccess = { userId: string; decision: { allow: true } | { allow: false; reason: string } }

export type PatientAuthorization = { patientId: string; clinicianUserId: string; signed: true }

export type RegulatoryDetermination = { status: 'authorized' | 'not-required'; reference: string; determinedBy: 'human' }

export interface AntimicrobialRenalAccessContext {
  lifecycle: GovernanceLifecycle
  release: ReleaseAttestationGate | null
  professional: ProfessionalAccess | null
  patientAuthorization: PatientAuthorization | null
  regulatory: RegulatoryDetermination | null
  /** Engine authors/maintainers and administrators: none of them may be the releasing signer. */
  contributorUserIds: readonly string[]
  /** ISO date (YYYY-MM-DD) injected by the caller. */
  today: string
}

export type WithholdReason =
  | 'lifecycle-not-authorized' | 'no-release-attestation' | 'release-locked' | 'version-mismatch' | 'release-expired'
  | 'contributors-unknown' | 'reviewer-is-contributor' | 'professional-access-missing' | 'professional-access-denied'
  | 'patient-authorization-missing' | 'patient-mismatch' | 'clinician-mismatch' | 'regulatory-undetermined' | 'invalid-clock'

export interface GateAudit {
  capability: typeof ANTIMICROBIAL_RENAL_FEATURE_ID
  evidenceVersion: string
  decision: 'release' | 'withhold'
  reason: WithholdReason | null
  /** Principal identifiers only; never patient identifiers, measurements or doses. */
  userId: string | null
  attestationId: string | null
}

export type AntimicrobialRenalDosingResult =
  | { actionable: true; evaluation: AntimicrobialStewardshipEvaluation; audit: GateAudit }
  | { actionable: false; withheld: WithholdReason; message: string; audit: GateAudit }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const realDate = (s: string) => DATE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s

/** Pure policy check; exported so every layer can be tested without computing a dose. */
export function decideAntimicrobialRenalRelease(
  patientId: string,
  ctx: AntimicrobialRenalAccessContext,
  evidenceVersion: string = ANTIMICROBIAL_RENAL_EVIDENCE_VERSION,
): { allow: true; attestationId: string } | { allow: false; reason: WithholdReason } {
  if (!ctx || typeof ctx.today !== 'string' || !realDate(ctx.today)) return { allow: false, reason: 'invalid-clock' }
  if (ctx.lifecycle !== 'AUTHORIZED_FOR_CLINICAL_USE') return { allow: false, reason: 'lifecycle-not-authorized' }
  // A. release approval, bound to the exact evidence version
  if (!ctx.release) return { allow: false, reason: 'no-release-attestation' }
  if (ctx.release.status !== 'unlocked') return { allow: false, reason: 'release-locked' }
  if (ctx.release.version !== evidenceVersion) return { allow: false, reason: 'version-mismatch' }
  if (ctx.release.expiresOn !== null && (!realDate(ctx.release.expiresOn) || ctx.release.expiresOn < ctx.today)) {
    return { allow: false, reason: 'release-expired' }
  }
  if (!Array.isArray(ctx.contributorUserIds) || ctx.contributorUserIds.length === 0) return { allow: false, reason: 'contributors-unknown' }
  if (!ctx.release.signerUserId || ctx.contributorUserIds.includes(ctx.release.signerUserId)) return { allow: false, reason: 'reviewer-is-contributor' }
  // regulatory determination is a human decision, never inferred
  if (!ctx.regulatory || ctx.regulatory.determinedBy !== 'human' || !ctx.regulatory.reference?.trim()
    || (ctx.regulatory.status !== 'authorized' && ctx.regulatory.status !== 'not-required')) {
    return { allow: false, reason: 'regulatory-undetermined' }
  }
  // B. professional access (verified STR/SIP), decided server-side
  if (!ctx.professional || !ctx.professional.userId?.trim()) return { allow: false, reason: 'professional-access-missing' }
  if (ctx.professional.decision?.allow !== true) return { allow: false, reason: 'professional-access-denied' }
  // C. patient-level clinician authorization for this patient, by the same authenticated clinician
  const pa = ctx.patientAuthorization
  if (!pa || pa.signed !== true) return { allow: false, reason: 'patient-authorization-missing' }
  if (pa.patientId !== patientId) return { allow: false, reason: 'patient-mismatch' }
  if (pa.clinicianUserId !== ctx.professional.userId) return { allow: false, reason: 'clinician-mismatch' }
  return { allow: true, attestationId: ctx.release.attestationId }
}

const WITHHELD_MESSAGE = 'Renal dose not shown: this antibiotic dosing feature has not been signed off by a qualified reviewer for this version, or this user/patient is not authorized. Dose the order with a pharmacist.'

/**
 * Gated renal dosing. Authorization is decided first; the engine runs only when every layer holds.
 * The shipped lifecycle is EVIDENCE_PREPARED, so today every call is withheld.
 */
export function requestAntimicrobialRenalDosing(
  patient: PatientRenalParameters,
  order: PrescribedAntimicrobialOrder,
  evaluationIsoTimestamp: string,
  ctx: AntimicrobialRenalAccessContext,
): AntimicrobialRenalDosingResult {
  const patientId = typeof patient?.patientId === 'string' ? patient.patientId : ''
  const d = decideAntimicrobialRenalRelease(patientId, ctx)
  const base = {
    capability: ANTIMICROBIAL_RENAL_FEATURE_ID, evidenceVersion: ANTIMICROBIAL_RENAL_EVIDENCE_VERSION,
    userId: ctx?.professional?.userId?.trim() ? ctx.professional.userId : null,
  } as const
  if (!d.allow) {
    return { actionable: false, withheld: d.reason, message: WITHHELD_MESSAGE, audit: { ...base, decision: 'withhold', reason: d.reason, attestationId: null } }
  }
  const evaluation = evaluateAntimicrobialStewardship(patient, order, evaluationIsoTimestamp)
  return { actionable: true, evaluation, audit: { ...base, decision: 'release', reason: null, attestationId: d.attestationId } }
}
