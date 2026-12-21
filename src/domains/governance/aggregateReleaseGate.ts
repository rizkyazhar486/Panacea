// T-EXP-08 — Aggregate Release Gate (Expansion Pathway §10, Lanes B & D).
// Pure, deterministic, fail-closed.
// Guarantees:
//   1. Hard floor on minCellSize (cannot be lowered below 5).
//   2. Deep rejection of any individual-level identifier field (no individual output from aggregate pipelines).
//   3. Primary suppression for positive counts < minCellSize.
//   4. Secondary (complementary) suppression so subtraction from the total cannot recover a single suppressed
//      cell or a suppressed sum < minCellSize. If safe suppression is impossible, suppresses the total too.

export const MIN_ALLOWED_CELL_SIZE = 5;

const FORBIDDEN_INDIVIDUAL_KEYS = new Set([
  "patientid",
  "patient_id",
  "userid",
  "user_id",
  "subjectid",
  "subject_id",
  "personid",
  "person_id",
  "nik",
  "ssn",
  "mrn",
  "rmnumber",
  "rm_number",
  "ihsid",
  "ihs_id",
  "email",
  "phone",
  "mobile",
  "name",
  "fullname",
  "full_name",
  "dob",
  "birthdate",
  "birth_date",
  "dateofbirth",
  "date_of_birth",
  "address",
  "devicemac",
  "device_mac",
  "ipaddress",
  "ip_address",
  "token",
  "ihsnumber"
]);

export interface AggregateCellInput {
  readonly cellKey: string;
  readonly count: number;
}

export interface ReleasedAggregateCell {
  readonly cellKey: string;
  readonly count: number | null;
  readonly suppressed: boolean;
  readonly suppressionReason: "none" | "primary-small-cell" | "secondary-complementary" | "zero-suppressed";
}

export interface AggregateReleaseApproval {
  readonly ok: true;
  readonly minCellSize: number;
  readonly publishedTotal: number | null;
  readonly totalSuppressed: boolean;
  readonly suppressedCellCount: number;
  readonly cells: readonly ReleasedAggregateCell[];
  readonly individualLevelOutputPermitted: false;
  readonly signalIsNotDiagnosis: true;
}

export type AggregateReleaseRejectionReason =
  | "invalid-input"
  | "threshold-below-floor"
  | "individual-identifier-forbidden"
  | "invalid-cell-count"
  | "duplicate-cell-key";

export interface AggregateReleaseRejection {
  readonly ok: false;
  readonly reason: AggregateReleaseRejectionReason;
  readonly detail: string;
}

export type AggregateReleaseResult = AggregateReleaseApproval | AggregateReleaseRejection;

