// T-EXP-09 (tying T-H27-06 drift & T-H27-07 evidence ledger) — System-Safety Ledger.
// Pure, deterministic, immutable append-only ledger (every mutation returns a fresh frozen ledger).
// Keeps prediction-versus-reality records INCLUDING bad months (never silently drops poor periods),
// computes calibration / Reality Gap metrics honestly, and manages adverse-event / near-miss intake
// where ONLY a named human reviewer (never an AI actor) may mark an event "reviewed".
import { isValidIsoTimestamp } from "../../shared/kernel/isoTimestamp.ts";

export const SAFETY_EVENT_SEVERITIES = ["near-miss", "low", "moderate", "high", "critical"] as const;
export type SafetyEventSeverity = (typeof SAFETY_EVENT_SEVERITIES)[number];

export const SAFETY_EVENT_STATUSES = ["open", "escalated", "reviewed"] as const;
export type SafetyEventStatus = (typeof SAFETY_EVENT_STATUSES)[number];

export interface PredictionRealityEntry {
  readonly id: string;
  readonly period: string;
  readonly modelId: string;
  readonly predictedValue: number;
  readonly observedValue: number;
  readonly unit: string;
  readonly probabilityRange01?: boolean;
  readonly recordedAt: string;
}

export interface PeriodCalibrationSummary {
  readonly period: string;
  readonly count: number;
  readonly mae: number;
  readonly rmse: number;
  readonly meanBias: number;
  readonly maxAbsError: number;
  readonly brierScore: number | null;
}

export interface SafetyEventEntry {
  readonly id: string;
  readonly occurredAt: string;
  readonly severity: SafetyEventSeverity;
  readonly summary: string;
  readonly status: SafetyEventStatus;
  readonly humanReviewerId: string | null;
  readonly reviewedAt: string | null;
}

export interface SystemSafetyLedger {
  readonly predictions: readonly PredictionRealityEntry[];
  readonly events: readonly SafetyEventEntry[];
}

export type SafetyLedgerRejectionReason =
  | "invalid-input"
  | "duplicate-id"
  | "invalid-timestamp"
  | "timestamp-in-future"
  | "invalid-numeric-value"
  | "probability-out-of-range"
  | "invalid-severity"
  | "invalid-status"
  | "human-reviewer-required"
  | "ai-reviewer-forbidden"
  | "event-not-found";

export interface SafetyLedgerRejection {
  readonly ok: false;
  readonly reason: SafetyLedgerRejectionReason;
  readonly detail: string;
}

export type SafetyLedgerResult =
  | { readonly ok: true; readonly ledger: SystemSafetyLedger }
  | SafetyLedgerRejection;

export interface CalibrationReport {
  readonly totalEntries: number;
  readonly overallMae: number | null;
  readonly overallRmse: number | null;
  readonly overallMeanBias: number | null;
  readonly overallBrierScore: number | null;
  readonly periods: readonly PeriodCalibrationSummary[];
  readonly badPeriodsPreserved: true;
}

const AI_ACTOR_PATTERN = /^(ai|bot|llm|agent|model|assistant|gemini|claude|gpt|codex|system)(?:[-_:.\s]|$)/i;

function nonEmpty(value: unknown, max = 500): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function reject(reason: SafetyLedgerRejectionReason, detail: string): SafetyLedgerRejection {
  return { ok: false, reason, detail };
}

export function createEmptySafetyLedger(): SystemSafetyLedger {
  return Object.freeze({
    predictions: Object.freeze([]),
    events: Object.freeze([])
  });
}

