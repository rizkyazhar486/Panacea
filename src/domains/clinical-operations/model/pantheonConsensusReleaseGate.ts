// src/domains/clinical-operations/model/pantheonConsensusReleaseGate.ts
// The only sanctioned way to show Pantheon (sepsis, heart failure and ICU conflict) output. Same policy as
// antimicrobialRenalReleaseGate.ts: treatment instructions stay withheld until a qualified human has released THIS
// evidence version. What stays visible is descriptive: which guidelines conflict, and which bundle steps were logged.
// Pure: no clock, randomness or I/O. Nothing here creates or simulates a signature.
import {
  evaluatePantheonClinicalConsensus,
  type BedsideCdsOrchestrationInput,
  type GuidelineConflictItem,
  type SpecialtyAgentVote,
  type PantheonConsensusEvaluation,
} from './pantheonClinicalConsensusEngine.ts'
import type { GovernanceLifecycle, ReleaseAttestationGate } from './antimicrobialRenalReleaseGate.ts'

/** Feature id used with POST/GET /api/clinical-attestations. */
export const PANTHEON_FEATURE_ID = 'CDS-PANTHEON-CONSENSUS'

/** Shipped state. Only a real human review changes this; an AI must never edit it upward. */
export const PANTHEON_LIFECYCLE: GovernanceLifecycle = 'DRAFT'

/** Reviewed sources, hashed in this order. A change to any of them makes an earlier signature stale. */
export const PANTHEON_EVIDENCE_FILES = [
  'src/domains/clinical-operations/model/pantheonClinicalConsensusEngine.ts',
  'src/domains/clinical-operations/model/sepsisOneHourBundleCds.ts',
  'src/domains/clinical-operations/model/heartFailureGdmtQuadrupleCds.ts',
] as const

/** SHA-256 of those files joined by "\n--panacea-evidence-boundary--\n"; scripts/qa/pantheon-release-gate.test.mjs recomputes it. */
export const PANTHEON_EVIDENCE_SHA256 = 'a8a66ba5cd7c819162e7bef11989338cdf38c8fd2753451b27e1f251061cb73e'
export const PANTHEON_EVIDENCE_VERSION = PANTHEON_EVIDENCE_SHA256.slice(0, 40)

export type PantheonWithholdReason =
  | 'invalid-clock' | 'lifecycle-not-authorized' | 'no-release-attestation' | 'release-locked' | 'version-mismatch' | 'release-expired'

const realDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s

export function decidePantheonRelease(
  release: ReleaseAttestationGate | null,
  today: string,
  lifecycle: GovernanceLifecycle = PANTHEON_LIFECYCLE,
): { allow: true } | { allow: false; reason: PantheonWithholdReason } {
  if (!realDate(today)) return { allow: false, reason: 'invalid-clock' }
  if (lifecycle !== 'AUTHORIZED_FOR_CLINICAL_USE') return { allow: false, reason: 'lifecycle-not-authorized' }
  if (!release) return { allow: false, reason: 'no-release-attestation' }
  if (release.status !== 'unlocked') return { allow: false, reason: 'release-locked' }
  if (release.version !== PANTHEON_EVIDENCE_VERSION) return { allow: false, reason: 'version-mismatch' }
  if (release.expiresOn !== null && (!realDate(release.expiresOn) || release.expiresOn < today)) return { allow: false, reason: 'release-expired' }
  return { allow: true }
}

export const PANTHEON_WITHHELD_MESSAGE =
  'Treatment steps are not shown. No qualified clinician has reviewed and released this tool yet. These are synthetic teaching cases, not your patient.'

/** Descriptive output only: no action, dose, volume, hold, contraindication or score. */
export interface PantheonSummary {
  overallTriageTier: PantheonConsensusEvaluation['overallTriageTier']
  conflicts: Array<Pick<GuidelineConflictItem, 'conflictId' | 'competingGuidelines' | 'conflictDescription'>>
  specialtyConcerns: Array<Pick<SpecialtyAgentVote, 'specialty' | 'agentName' | 'urgencyTier' | 'primaryConcern'>>
  sepsisBundle: { bundleMetOnTime: boolean; steps: Array<{ element: string; status: string }>; sequenceBreachWarnings: string[] } | null
  truthClass: PantheonConsensusEvaluation['truthClass']
  auditDigestSha256: string
}

export type PantheonConsensusView =
  | { released: PantheonConsensusEvaluation; withheld: null; message: null; summary: PantheonSummary }
  | { released: null; withheld: PantheonWithholdReason; message: string; summary: PantheonSummary }

/** Conflict descriptions and concerns quote fluid volumes and pressure targets. Those numbers are treatment, so they are cut out; kidney function (mL/min) is a measurement and stays. */
const withoutTreatmentNumbers = (text: string): string =>
  text.replace(/[≥≤<>]?\s?\d+(?:[.,]\d+)?(?:\s?[–-]\s?\d+)?\s?(?:mL\/kg|mL(?!\/min)|mmHg)\b/gi, ' [withheld]').replace(/ {2,}/g, ' ').trim()

/** "Guideline name: what it tells you to do". Only the name is descriptive, so the rest is dropped. */
const guidelineName = (text: string): string => text.split(':')[0].trim()

/** Clauses that carried a withheld target ("MAP target ...") say nothing without it, so the whole clause goes. */
const concernOnly = (text: string): string =>
  withoutTreatmentNumbers(text).split(';').map((c) => c.trim()).filter((c) => c && !c.includes('[withheld]')).join('; ')

function summarize(e: PantheonConsensusEvaluation): PantheonSummary {
  const s = e.sepsisBundleStatus
  return {
    overallTriageTier: e.overallTriageTier,
    conflicts: e.detectedGuidelineConflicts.map(({ conflictId, competingGuidelines, conflictDescription }) => ({
      conflictId,
      competingGuidelines: [guidelineName(competingGuidelines[0]), guidelineName(competingGuidelines[1])] as [string, string],
      conflictDescription: withoutTreatmentNumbers(conflictDescription),
    })),
    specialtyConcerns: e.agentVotes.map(({ specialty, agentName, urgencyTier, primaryConcern }) => ({ specialty, agentName, urgencyTier, primaryConcern: concernOnly(primaryConcern) })),
    sepsisBundle: s && {
      bundleMetOnTime: s.bundleMetOnTime,
      steps: Object.values(s.elementEvaluations).map(({ element, status }) => ({ element: element.replace('_30ML_KG', ''), status })),
      sequenceBreachWarnings: s.sequenceBreachWarnings.map(withoutTreatmentNumbers),
    },
    truthClass: e.truthClass,
    auditDigestSha256: e.auditDigestSha256,
  }
}

export function requestPantheonConsensusView(
  input: BedsideCdsOrchestrationInput,
  release: ReleaseAttestationGate | null,
  today: string,
  lifecycle: GovernanceLifecycle = PANTHEON_LIFECYCLE,
): PantheonConsensusView {
  const evaluation = evaluatePantheonClinicalConsensus(input)
  const summary = summarize(evaluation)
  const d = decidePantheonRelease(release, today, lifecycle)
  return d.allow
    ? { released: evaluation, withheld: null, message: null, summary }
    : { released: null, withheld: d.reason, message: PANTHEON_WITHHELD_MESSAGE, summary }
}
