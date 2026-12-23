// Body Timeline: the person's own recorded numbers, organ system by organ system,
// as they stood at any moment they chose on a time slider.
//
// Honest by construction:
// - Only real recorded events are used. The state "at t" for a metric is the last
//   reading at or before t (metricSnapshotAt), never an interpolated value.
// - A metric with no reading yet at t is simply absent, not filled in.
// - Ranges come only from JENIS_LAB, the lab ranges the app already records with
//   their source. Vital signs get no range here; we do not invent thresholds.
// - "Changed since the previous reading" compares two real readings. It is a
//   trend in recorded numbers, never a cause and never a prediction.
import { JENIS_LAB } from '../../../lib/lab.ts'
import { eventsForMetric, metricSnapshotAt, type LongitudinalPatientState } from '../../../lib/panaceaLongitudinalState.ts'
import { sistemUntukMetrik } from '../../../lib/sinyalPribadiSistem.ts'
import type { BodySystemId } from '../../../lib/bodySystemSourceWave.ts'

const DAY_MS = 86_400_000

export type RangeStatus = 'below' | 'within' | 'above' | 'no-range'
export type Change = 'up' | 'down' | 'same' | 'first'

export interface TimelineReading {
  metric: string
  value: number
  unit?: string
  recordedAt: string
  /** Whole days between the reading and the moment on the slider. */
  ageDays: number
  range: { low?: number; high?: number; source: string } | null
  status: RangeStatus
  change: Change
  previousValue: number | null
  readingsSoFar: number
}

export interface TimelineSystem { system: BodySystemId; readings: TimelineReading[] }

function labRange(metric: string) {
  if (!metric.startsWith('lab.')) return null
  const jenis = JENIS_LAB.find((j) => `lab.${j.id}` === metric)
  if (!jenis || (jenis.bawah === undefined && jenis.atas === undefined)) return null
  return { low: jenis.bawah, high: jenis.atas, source: jenis.sumber }
}

function statusFor(value: number, range: TimelineReading['range']): RangeStatus {
  if (!range) return 'no-range'
  if (range.low !== undefined && value < range.low) return 'below'
  if (range.high !== undefined && value > range.high) return 'above'
  return 'within'
}

/** Metrics that map to a body system and carry numeric values. */
function mappedMetrics(state: LongitudinalPatientState): string[] {
  return Object.keys(state.metricEventIds).filter((m) => sistemUntukMetrik(m) !== null)
}

/**
 * The moments the slider can stop at: every distinct time a mapped numeric
 * reading was recorded, oldest first. Unparseable times are skipped.
 */
export function timelineStops(state: LongitudinalPatientState): string[] {
  const set = new Set<string>()
  for (const m of mappedMetrics(state)) {
    for (const e of eventsForMetric(state, m)) {
      if (typeof e.value === 'number' && Number.isFinite(e.value) && Number.isFinite(Date.parse(e.recordedAt))) set.add(e.recordedAt)
    }
  }
  return [...set].sort((a, b) => Date.parse(a) - Date.parse(b))
}

/** Each system's readings as they stood at `at`, systems with data only. */
export function systemsAt(state: LongitudinalPatientState, at: string): TimelineSystem[] {
  const atMs = Date.parse(at)
  if (!Number.isFinite(atMs)) return []
  const bySystem = new Map<BodySystemId, TimelineReading[]>()
  for (const metric of mappedMetrics(state)) {
    const snap = metricSnapshotAt(state, metric, atMs)
    if (!snap || typeof snap.latest.value !== 'number' || !Number.isFinite(snap.latest.value)) continue
    const value = snap.latest.value
    const prev = snap.previous && typeof snap.previous.value === 'number' && snap.previous.unit === snap.latest.unit ? snap.previous.value : null
    const range = labRange(metric)
    const reading: TimelineReading = {
      metric,
      value,
      unit: snap.latest.unit,
      recordedAt: snap.latest.recordedAt,
      ageDays: Math.floor((atMs - Date.parse(snap.latest.recordedAt)) / DAY_MS),
      range,
      status: statusFor(value, range),
      change: prev === null ? 'first' : value > prev ? 'up' : value < prev ? 'down' : 'same',
      previousValue: prev,
      readingsSoFar: snap.eventCount,
    }
    const system = sistemUntukMetrik(metric)!
    bySystem.set(system, [...(bySystem.get(system) ?? []), reading])
  }
  return [...bySystem.entries()]
    .map(([system, readings]) => ({ system, readings: readings.sort((a, b) => a.metric.localeCompare(b.metric)) }))
    .sort((a, b) => a.system.localeCompare(b.system))
}