export function appendPredictionOutcome(
  ledger: SystemSafetyLedger,
  input: unknown,
  nowMs: number
): SafetyLedgerResult {
  if (!Number.isFinite(nowMs)) return reject("invalid-input", "nowMs must be finite");
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return reject("invalid-input", "prediction outcome entry must be an object");
  }
  const raw = input as Record<string, unknown>;
  for (const field of ["id", "period", "modelId", "unit"] as const) {
    if (!nonEmpty(raw[field], 200)) return reject("invalid-input", `${field} is required`);
  }
  if (ledger.predictions.some((p) => p.id === (raw.id as string).trim())) {
    return reject("duplicate-id", `duplicate prediction entry id: ${raw.id}`);
  }
  if (!isValidIsoTimestamp(raw.recordedAt)) {
    return reject("invalid-timestamp", "recordedAt must be valid ISO-8601 with timezone");
  }
  if (Date.parse(raw.recordedAt) > nowMs) {
    return reject("timestamp-in-future", `recordedAt ${raw.recordedAt} is after nowMs`);
  }
  if (
    typeof raw.predictedValue !== "number" ||
    typeof raw.observedValue !== "number" ||
    !Number.isFinite(raw.predictedValue) ||
    !Number.isFinite(raw.observedValue)
  ) {
    return reject("invalid-numeric-value", "predictedValue and observedValue must be finite numbers");
  }
  const isProb = raw.probabilityRange01 === true;
  if (isProb) {
    if (
      raw.predictedValue < 0 ||
      raw.predictedValue > 1 ||
      (raw.observedValue !== 0 && raw.observedValue !== 1)
    ) {
      return reject(
        "probability-out-of-range",
        "probability calibration requires predictedValue in [0,1] and observedValue in {0,1}"
      );
    }
  }

  const entry: PredictionRealityEntry = Object.freeze({
    id: (raw.id as string).trim(),
    period: (raw.period as string).trim(),
    modelId: (raw.modelId as string).trim(),
    predictedValue: raw.predictedValue,
    observedValue: raw.observedValue,
    unit: (raw.unit as string).trim(),
    ...(isProb ? { probabilityRange01: true } : {}),
    recordedAt: raw.recordedAt
  });

  return Object.freeze({
    ok: true,
    ledger: Object.freeze({
      predictions: Object.freeze([...ledger.predictions, entry]),
      events: ledger.events
    })
  });
}

function summarizeGroup(entries: readonly PredictionRealityEntry[]) {
  const n = entries.length;
  let absSum = 0;
  let sqSum = 0;
  let biasSum = 0;
  let maxAbs = 0;
  let brierSum = 0;
  let brierCount = 0;
  for (const e of entries) {
    const err = e.predictedValue - e.observedValue;
    const absErr = Math.abs(err);
    absSum += absErr;
    sqSum += err * err;
    biasSum += err;
    if (absErr > maxAbs) maxAbs = absErr;
    if (e.probabilityRange01 === true) {
      brierSum += err * err;
      brierCount += 1;
    }
  }
  return {
    mae: Number((absSum / n).toFixed(4)),
    rmse: Number(Math.sqrt(sqSum / n).toFixed(4)),
    meanBias: Number((biasSum / n).toFixed(4)),
    maxAbsError: Number(maxAbs.toFixed(4)),
    brierScore: brierCount > 0 ? Number((brierSum / brierCount).toFixed(4)) : null
  };
}

export function computeCalibrationReport(ledger: SystemSafetyLedger): CalibrationReport {
  if (ledger.predictions.length === 0) {
    return Object.freeze({
      totalEntries: 0,
      overallMae: null,
      overallRmse: null,
      overallMeanBias: null,
      overallBrierScore: null,
      periods: Object.freeze([]),
      badPeriodsPreserved: true
    });
  }

  const byPeriod = new Map<string, PredictionRealityEntry[]>();
  for (const p of ledger.predictions) {
    const list = byPeriod.get(p.period);
    if (list) list.push(p);
    else byPeriod.set(p.period, [p]);
  }

  const periodNames = [...byPeriod.keys()].sort();
  const periods: PeriodCalibrationSummary[] = periodNames.map((period) => {
    const list = byPeriod.get(period) as PredictionRealityEntry[];
    const stats = summarizeGroup(list);
    return Object.freeze({
      period,
      count: list.length,
      mae: stats.mae,
      rmse: stats.rmse,
      meanBias: stats.meanBias,
      maxAbsError: stats.maxAbsError,
      brierScore: stats.brierScore
    });
  });

  const overall = summarizeGroup(ledger.predictions);
  return Object.freeze({
    totalEntries: ledger.predictions.length,
    overallMae: overall.mae,
    overallRmse: overall.rmse,
    overallMeanBias: overall.meanBias,
    overallBrierScore: overall.brierScore,
    periods: Object.freeze(periods),
    badPeriodsPreserved: true
  });
}

