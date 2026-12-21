// T-EXP-10 — Gated Outbreak Surveillance Engine (Expansion Pathway §10, Lane B).
// Integrates PR #2894's syndromic outbreak surveillance capability behind T-EXP-06 (surveillance
// contract) and T-EXP-08 (aggregate release gate with complementary suppression).
// Pure, deterministic, zero external deps: no Date.now(), no Math.random(), no node:* imports.
// Cross-domain rule: imports ONLY from ../governance/index.ts.
import {
  validateSurveillanceContract,
  releaseAggregateCounts,
  canRecoverSuppressedSingleCell,
  MIN_ALLOWED_CELL_SIZE
} from "../governance/index.ts";

export type OutbreakRiskLevel =
  | "NORMAL_CONTAINED"
  | "CLUSTER_WATCH"
  | "OUTBREAK_WARNING_CRITICAL"
  | "SUPPRESSED_BELOW_THRESHOLD";

export interface SyndromicStratumInput {
  readonly facilityKey: string;
  readonly totalCases: number;
  readonly highFeverCases: number;
  readonly respiratorySyndromeCases: number;
}

export interface GatedOutbreakStratumOutput {
  readonly facilityKey: string;
  readonly suppressed: boolean;
  readonly suppressionReason: "none" | "primary-small-cell" | "secondary-complementary" | "zero-suppressed";
  readonly totalCases: number | null;
  readonly highFeverCases: number | null;
  readonly respiratorySyndromeCases: number | null;
  readonly riskLevel: OutbreakRiskLevel;
  readonly detectedAnomaly: string;
  readonly recommendedPublicHealthAction: string;
}

export interface GatedOutbreakApproval {
  readonly ok: true;
  readonly surveillanceId: string;
  readonly contractId: string;
  readonly minCellSize: number;
  readonly publishedTotalCases: number | null;
  readonly totalSuppressed: boolean;
  readonly suppressedFacilityCount: number;
  readonly epidemiologicalRiskLevel: OutbreakRiskLevel;
  readonly strata: readonly GatedOutbreakStratumOutput[];
  readonly fhirDiagnosticReportResource: {
    readonly resourceType: "DiagnosticReport";
    readonly id: string;
    readonly status: "preliminary";
    readonly code: "INFECTIOUS_DISEASE_SURVEILLANCE_PANEL";
  };
  readonly isClinicallyAuthoritative: false;
  readonly signalIsNotDiagnosis: true;
  readonly individualLevelOutputPermitted: false;
  readonly clinicallyReviewed: false;
}

export type GatedOutbreakRejectionReason =
  | "invalid-input"
  | "invalid-surveillance-contract"
  | "lane-b-required"
  | "invalid-stratum"
  | "duplicate-facility-key"
  | "individual-identifier-forbidden"
  | "threshold-below-floor"
  | "reidentification-risk-detected";

export interface GatedOutbreakRejection {
  readonly ok: false;
  readonly reason: GatedOutbreakRejectionReason;
  readonly detail: string;
}

export type GatedOutbreakResult = GatedOutbreakApproval | GatedOutbreakRejection;

const RISK_RANK: Record<OutbreakRiskLevel, number> = {
  SUPPRESSED_BELOW_THRESHOLD: 0,
  NORMAL_CONTAINED: 1,
  CLUSTER_WATCH: 2,
  OUTBREAK_WARNING_CRITICAL: 3
};