function findForbiddenIdentifierKey(value: unknown, depth = 0): string | null {
  if (depth > 8 || value === null || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenIdentifierKey(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    const normalized = key.trim().toLowerCase();
    if (FORBIDDEN_INDIVIDUAL_KEYS.has(normalized)) return key;
    const hit = findForbiddenIdentifierKey(obj[key], depth + 1);
    if (hit) return hit;
  }
  return null;
}

export function releaseAggregateCounts(
  input: unknown,
  options: { readonly minCellSize?: number; readonly suppressZeros?: boolean } = {}
): AggregateReleaseResult {
  const minCellSize = options.minCellSize ?? MIN_ALLOWED_CELL_SIZE;
  if (typeof minCellSize !== "number" || !Number.isInteger(minCellSize) || minCellSize < MIN_ALLOWED_CELL_SIZE) {
    return {
      ok: false,
      reason: "threshold-below-floor",
      detail: `minCellSize must be an integer >= ${MIN_ALLOWED_CELL_SIZE}`
    };
  }

  if (!Array.isArray(input) || input.length === 0) {
    return { ok: false, reason: "invalid-input", detail: "aggregate input must be a non-empty array of cells" };
  }

  const forbiddenKey = findForbiddenIdentifierKey(input);
  if (forbiddenKey) {
    return {
      ok: false,
      reason: "individual-identifier-forbidden",
      detail: `individual identifier field forbidden in aggregate pipeline: ${forbiddenKey}`
    };
  }

  const seenKeys = new Set<string>();
  const normalized: Array<{ cellKey: string; count: number }> = [];
  for (const rawCell of input) {
    if (!rawCell || typeof rawCell !== "object" || Array.isArray(rawCell)) {
      return { ok: false, reason: "invalid-input", detail: "each aggregate cell must be an object" };
    }
    const cell = rawCell as Record<string, unknown>;
    if (typeof cell.cellKey !== "string" || !cell.cellKey.trim()) {
      return { ok: false, reason: "invalid-input", detail: "cellKey must be a non-empty string" };
    }
    if (typeof cell.count !== "number" || !Number.isInteger(cell.count) || cell.count < 0) {
      return {
        ok: false,
        reason: "invalid-cell-count",
        detail: `cell ${cell.cellKey} count must be a non-negative integer`
      };
    }
    const key = cell.cellKey.trim();
    if (seenKeys.has(key)) {
      return { ok: false, reason: "duplicate-cell-key", detail: `duplicate cellKey: ${key}` };
    }
    seenKeys.add(key);
    normalized.push({ cellKey: key, count: cell.count });
  }

  const total = normalized.reduce((acc, c) => acc + c.count, 0);
  const reasons = new Map<string, ReleasedAggregateCell["suppressionReason"]>();

  // Step 1: Primary suppression (0 < count < minCellSize).
  const suppressedPositiveKeys = new Set<string>();
  let suppressedSum = 0;
  for (const c of normalized) {
    if (c.count > 0 && c.count < minCellSize) {
      reasons.set(c.cellKey, "primary-small-cell");
      suppressedPositiveKeys.add(c.cellKey);
      suppressedSum += c.count;
    } else if (c.count === 0 && options.suppressZeros === true) {
      reasons.set(c.cellKey, "zero-suppressed");
    } else {
      reasons.set(c.cellKey, "none");
    }
  }

  // Step 2: Secondary complementary suppression (prevents exact single-cell recovery or small-sum disclosure
  // by subtracting visible cells from publishedTotal). Only positive cells count as complementary partners.
  if (suppressedPositiveKeys.size > 0) {
    const candidates = normalized
      .filter((c) => c.count > 0 && !suppressedPositiveKeys.has(c.cellKey))
      .sort((a, b) => a.count - b.count || (a.cellKey < b.cellKey ? -1 : a.cellKey > b.cellKey ? 1 : 0));

    for (const candidate of candidates) {
      if (suppressedPositiveKeys.size >= 2 && suppressedSum >= minCellSize) break;
      reasons.set(candidate.cellKey, "secondary-complementary");
      suppressedPositiveKeys.add(candidate.cellKey);
      suppressedSum += candidate.count;
    }
  }

  // Step 3: Suppress the published total if total itself is non-zero below minCellSize OR if primary suppression
  // could not be paired safely with at least 2 positive cells summing to >= minCellSize.
  const totalUnsafe =
    (total > 0 && total < minCellSize) ||
    (suppressedPositiveKeys.size > 0 && (suppressedPositiveKeys.size < 2 || suppressedSum < minCellSize));

  const cells: ReleasedAggregateCell[] = normalized.map((c) => {
    const reason = reasons.get(c.cellKey) ?? "none";
    const suppressed = reason !== "none";
    return Object.freeze({
      cellKey: c.cellKey,
      count: suppressed ? null : c.count,
      suppressed,
      suppressionReason: reason
    });
  });

  return Object.freeze({
    ok: true,
    minCellSize,
    publishedTotal: totalUnsafe ? null : total,
    totalSuppressed: totalUnsafe,
    suppressedCellCount: cells.filter((c) => c.suppressed).length,
    cells: Object.freeze(cells),
    individualLevelOutputPermitted: false,
    signalIsNotDiagnosis: true
  });
}

// Verifies that an attacker knowing the publishedTotal and all visible cells cannot deduce any exact
// individual suppressed cell value when cell counts are positive integers.
export function canRecoverSuppressedSingleCell(result: AggregateReleaseApproval): boolean {
  if (result.totalSuppressed || result.publishedTotal === null) return false;
  const suppressedNonZero = result.cells.filter(
    (c) => c.suppressionReason === "primary-small-cell" || c.suppressionReason === "secondary-complementary"
  );
  if (suppressedNonZero.length === 0) return false;
  if (suppressedNonZero.length === 1) return true;
  const visibleSum = result.cells.reduce((acc, c) => acc + (c.suppressed || c.count === null ? 0 : c.count), 0);
  const residual = result.publishedTotal - visibleSum;
  // Exact disclosure if residual is smaller than the minimum cell size.
  return residual < result.minCellSize;
}
