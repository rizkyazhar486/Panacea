// T-EXP-01 — Domain Manifest Schema & Fail-Closed Validator (Expansion Pathway §4 & §5).
// Pure, deterministic, zero-dependency module. Reuses T-H27-03 (validateDatasetProvenance) for lawfulSources.
// Every domain must reuse the canonical kernel (identity, consent, provenance, time, units), declare a
// falsifiable outcome measure + kill criterion, pass an abuse/harm review, and prove a working exit path.
import { isValidIsoTimestamp } from "../../shared/kernel/isoTimestamp.ts";
import {
  validateDatasetProvenance,
  type DatasetProvenanceRecord
} from "./datasetProvenanceGate.ts";

export const EVIDENCE_LEVELS = ["E0", "E1", "E2", "E3"] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];

export interface DomainKernelReuse {
  readonly identity: string;
  readonly consent: string;
  readonly provenance: string;
  readonly time: string;
  readonly units: string;
  readonly noNewSilo: true;
}

export interface DomainOutcomeMeasure {
  readonly metric: string;
  readonly baseline: string;
  readonly target: string;
  readonly comparison: string;
  readonly falsifiable: true;
}

export interface DomainAbuseHarmReview {
  readonly assessedAt: string;
  readonly risks: readonly string[];
  readonly mitigations: readonly string[];
}

export interface DomainExitPath {
  readonly exportSupported: true;
  readonly revocationSupported: true;
  readonly verifiedByTest: string;
}

export interface DomainManifest {
  readonly id: string;
  readonly name: string;
  readonly ring: 0 | 1 | 2 | 3 | 4 | 5;
  readonly evidenceLevel: EvidenceLevel;
  readonly namedUsers: readonly string[];
  readonly realProblem: string;
  readonly lawfulSources: readonly DatasetProvenanceRecord[];
  readonly kernelReuse: DomainKernelReuse;
  readonly outcomeMeasure: DomainOutcomeMeasure;
  readonly killCriterion: string;
  readonly abuseHarmReview: DomainAbuseHarmReview;
  readonly exitPath: DomainExitPath;
}

export type DomainManifestRejectionReason =
  | "invalid-input"
  | "missing-field"
  | "invalid-ring"
  | "invalid-evidence-level"
  | "missing-named-users"
  | "missing-lawful-sources"
  | "invalid-lawful-source"
  | "duplicate-source-id"
  | "kernel-reuse-incomplete"
  | "new-silo-forbidden"
  | "outcome-measure-invalid"
  | "not-falsifiable"
  | "abuse-harm-review-incomplete"
  | "abuse-harm-review-in-future"
  | "exit-path-incomplete"
  | "duplicate-domain-id"
  | "ring-expansion-blocked";

export interface DomainManifestRejection {
  readonly ok: false;
  readonly reason: DomainManifestRejectionReason;
  readonly detail: string;
}

export interface DomainManifestApproval {
  readonly ok: true;
  readonly manifest: DomainManifest;
  readonly clinicallyValidated: false;
}

export type DomainManifestResult = DomainManifestApproval | DomainManifestRejection;

export interface DomainCatalogApproval {
  readonly ok: true;
  readonly count: number;
  readonly ids: readonly string[];
  readonly rings: readonly number[];
}

const DOMAIN_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_TEXT = 2000;

function nonEmpty(value: unknown, max = MAX_TEXT): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function nonEmptyStringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const out: string[] = [];
  for (const item of value) {
    if (!nonEmpty(item, 500)) return null;
    out.push(item.trim());
  }
  return out;
}

function reject(reason: DomainManifestRejectionReason, detail: string): DomainManifestRejection {
  return { ok: false, reason, detail };
}

