// T-EXP-07 (extending T-H27-01 vertical gap registry) — Blind-Spot & Freshness Registry.
// Pure, deterministic, fail-closed. Empty is NEVER zero: expected-but-missing, stale, unparseable
// or future-dated signals remain explicitly unknown with value: null and are never interpolated.
import { isValidIsoTimestamp } from "../../shared/kernel/isoTimestamp.ts";

export type SignalFreshnessStatus =
  | "fresh"
  | "delayed"
  | "stale"
  | "missing"
  | "unparseable"
  | "invalid-future"
  | "invalid-value";

export interface ExpectedSignalSpec {
  readonly signalId: string;
  readonly organSystem: string;
  readonly source: string;
  readonly unit: string;
  readonly freshWithinMs: number;
  readonly delayedWithinMs: number;
}

export interface SignalObservationInput {
  readonly signalId: string;
  readonly value: unknown;
  readonly unit?: unknown;
  readonly observedAt?: unknown;
  readonly source?: unknown;
}

export interface EvaluatedSignalSlot {
  readonly signalId: string;
  readonly organSystem: string;
  readonly source: string;
  readonly unit: string;
  readonly status: SignalFreshnessStatus;
  readonly value: number | null;
  readonly observedAt: string | null;
  readonly ageMs: number | null;
  readonly truthClass: "measured" | "unknown";
  readonly gapLabel: string | null;
}

export interface BlindSpotReport {
  readonly ok: true;
  readonly evaluatedAtMs: number;
  readonly expectedCount: number;
  readonly freshCount: number;
  readonly delayedCount: number;
  readonly staleCount: number;
  readonly missingCount: number;
  readonly invalidCount: number;
  readonly blindSpotCount: number;
  readonly freshCoverageRatio: number;
  readonly slots: readonly EvaluatedSignalSlot[];
  readonly blindSpots: readonly EvaluatedSignalSlot[];
}

export interface BlindSpotRejection {
  readonly ok: false;
  readonly reason: "invalid-input" | "invalid-spec" | "duplicate-signal-id";
  readonly detail: string;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
}

