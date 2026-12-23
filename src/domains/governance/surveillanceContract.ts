// T-EXP-06 — Four-Lane Surveillance Contract Validator (Expansion Pathway §10).
// Pure, deterministic, fail-closed. In PanaceaMed, surveillance means permissioned observability:
//   Lane A: personal longitudinal observability (held by the person)
//   Lane B: public-health aggregate surveillance (thresholded aggregates only)
//   Lane C: system-safety surveillance (drift, prediction-vs-reality, adverse events)
//   Lane D: occupational/environmental opt-in observability (worker/resident controlled)
// Hard red lines ALWAYS reject regardless of framing or purpose.
import { isValidIsoTimestamp } from "../../shared/kernel/isoTimestamp.ts";

export const SURVEILLANCE_LANES = ["A", "B", "C", "D"] as const;
export type SurveillanceLane = (typeof SURVEILLANCE_LANES)[number];

export interface SurveillanceRedLineChecks {
  readonly covertTracking: false;
  readonly pricingOrDenyingCare: false;
  readonly mandatedMonitoring: false;
  readonly unreviewedIndividualAuthorityReporting: false;
}

export interface SurveillanceContract {
  readonly id: string;
  readonly lane: SurveillanceLane;
  readonly purpose: string;
  readonly dataHolder: string;
  readonly consentScopePerPurpose: string;
  readonly consentRevocable: true;
  readonly revocationVerifiedByTest: string;
  readonly retentionDays: number;
  readonly deletionMechanism: string;
  readonly blindSpotsVisibleAsUnknown: true;
  readonly accessLineageReadableByPerson: true;
  readonly aggregateReleaseGateRequired: boolean;
  readonly signalIsNotDiagnosis: true;
  readonly exitExportSupported: true;
  readonly redLines: SurveillanceRedLineChecks;
  readonly reviewedAt: string;
}

export type SurveillanceRejectionReason =
  | "invalid-input"
  | "missing-field"
  | "invalid-lane"
  | "red-line-violation"
  | "consent-not-revocable"
  | "invalid-retention"
  | "blind-spots-not-visible"
  | "lineage-not-readable"
  | "aggregate-gate-required"
  | "signal-treated-as-diagnosis"
  | "exit-unsupported"
  | "invalid-reviewed-at"
  | "reviewed-in-future";

export interface SurveillanceRejection {
  readonly ok: false;
  readonly reason: SurveillanceRejectionReason;
  readonly detail: string;
}

export interface SurveillanceApproval {
  readonly ok: true;
  readonly contract: SurveillanceContract;
  readonly clinicalActionAuthorized: false;
  readonly employmentActionAuthorized: false;
}

export type SurveillanceResult = SurveillanceApproval | SurveillanceRejection;

function nonEmpty(value: unknown, max = 500): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function reject(reason: SurveillanceRejectionReason, detail: string): SurveillanceRejection {
  return { ok: false, reason, detail };
}

export function validateSurveillanceContract(input: unknown, nowMs: number): SurveillanceResult {
  if (!Number.isFinite(nowMs)) {
    return reject("invalid-input", "nowMs must be a finite epoch millisecond timestamp");
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return reject("invalid-input", "surveillance contract must be a plain object");
  }
  const raw = input as Record<string, unknown>;

  if (!SURVEILLANCE_LANES.includes(raw.lane as SurveillanceLane)) {
    return reject("invalid-lane", `lane must be one of A, B, C, D; got ${String(raw.lane)}`);
  }

  for (const field of [
    "id",
    "purpose",
    "dataHolder",
    "consentScopePerPurpose",
    "revocationVerifiedByTest",
    "deletionMechanism"
  ] as const) {
    if (!nonEmpty(raw[field])) {
      return reject("missing-field", `required non-empty field missing: ${field}`);
    }
  }

  // Red lines are strictly conjunctive and checked before policy nuances.
  const redLines = raw.redLines;
  if (!redLines || typeof redLines !== "object" || Array.isArray(redLines)) {
    return reject("red-line-violation", "redLines declaration object is required");
  }
  const rl = redLines as Record<string, unknown>;
  for (const flag of [
    "covertTracking",
    "pricingOrDenyingCare",
    "mandatedMonitoring",
    "unreviewedIndividualAuthorityReporting"
  ] as const) {
    if (rl[flag] !== false) {
      return reject("red-line-violation", `red line ${flag} must be strictly false`);
    }
  }

  if (raw.consentRevocable !== true) {
    return reject("consent-not-revocable", "consentRevocable must be strictly true");
  }

  if (
    typeof raw.retentionDays !== "number" ||
    !Number.isInteger(raw.retentionDays) ||
    raw.retentionDays < 1 ||
    raw.retentionDays > 36500
  ) {
    return reject("invalid-retention", "retentionDays must be an integer between 1 and 36500");
  }

  if (raw.blindSpotsVisibleAsUnknown !== true) {
    return reject("blind-spots-not-visible", "blindSpotsVisibleAsUnknown must be strictly true");
  }

  if (raw.accessLineageReadableByPerson !== true) {
    return reject("lineage-not-readable", "accessLineageReadableByPerson must be strictly true");
  }

  // Lanes B (public-health) and D (occupational/environmental) MUST pass through the aggregate release gate.
  const laneRequiresAggregate = raw.lane === "B" || raw.lane === "D";
  if (laneRequiresAggregate && raw.aggregateReleaseGateRequired !== true) {
    return reject("aggregate-gate-required", `lane ${raw.lane} requires aggregateReleaseGateRequired: true`);
  }

  if (raw.signalIsNotDiagnosis !== true) {
    return reject("signal-treated-as-diagnosis", "signalIsNotDiagnosis must be strictly true");
  }

  if (raw.exitExportSupported !== true) {
    return reject("exit-unsupported", "exitExportSupported must be strictly true");
  }

  if (!isValidIsoTimestamp(raw.reviewedAt)) {
    return reject("invalid-reviewed-at", "reviewedAt must be a valid ISO-8601 timestamp with timezone");
  }
  if (Date.parse(raw.reviewedAt) > nowMs) {
    return reject("reviewed-in-future", `reviewedAt ${raw.reviewedAt} is after nowMs`);
  }

  const contract: SurveillanceContract = Object.freeze({
    id: (raw.id as string).trim(),
    lane: raw.lane as SurveillanceLane,
    purpose: (raw.purpose as string).trim(),
    dataHolder: (raw.dataHolder as string).trim(),
    consentScopePerPurpose: (raw.consentScopePerPurpose as string).trim(),
    consentRevocable: true,
    revocationVerifiedByTest: (raw.revocationVerifiedByTest as string).trim(),
    retentionDays: raw.retentionDays,
    deletionMechanism: (raw.deletionMechanism as string).trim(),
    blindSpotsVisibleAsUnknown: true,
    accessLineageReadableByPerson: true,
    aggregateReleaseGateRequired: raw.aggregateReleaseGateRequired === true,
    signalIsNotDiagnosis: true,
    exitExportSupported: true,
    redLines: Object.freeze({
      covertTracking: false,
      pricingOrDenyingCare: false,
      mandatedMonitoring: false,
      unreviewedIndividualAuthorityReporting: false
    }),
    reviewedAt: raw.reviewedAt
  });

  return Object.freeze({
    ok: true,
    contract,
    clinicalActionAuthorized: false,
    employmentActionAuthorized: false
  });
}