export function recordSafetyEvent(
  ledger: SystemSafetyLedger,
  input: unknown,
  nowMs: number
): SafetyLedgerResult {
  if (!Number.isFinite(nowMs)) return reject("invalid-input", "nowMs must be finite");
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return reject("invalid-input", "safety event entry must be an object");
  }
  const raw = input as Record<string, unknown>;
  if (!nonEmpty(raw.id, 200) || !nonEmpty(raw.summary, 2000)) {
    return reject("invalid-input", "id and summary are required");
  }
  if (ledger.events.some((e) => e.id === (raw.id as string).trim())) {
    return reject("duplicate-id", `duplicate safety event id: ${raw.id}`);
  }
  if (!isValidIsoTimestamp(raw.occurredAt)) {
    return reject("invalid-timestamp", "occurredAt must be valid ISO-8601 with timezone");
  }
  if (Date.parse(raw.occurredAt) > nowMs) {
    return reject("timestamp-in-future", `occurredAt ${raw.occurredAt} is after nowMs`);
  }
  if (!SAFETY_EVENT_SEVERITIES.includes(raw.severity as SafetyEventSeverity)) {
    return reject("invalid-severity", `unsupported severity: ${String(raw.severity)}`);
  }
  const status = (raw.status ?? "open") as SafetyEventStatus;
  if (!SAFETY_EVENT_STATUSES.includes(status)) {
    return reject("invalid-status", `unsupported status: ${String(raw.status)}`);
  }
  if (status === "reviewed") {
    return reject("human-reviewer-required", "new safety events cannot start pre-reviewed; use markSafetyEventReviewed");
  }

  const entry: SafetyEventEntry = Object.freeze({
    id: (raw.id as string).trim(),
    occurredAt: raw.occurredAt,
    severity: raw.severity as SafetyEventSeverity,
    summary: (raw.summary as string).trim(),
    status,
    humanReviewerId: null,
    reviewedAt: null
  });

  return Object.freeze({
    ok: true,
    ledger: Object.freeze({
      predictions: ledger.predictions,
      events: Object.freeze([...ledger.events, entry])
    })
  });
}

export function markSafetyEventReviewed(
  ledger: SystemSafetyLedger,
  eventId: string,
  humanReviewerId: unknown,
  reviewedAt: unknown,
  nowMs: number
): SafetyLedgerResult {
  if (!Number.isFinite(nowMs)) return reject("invalid-input", "nowMs must be finite");
  if (!nonEmpty(eventId, 200)) return reject("invalid-input", "eventId is required");
  if (!nonEmpty(humanReviewerId, 200)) {
    return reject("human-reviewer-required", "named humanReviewerId is required");
  }
  const reviewer = humanReviewerId.trim();
  if (AI_ACTOR_PATTERN.test(reviewer)) {
    return reject("ai-reviewer-forbidden", `AI actor cannot review a safety event: ${reviewer}`);
  }
  if (!isValidIsoTimestamp(reviewedAt)) {
    return reject("invalid-timestamp", "reviewedAt must be valid ISO-8601 with timezone");
  }
  if (Date.parse(reviewedAt) > nowMs) {
    return reject("timestamp-in-future", `reviewedAt ${reviewedAt} is after nowMs`);
  }

  const idx = ledger.events.findIndex((e) => e.id === eventId.trim());
  if (idx === -1) {
    return reject("event-not-found", `safety event not found: ${eventId}`);
  }

  const updated = ledger.events.map((e, i) =>
    i === idx
      ? Object.freeze({
          ...e,
          status: "reviewed" as const,
          humanReviewerId: reviewer,
          reviewedAt
        })
      : e
  );

  return Object.freeze({
    ok: true,
    ledger: Object.freeze({
      predictions: ledger.predictions,
      events: Object.freeze(updated)
    })
  });
}