function reject(reason: GatedOutbreakRejectionReason, detail: string): GatedOutbreakRejection {
  return { ok: false, reason, detail };
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function evaluateGatedOutbreakSurveillance(input: {
  readonly contract: unknown;
  readonly strata: unknown;
  readonly minCellSize?: number;
  readonly nowMs: number;
}): GatedOutbreakResult {
  if (!input || typeof input !== "object" || Array.isArray(input) || !Number.isFinite(input.nowMs)) {
    return reject("invalid-input", "input object with finite nowMs is required");
  }

  // 1. Validate Lane B surveillance contract (T-EXP-06).
  const contractRes = validateSurveillanceContract(input.contract, input.nowMs);
  if (!contractRes.ok) {
    return reject(
      "invalid-surveillance-contract",
      `surveillance contract rejected (${contractRes.reason}): ${contractRes.detail}`
    );
  }
  if (contractRes.contract.lane !== "B" || contractRes.contract.aggregateReleaseGateRequired !== true) {
    return reject(
      "lane-b-required",
      "outbreak surveillance requires lane B with aggregateReleaseGateRequired: true"
    );
  }

  const minCellSize = input.minCellSize ?? MIN_ALLOWED_CELL_SIZE;
  if (typeof minCellSize !== "number" || !Number.isInteger(minCellSize) || minCellSize < MIN_ALLOWED_CELL_SIZE) {
    return reject("threshold-below-floor", `minCellSize must be an integer >= ${MIN_ALLOWED_CELL_SIZE}`);
  }

  if (!Array.isArray(input.strata) || input.strata.length === 0) {
    return reject("invalid-input", "strata must be a non-empty array of facility aggregate counts");
  }

  // 2. Scan raw strata through aggregate release gate first so any embedded individual identifier
  //    (e.g., patientId, nik, email, name) is rejected fail-closed before any aggregation occurs.
  const precheckPayload = input.strata.map((raw, idx) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { cellKey: `invalid-${idx}`, count: -1 };
    }
    const obj = raw as Record<string, unknown>;
    return {
      ...obj,
      cellKey: typeof obj.facilityKey === "string" ? obj.facilityKey : "",
      count: typeof obj.totalCases === "number" ? obj.totalCases : -1
    };
  });

  const releaseRes = releaseAggregateCounts(precheckPayload, { minCellSize });
  if (!releaseRes.ok) {
    if (releaseRes.reason === "individual-identifier-forbidden") {
      return reject("individual-identifier-forbidden", releaseRes.detail);
    }
    if (releaseRes.reason === "duplicate-cell-key") {
      return reject("duplicate-facility-key", releaseRes.detail);
    }
    if (releaseRes.reason === "threshold-below-floor") {
      return reject("threshold-below-floor", releaseRes.detail);
    }
    return reject("invalid-stratum", releaseRes.detail);
  }

  if (canRecoverSuppressedSingleCell(releaseRes)) {
    return reject(
      "reidentification-risk-detected",
      "suppressed cell could be recovered by subtracting visible cells from published total"
    );
  }

  // 3. Validate syndromic sub-counts (must be non-negative integers <= totalCases).
  const byKey = new Map<
    string,
    { facilityKey: string; totalCases: number; highFeverCases: number; respiratorySyndromeCases: number }
  >();
  for (const raw of input.strata) {
    const obj = raw as Record<string, unknown>;
    const facilityKey = (obj.facilityKey as string).trim();
    const totalCases = obj.totalCases as number;
    const highFeverCases = obj.highFeverCases;
    const respiratorySyndromeCases = obj.respiratorySyndromeCases;
    if (!isNonNegativeInt(highFeverCases) || !isNonNegativeInt(respiratorySyndromeCases)) {
      return reject(
        "invalid-stratum",
        `facility ${facilityKey} requires non-negative integer highFeverCases and respiratorySyndromeCases`
      );
    }
    if (highFeverCases > totalCases || respiratorySyndromeCases > totalCases) {
      return reject(
        "invalid-stratum",
        `facility ${facilityKey} sub-counts cannot exceed totalCases (${totalCases})`
      );
    }
    byKey.set(facilityKey, { facilityKey, totalCases, highFeverCases, respiratorySyndromeCases });
  }

  // 4. Emit gated per-facility signals ONLY for unsuppressed strata (count >= minCellSize).
  //    Suppressed strata never reveal counts or leak whether a small cluster exists.
  const strataOutputs: GatedOutbreakStratumOutput[] = [];
  let highestRisk: OutbreakRiskLevel = "SUPPRESSED_BELOW_THRESHOLD";

  for (const cell of releaseRes.cells) {
    const source = byKey.get(cell.cellKey);
    if (!source || cell.suppressed || cell.count === null) {
      strataOutputs.push(
        Object.freeze({
          facilityKey: cell.cellKey,
          suppressed: true,
          suppressionReason: cell.suppressionReason,
          totalCases: null,
          highFeverCases: null,
          respiratorySyndromeCases: null,
          riskLevel: "SUPPRESSED_BELOW_THRESHOLD",
          detectedAnomaly: "Suppressed to protect small-cell privacy under aggregate release gate.",
          recommendedPublicHealthAction: "No stratum-level output released; wait for safe aggregate volume."
        })
      );
      continue;
    }

    const total = cell.count;
    const feverRatio = total > 0 ? source.highFeverCases / total : 0;
    const respRatio = total > 0 ? source.respiratorySyndromeCases / total : 0;

    let riskLevel: OutbreakRiskLevel = "NORMAL_CONTAINED";
    let detectedAnomaly = "Normal baseline syndromic distribution within facility stratum.";
    let recommendedPublicHealthAction = "Maintain standard aggregate epidemiological surveillance.";

    if (total >= releaseRes.minCellSize && feverRatio >= 0.8 && respRatio >= 0.7) {
      riskLevel = "OUTBREAK_WARNING_CRITICAL";
      detectedAnomaly = `Critical syndromic signal: aggregate stratum (n=${total}) shows >=80% high fever and >=70% respiratory symptoms. Hypothesis for human epidemiologist review only.`;
      recommendedPublicHealthAction =
        "Escalate preliminary aggregate signal to infection control and public health epidemiologist for verification.";
    } else if (total >= releaseRes.minCellSize && (feverRatio >= 0.5 || respRatio >= 0.5)) {
      riskLevel = "CLUSTER_WATCH";
      detectedAnomaly = `Elevated syndromic ratio in aggregate stratum (n=${total}). Hypothesis for human epidemiologist review only.`;
      recommendedPublicHealthAction =
        "Monitor daily aggregate velocity and review diagnostic testing capacity with public health team.";
    }

    if (RISK_RANK[riskLevel] > RISK_RANK[highestRisk]) {
      highestRisk = riskLevel;
    }

    strataOutputs.push(
      Object.freeze({
        facilityKey: source.facilityKey,
        suppressed: false,
        suppressionReason: "none",
        totalCases: total,
        highFeverCases: source.highFeverCases,
        respiratorySyndromeCases: source.respiratorySyndromeCases,
        riskLevel,
        detectedAnomaly,
        recommendedPublicHealthAction
      })
    );
  }

  const surveillanceId = `OUTBREAK-${contractRes.contract.id}-${String(Math.trunc(input.nowMs))}`;

  return Object.freeze({
    ok: true,
    surveillanceId,
    contractId: contractRes.contract.id,
    minCellSize: releaseRes.minCellSize,
    publishedTotalCases: releaseRes.publishedTotal,
    totalSuppressed: releaseRes.totalSuppressed,
    suppressedFacilityCount: releaseRes.suppressedCellCount,
    epidemiologicalRiskLevel: highestRisk,
    strata: Object.freeze(strataOutputs),
    fhirDiagnosticReportResource: Object.freeze({
      resourceType: "DiagnosticReport",
      id: `DR-${contractRes.contract.id}-${String(Math.trunc(input.nowMs))}`,
      // Invariant: unreviewed AI/automated surveillance signals stay preliminary, never final.
      status: "preliminary",
      code: "INFECTIOUS_DISEASE_SURVEILLANCE_PANEL"
    }),
    isClinicallyAuthoritative: false,
    signalIsNotDiagnosis: true,
    individualLevelOutputPermitted: false,
    clinicallyReviewed: false
  });
}
