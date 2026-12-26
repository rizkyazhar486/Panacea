import type { EnvironmentObservation } from '../../../lib/wearableEnvironmentOS.ts'
import type { TruthClass } from './subject.ts'

/** Row shapes of the generated NOAA table. */
export type SiteRow = readonly [id: string, date: string, bank: string, minDepthM: number | null, maxDepthM: number | null, transectM: number, cover: readonly number[]]
export type PublishedRow = readonly [year: number, group: string, meanPct: number, se: number, sites: number]
export interface NcrmpFgbTable {
  readonly commit: string
  readonly years: readonly number[]
  readonly groups: readonly string[]
  readonly sourceSha256: Readonly<Record<string, string>>
  readonly sites: readonly SiteRow[]
  readonly published: readonly PublishedRow[]
  readonly species: ReadonlyArray<{ readonly name: string; readonly lsid: string | null; readonly rank: string | null; readonly cover: ReadonlyArray<readonly [number, number, number] | null> }>
}

/**
 * One dated value about one subject. It is the app's own EnvironmentObservation, so dive, weather and reef data stay
 * one schema, minus `confidence` (the survey gives none, and we do not invent one), minus the position (protected
 * species), and with a value that may be missing for a stated reason.
 */
export type ResearchObservation = Omit<EnvironmentObservation, 'confidence' | 'value' | 'lat' | 'lon'> & {
  readonly subjectId: string
  readonly truth: TruthClass
  readonly manifestId: string
} & ({ readonly value: number; readonly missing: null } | { readonly value: null; readonly missing: string })

export interface DatasetManifest {
  readonly id: string
  readonly title: string
  readonly sourceUrl: string
  readonly dataUrl: string
  readonly version: string
  readonly attribution: string
  readonly licence: string
  readonly allowedUse: string
  readonly redistribution: string
  readonly acquisition: string
  readonly taxonomicCoverage: string
  readonly environmentalContext: string
  readonly geographicSensitivity: string
  readonly limitations: readonly string[]
  readonly independentValidation: 'none' | 'partial' | 'complete'
  readonly licenceCheckedOn: string
}

/** Every field must say something. A manifest with a gap may not be shown as a source. */
export function manifestProblems(m: DatasetManifest): string[] {
  const out = Object.entries(m).filter(([, v]) => (typeof v === 'string' ? v.trim() === '' : v.length === 0)).map(([k]) => `${k} is empty`)
  for (const k of ['sourceUrl', 'dataUrl'] as const) if (!/^https:\/\/[^\s]+$/.test(m[k])) out.push(`${k} is not an https address`)
  return out
}
