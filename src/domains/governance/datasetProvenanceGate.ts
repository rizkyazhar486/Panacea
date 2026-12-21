// T-H27-03 — Dataset Provenance Gate (pure, deterministic, fail-closed).
// Reuses the shared kernel ISO-8601 validator; requires no Node APIs, network, clock or RNG.
// Limit stated plainly: this gate checks structural completeness and internal consistency of the
// provenance record. It does NOT certify legal validity; legal accountability stays with the steward.
import { isValidIsoTimestamp } from "../../shared/kernel/isoTimestamp.ts";

export const DATASET_TRUTH_CLASSES = [
  "measured",
  "derived",
  "simulated",
  "reference",
  "unknown"
] as const;

export type DatasetTruthClass = (typeof DATASET_TRUTH_CLASSES)[number];

export const CONSENT_OR_LICENCE_KINDS = [
  "open-licence",
  "permissioned-consent",
  "public-domain",
  "institutional-agreement",
  "owner-internal-synthetic"
] as const;

export type LicenceOrConsentKind = (typeof CONSENT_OR_LICENCE_KINDS)[number];

export const PROVENANCE_GATE_LIMIT =
  "Structural completeness and consistency check only; does not certify the legal licence or consent claim. Accountability remains with the named data steward.";

export interface StewardDeclaration {
  readonly stewardId: string;
  readonly statement: string;
  readonly declaredAt: string;
}

export interface DatasetProvenanceRecord {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly licenceKind: LicenceOrConsentKind;
  readonly licenceOrConsentScope: string;
  readonly jurisdiction: string;
  readonly retrievedAt: string;
  readonly sha256: string;
  readonly intendedUseLimits: readonly string[];
  readonly truthClass: DatasetTruthClass;
  readonly stewardDeclaration: StewardDeclaration;
}

export type DatasetProvenanceRejectionReason =
  | "invalid-input"
  | "missing-field"
  | "invalid-licence-kind"
  | "invalid-truth-class"
  | "invalid-retrieved-at"
  | "retrieved-in-future"
  | "invalid-sha256"
  | "missing-intended-use-limits"
  | "invalid-steward-declaration"
  | "steward-declared-in-future"
  | "duplicate-dataset-id";

export interface DatasetProvenanceRejection {
  readonly ok: false;
  readonly reason: DatasetProvenanceRejectionReason;
  readonly detail: string;
}

export interface DatasetProvenanceApproval {
  readonly ok: true;
  readonly record: DatasetProvenanceRecord;
  readonly limit: string;
  readonly legallyCertified: false;
  readonly humanReverificationRequired: false;
}

export type DatasetProvenanceResult = DatasetProvenanceApproval | DatasetProvenanceRejection;

export interface DatasetRegistryResult {
  readonly ok: true;
  readonly count: number;
  readonly ids: readonly string[];
  readonly limit: string;
  readonly legallyCertified: false;
}

const SHA256_LOWER_HEX = /^[0-9a-f]{64}$/;
const MAX_FIELD_CHARS = 500;
const MAX_STATEMENT_CHARS = 2000;

function nonEmpty(value: unknown, maxChars = MAX_FIELD_CHARS): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxChars;
}

function reject(reason: DatasetProvenanceRejectionReason, detail: string): DatasetProvenanceRejection {
  return { ok: false, reason, detail };
}