export function validateDomainManifest(input: unknown, nowMs: number): DomainManifestResult {
  if (!Number.isFinite(nowMs)) {
    return reject("invalid-input", "nowMs must be a finite epoch millisecond timestamp");
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return reject("invalid-input", "domain manifest must be a plain object");
  }
  const raw = input as Record<string, unknown>;

  if (!nonEmpty(raw.id, 100) || !DOMAIN_ID_PATTERN.test(raw.id)) {
    return reject("missing-field", "id must be lowercase kebab-case (1..100 chars)");
  }
  if (!nonEmpty(raw.name, 200)) {
    return reject("missing-field", "name is required");
  }
  if (typeof raw.ring !== "number" || !Number.isInteger(raw.ring) || raw.ring < 0 || raw.ring > 5) {
    return reject("invalid-ring", `ring must be an integer 0..5, got ${String(raw.ring)}`);
  }
  if (!EVIDENCE_LEVELS.includes(raw.evidenceLevel as EvidenceLevel)) {
    return reject("invalid-evidence-level", `evidenceLevel must be E0..E3, got ${String(raw.evidenceLevel)}`);
  }
  const namedUsers = nonEmptyStringList(raw.namedUsers);
  if (!namedUsers) {
    return reject("missing-named-users", "namedUsers must be a non-empty array of strings");
  }
  if (!nonEmpty(raw.realProblem)) {
    return reject("missing-field", "realProblem is required");
  }
  if (!nonEmpty(raw.killCriterion)) {
    return reject("missing-field", "killCriterion is required");
  }

  // Lawful sources reuse T-H27-03 fail-closed dataset provenance gate.
  if (!Array.isArray(raw.lawfulSources) || raw.lawfulSources.length === 0) {
    return reject("missing-lawful-sources", "at least one lawfulSources provenance record is required");
  }
  const seenSourceIds = new Set<string>();
  const validatedSources: DatasetProvenanceRecord[] = [];
  for (const src of raw.lawfulSources) {
    const srcResult = validateDatasetProvenance(src, nowMs);
    if (!srcResult.ok) {
      return reject("invalid-lawful-source", `lawfulSources entry rejected (${srcResult.reason}): ${srcResult.detail}`);
    }
    if (seenSourceIds.has(srcResult.record.id)) {
      return reject("duplicate-source-id", `duplicate lawfulSources id: ${srcResult.record.id}`);
    }
    seenSourceIds.add(srcResult.record.id);
    validatedSources.push(srcResult.record);
  }

  // Kernel reuse (Expansion Pathway §4: no new patient or person silo).
  const reuse = raw.kernelReuse;
  if (!reuse || typeof reuse !== "object" || Array.isArray(reuse)) {
    return reject("kernel-reuse-incomplete", "kernelReuse object is required");
  }
  const reuseObj = reuse as Record<string, unknown>;
  if (reuseObj.noNewSilo !== true) {
    return reject("new-silo-forbidden", "kernelReuse.noNewSilo must be strictly true");
  }
  for (const key of ["identity", "consent", "provenance", "time", "units"] as const) {
    if (!nonEmpty(reuseObj[key], 300)) {
      return reject("kernel-reuse-incomplete", `kernelReuse.${key} must reference an existing kernel primitive`);
    }
  }

  // Falsifiable outcome measure.
  const outcome = raw.outcomeMeasure;
  if (!outcome || typeof outcome !== "object" || Array.isArray(outcome)) {
    return reject("outcome-measure-invalid", "outcomeMeasure object is required");
  }
  const outcomeObj = outcome as Record<string, unknown>;
  if (outcomeObj.falsifiable !== true) {
    return reject("not-falsifiable", "outcomeMeasure.falsifiable must be strictly true");
  }
  for (const key of ["metric", "baseline", "target", "comparison"] as const) {
    if (!nonEmpty(outcomeObj[key], 500)) {
      return reject("outcome-measure-invalid", `outcomeMeasure.${key} is required`);
    }
  }

  // Abuse and harm review (Expansion Pathway §5 gate 5).
  const harm = raw.abuseHarmReview;
  if (!harm || typeof harm !== "object" || Array.isArray(harm)) {
    return reject("abuse-harm-review-incomplete", "abuseHarmReview object is required");
  }
  const harmObj = harm as Record<string, unknown>;
  if (!isValidIsoTimestamp(harmObj.assessedAt)) {
    return reject("abuse-harm-review-incomplete", "abuseHarmReview.assessedAt must be valid ISO-8601 with timezone");
  }
  if (Date.parse(harmObj.assessedAt) > nowMs) {
    return reject("abuse-harm-review-in-future", `abuseHarmReview.assessedAt ${harmObj.assessedAt} is after nowMs`);
  }
  const risks = nonEmptyStringList(harmObj.risks);
  const mitigations = nonEmptyStringList(harmObj.mitigations);
  if (!risks || !mitigations) {
    return reject("abuse-harm-review-incomplete", "abuseHarmReview requires non-empty risks and mitigations arrays");
  }

  // Exit path (export + revocation verified by test).
  const exit = raw.exitPath;
  if (!exit || typeof exit !== "object" || Array.isArray(exit)) {
    return reject("exit-path-incomplete", "exitPath object is required");
  }
  const exitObj = exit as Record<string, unknown>;
  if (exitObj.exportSupported !== true || exitObj.revocationSupported !== true) {
    return reject("exit-path-incomplete", "exitPath.exportSupported and exitPath.revocationSupported must be strictly true");
  }
  if (!nonEmpty(exitObj.verifiedByTest, 300)) {
    return reject("exit-path-incomplete", "exitPath.verifiedByTest must name the executable verification test");
  }

  const manifest: DomainManifest = Object.freeze({
    id: raw.id,
    name: raw.name.trim(),
    ring: raw.ring as 0 | 1 | 2 | 3 | 4 | 5,
    evidenceLevel: raw.evidenceLevel as EvidenceLevel,
    namedUsers: Object.freeze(namedUsers),
    realProblem: raw.realProblem.trim(),
    lawfulSources: Object.freeze(validatedSources),
    kernelReuse: Object.freeze({
      identity: (reuseObj.identity as string).trim(),
      consent: (reuseObj.consent as string).trim(),
      provenance: (reuseObj.provenance as string).trim(),
      time: (reuseObj.time as string).trim(),
      units: (reuseObj.units as string).trim(),
      noNewSilo: true
    }),
    outcomeMeasure: Object.freeze({
      metric: (outcomeObj.metric as string).trim(),
      baseline: (outcomeObj.baseline as string).trim(),
      target: (outcomeObj.target as string).trim(),
      comparison: (outcomeObj.comparison as string).trim(),
      falsifiable: true
    }),
    killCriterion: raw.killCriterion.trim(),
    abuseHarmReview: Object.freeze({
      assessedAt: harmObj.assessedAt,
      risks: Object.freeze(risks),
      mitigations: Object.freeze(mitigations)
    }),
    exitPath: Object.freeze({
      exportSupported: true,
      revocationSupported: true,
      verifiedByTest: (exitObj.verifiedByTest as string).trim()
    })
  });

  return Object.freeze({
    ok: true,
    manifest,
    clinicallyValidated: false
  });
}