export function evaluateBlindSpots(
  expectedSignals: unknown,
  observations: unknown,
  nowMs: number
): BlindSpotReport | BlindSpotRejection {
  if (!Number.isFinite(nowMs)) {
    return { ok: false, reason: "invalid-input", detail: "nowMs must be a finite epoch millisecond timestamp" };
  }
  if (!Array.isArray(expectedSignals) || expectedSignals.length === 0) {
    return { ok: false, reason: "invalid-input", detail: "expectedSignals must be a non-empty array" };
  }
  if (!Array.isArray(observations)) {
    return { ok: false, reason: "invalid-input", detail: "observations must be an array" };
  }

  const specs: ExpectedSignalSpec[] = [];
  const seenSpecIds = new Set<string>();
  for (const raw of expectedSignals) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, reason: "invalid-spec", detail: "expected signal spec must be an object" };
    }
    const s = raw as Record<string, unknown>;
    if (!nonEmpty(s.signalId) || !nonEmpty(s.organSystem) || !nonEmpty(s.source) || !nonEmpty(s.unit)) {
      return { ok: false, reason: "invalid-spec", detail: "signalId, organSystem, source, and unit are required" };
    }
    if (seenSpecIds.has(s.signalId)) {
      return { ok: false, reason: "duplicate-signal-id", detail: `duplicate expected signalId: ${s.signalId}` };
    }
    if (
      typeof s.freshWithinMs !== "number" ||
      typeof s.delayedWithinMs !== "number" ||
      !Number.isFinite(s.freshWithinMs) ||
      !Number.isFinite(s.delayedWithinMs) ||
      s.freshWithinMs <= 0 ||
      s.delayedWithinMs < s.freshWithinMs
    ) {
      return {
        ok: false,
        reason: "invalid-spec",
        detail: `signal ${s.signalId} requires 0 < freshWithinMs <= delayedWithinMs`
      };
    }
    seenSpecIds.add(s.signalId);
    specs.push({
      signalId: s.signalId.trim(),
      organSystem: s.organSystem.trim(),
      source: s.source.trim(),
      unit: s.unit.trim(),
      freshWithinMs: s.freshWithinMs,
      delayedWithinMs: s.delayedWithinMs
    });
  }

  // Pick the most recent valid observation per signalId (ignore unknown signals rather than crashing).
  const latestById = new Map<string, { obs: SignalObservationInput; parsedMs: number | null }>();
  for (const rawObs of observations) {
    if (!rawObs || typeof rawObs !== "object" || Array.isArray(rawObs)) continue;
    const obs = rawObs as SignalObservationInput;
    if (typeof obs.signalId !== "string" || !seenSpecIds.has(obs.signalId)) continue;
    const parsedMs = isValidIsoTimestamp(obs.observedAt) ? Date.parse(obs.observedAt) : null;
    const prev = latestById.get(obs.signalId);
    if (!prev) {
      latestById.set(obs.signalId, { obs, parsedMs });
      continue;
    }
    if (parsedMs !== null && parsedMs <= nowMs && (prev.parsedMs === null || prev.parsedMs > nowMs || parsedMs > prev.parsedMs)) {
      latestById.set(obs.signalId, { obs, parsedMs });
    }
  }

  const slots: EvaluatedSignalSlot[] = [];
  let freshCount = 0;
  let delayedCount = 0;
  let staleCount = 0;
  let missingCount = 0;
  let invalidCount = 0;

  for (const spec of specs) {
    const entry = latestById.get(spec.signalId);
    if (!entry) {
      missingCount += 1;
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "missing",
        value: null,
        observedAt: null,
        ageMs: null,
        truthClass: "unknown",
        gapLabel: "VERTICAL GAP — EXPECTED SIGNAL MISSING"
      }));
      continue;
    }

    const { obs, parsedMs } = entry;
    if (parsedMs === null) {
      invalidCount += 1;
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "unparseable",
        value: null,
        observedAt: null,
        ageMs: null,
        truthClass: "unknown",
        gapLabel: "BLIND SPOT — INVALID OR MISSING TIMESTAMP"
      }));
      continue;
    }

    if (parsedMs > nowMs) {
      invalidCount += 1;
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "invalid-future",
        value: null,
        observedAt: obs.observedAt as string,
        ageMs: parsedMs - nowMs,
        truthClass: "unknown",
        gapLabel: "BLIND SPOT — FUTURE TIMESTAMP REJECTED"
      }));
      continue;
    }

    const unitMismatch = obs.unit !== undefined && obs.unit !== spec.unit;
    if (typeof obs.value !== "number" || !Number.isFinite(obs.value) || unitMismatch) {
      invalidCount += 1;
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "invalid-value",
        value: null,
        observedAt: obs.observedAt as string,
        ageMs: nowMs - parsedMs,
        truthClass: "unknown",
        gapLabel: unitMismatch ? "BLIND SPOT — UNIT MISMATCH" : "BLIND SPOT — NON-NUMERIC VALUE"
      }));
      continue;
    }

    const ageMs = nowMs - parsedMs;
    if (ageMs <= spec.freshWithinMs) {
      freshCount += 1;
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "fresh",
        value: obs.value,
        observedAt: obs.observedAt as string,
        ageMs,
        truthClass: "measured",
        gapLabel: null
      }));
    } else if (ageMs <= spec.delayedWithinMs) {
      delayedCount += 1;
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "delayed",
        value: obs.value,
        observedAt: obs.observedAt as string,
        ageMs,
        truthClass: "measured",
        gapLabel: "DELAYED — OUTSIDE FRESH WINDOW"
      }));
    } else {
      staleCount += 1;
      // Stale observations are not presented as current measured values.
      slots.push(Object.freeze({
        signalId: spec.signalId,
        organSystem: spec.organSystem,
        source: spec.source,
        unit: spec.unit,
        status: "stale",
        value: null,
        observedAt: obs.observedAt as string,
        ageMs,
        truthClass: "unknown",
        gapLabel: "BLIND SPOT — STALE SIGNAL"
      }));
    }
  }

  const blindSpots = slots.filter((s) => s.status !== "fresh" && s.status !== "delayed");
  return Object.freeze({
    ok: true,
    evaluatedAtMs: nowMs,
    expectedCount: specs.length,
    freshCount,
    delayedCount,
    staleCount,
    missingCount,
    invalidCount,
    blindSpotCount: blindSpots.length,
    freshCoverageRatio: Number((freshCount / specs.length).toFixed(4)),
    slots: Object.freeze(slots),
    blindSpots: Object.freeze(blindSpots)
  });
}