export function validateDatasetProvenance(input: unknown, nowMs: number): DatasetProvenanceResult {
  if (!Number.isFinite(nowMs)) {
    return reject("invalid-input", "nowMs must be a finite epoch millisecond timestamp");
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return reject("invalid-input", "dataset provenance record must be a plain object");
  }
  const raw = input as Record<string, unknown>;

  for (const field of ["id", "title", "source", "licenceOrConsentScope", "jurisdiction"] as const) {
    if (!nonEmpty(raw[field])) {
      return reject("missing-field", `required non-empty field missing or too long: ${field}`);
    }
  }

  if (!CONSENT_OR_LICENCE_KINDS.includes(raw.licenceKind as LicenceOrConsentKind)) {
    return reject("invalid-licence-kind", `unsupported licenceKind: ${String(raw.licenceKind)}`);
  }

  if (!DATASET_TRUTH_CLASSES.includes(raw.truthClass as DatasetTruthClass)) {
    return reject("invalid-truth-class", `unsupported truthClass: ${String(raw.truthClass)}`);
  }

  if (!isValidIsoTimestamp(raw.retrievedAt)) {
    return reject("invalid-retrieved-at", "retrievedAt must be a valid ISO-8601 timestamp with timezone");
  }
  if (Date.parse(raw.retrievedAt) > nowMs) {
    return reject("retrieved-in-future", `retrievedAt ${raw.retrievedAt} is after nowMs`);
  }

  if (typeof raw.sha256 !== "string" || !SHA256_LOWER_HEX.test(raw.sha256)) {
    return reject("invalid-sha256", "sha256 must be 64 lowercase hexadecimal characters");
  }

  if (!Array.isArray(raw.intendedUseLimits) || raw.intendedUseLimits.length === 0) {
    return reject("missing-intended-use-limits", "at least one intendedUseLimits entry is required");
  }
  const cleanedLimits: string[] = [];
  for (const limitItem of raw.intendedUseLimits) {
    if (!nonEmpty(limitItem, MAX_STATEMENT_CHARS)) {
      return reject("missing-intended-use-limits", "intendedUseLimits entries must be non-empty strings");
    }
    cleanedLimits.push(limitItem.trim());
  }

  const steward = raw.stewardDeclaration;
  if (!steward || typeof steward !== "object" || Array.isArray(steward)) {
    return reject("invalid-steward-declaration", "stewardDeclaration object is required");
  }
  const stewardObj = steward as Record<string, unknown>;
  if (!nonEmpty(stewardObj.stewardId) || !nonEmpty(stewardObj.statement, MAX_STATEMENT_CHARS)) {
    return reject("invalid-steward-declaration", "stewardId and statement are required");
  }
  if (!isValidIsoTimestamp(stewardObj.declaredAt)) {
    return reject("invalid-steward-declaration", "declaredAt must be a valid ISO-8601 timestamp with timezone");
  }
  if (Date.parse(stewardObj.declaredAt) > nowMs) {
    return reject("steward-declared-in-future", `declaredAt ${stewardObj.declaredAt} is after nowMs`);
  }

  const normalizedRecord: DatasetProvenanceRecord = Object.freeze({
    id: (raw.id as string).trim(),
    title: (raw.title as string).trim(),
    source: (raw.source as string).trim(),
    licenceKind: raw.licenceKind as LicenceOrConsentKind,
    licenceOrConsentScope: (raw.licenceOrConsentScope as string).trim(),
    jurisdiction: (raw.jurisdiction as string).trim(),
    retrievedAt: raw.retrievedAt,
    sha256: raw.sha256,
    intendedUseLimits: Object.freeze(cleanedLimits),
    truthClass: raw.truthClass as DatasetTruthClass,
    stewardDeclaration: Object.freeze({
      stewardId: (stewardObj.stewardId as string).trim(),
      statement: (stewardObj.statement as string).trim(),
      declaredAt: stewardObj.declaredAt
    })
  });

  return Object.freeze({
    ok: true,
    record: normalizedRecord,
    limit: PROVENANCE_GATE_LIMIT,
    legallyCertified: false,
    humanReverificationRequired: false
  });
}

export function validateDatasetProvenanceRegistry(
  inputs: unknown,
  nowMs: number
): DatasetRegistryResult | DatasetProvenanceRejection {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return reject("invalid-input", "dataset registry must be a non-empty array");
  }
  const seenIds = new Set<string>();
  const ids: string[] = [];
  for (const item of inputs) {
    const result = validateDatasetProvenance(item, nowMs);
    if (!result.ok) return result;
    if (seenIds.has(result.record.id)) {
      return reject("duplicate-dataset-id", `duplicate dataset id: ${result.record.id}`);
    }
    seenIds.add(result.record.id);
    ids.push(result.record.id);
  }
  ids.sort();
  return Object.freeze({
    ok: true,
    count: ids.length,
    ids: Object.freeze(ids),
    limit: PROVENANCE_GATE_LIMIT,
    legallyCertified: false
  });
}