// Validates a catalog of domain manifests and enforces Expansion Pathway §5 ring progression:
// a higher ring (r > 0) may only be admitted at evidenceLevel >= E1 when ring r-1 has at least one slice at E2/E3.
export function validateDomainManifestCatalog(
  inputs: unknown,
  nowMs: number
): DomainCatalogApproval | DomainManifestRejection {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return reject("invalid-input", "domain catalog must be a non-empty array");
  }
  const seenIds = new Set<string>();
  const manifests: DomainManifest[] = [];
  for (const item of inputs) {
    const res = validateDomainManifest(item, nowMs);
    if (!res.ok) return res;
    if (seenIds.has(res.manifest.id)) {
      return reject("duplicate-domain-id", `duplicate domain id: ${res.manifest.id}`);
    }
    seenIds.add(res.manifest.id);
    manifests.push(res.manifest);
  }

  for (const m of manifests) {
    if (m.ring > 0 && m.evidenceLevel !== "E0") {
      const priorRingProven = manifests.some(
        (prev) => prev.ring === m.ring - 1 && (prev.evidenceLevel === "E2" || prev.evidenceLevel === "E3")
      );
      if (!priorRingProven) {
        return reject(
          "ring-expansion-blocked",
          `domain ${m.id} (ring ${m.ring}, ${m.evidenceLevel}) requires ring ${m.ring - 1} to have at least one E2+ slice`
        );
      }
    }
  }

  const ids = manifests.map((m) => m.id).sort();
  const rings = [...new Set(manifests.map((m) => m.ring))].sort((a, b) => a - b);
  return Object.freeze({ ok: true, count: manifests.length, ids: Object.freeze(ids), rings: Object.freeze(rings) });
}
