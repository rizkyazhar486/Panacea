import type { NcrmpFgbTable, ResearchObservation, SiteRow } from '../model/survey.ts'
import { estimateCover, FGB_GRID_CELLS, type CoverEstimate } from './coverage.ts'

export interface GroupCover extends CoverEstimate { readonly group: string }
export type TimelineEntry =
  | { readonly year: number; readonly kind: 'survey'; readonly from: string; readonly to: string; readonly sites: number; readonly groups: readonly GroupCover[]; readonly missingDepth: number }
  | { readonly year: number; readonly kind: 'no-survey' }

const inYear = (rows: readonly SiteRow[], year: number) => rows.filter((r) => r[1].startsWith(`${year}-`))

/** One entry for every calendar year between the first and last survey. A year without a survey stays empty: no value is filled in. */
export function buildTimeline(table: NcrmpFgbTable): TimelineEntry[] {
  const first = Math.min(...table.years), last = Math.max(...table.years)
  return Array.from({ length: last - first + 1 }, (_, i): TimelineEntry => {
    const year = first + i
    const rows = inYear(table.sites, year)
    if (rows.length === 0) return { year, kind: 'no-survey' }
    const dates = rows.map((r) => r[1]).sort()
    return {
      year, kind: 'survey', from: dates[0], to: dates[dates.length - 1], sites: rows.length,
      groups: table.groups.map((group, g) => ({ group, ...estimateCover(rows.map((r) => r[6][g]), FGB_GRID_CELLS) })),
      missingDepth: rows.filter((r) => r[3] === null || r[4] === null).length,
    }
  })
}

/** Index of the next survey in a direction, or the same index when there is none. Playback never stops on an empty year. */
export function stepSurvey(timeline: readonly TimelineEntry[], from: number, direction: 1 | -1): number {
  for (let i = from + direction; i >= 0 && i < timeline.length; i += direction) if (timeline[i].kind === 'survey') return i
  return from
}

export interface PublishedCheck { readonly compared: number; readonly largestMeanGap: number; readonly largestSeGap: number }

/** Our estimates against the ones NOAA published from the same sites. Proves the arithmetic, not the ecology. */
export function compareWithPublished(table: NcrmpFgbTable, timeline: readonly TimelineEntry[]): PublishedCheck {
  let largestMeanGap = 0, largestSeGap = 0, compared = 0
  for (const [year, group, mean, se, sites] of table.published) {
    const entry = timeline.find((t) => t.year === year)
    const ours = entry?.kind === 'survey' ? entry.groups.find((g) => g.group === group) : undefined
    if (!ours || ours.n !== sites) throw new Error(`No matching estimate for ${group} ${year}`)
    largestMeanGap = Math.max(largestMeanGap, Math.abs(ours.mean - mean))
    largestSeGap = Math.max(largestSeGap, Math.abs(ours.se - se))
    compared++
  }
  return { compared, largestMeanGap, largestSeGap }
}

/** What this survey never recorded, so the screen can say so rather than leave a silent gap. */
export const NOT_RECORDED = ['water temperature', 'heat stress', 'salinity', 'light', 'water chemistry'] as const

/** A site's rows in the shared observation shape: cover per group, depth, and each unrecorded water variable as missing. */
export function siteObservations(table: NcrmpFgbTable, siteId: string, manifestId: string, subjectId: string): ResearchObservation[] {
  const row = table.sites.find((r) => r[0] === siteId)
  if (!row) throw new Error(`Unknown site ${siteId}`)
  const [id, date, , minDepth, maxDepth, , cover] = row
  const base = { observedAt: date, sourceClass: 'biodiversity-dataset', sourceRef: manifestId, subjectId, manifestId, truth: 'observed' } as const
  const value = (v: number | null) => (v === null ? { value: null, missing: 'left blank in the source' } as const : { value: v, missing: null } as const)
  return [
    ...table.groups.map((g, i) => ({ ...base, id: `${id}:cover:${i}`, domain: 'marine-biodiversity' as const, metric: `cover of ${g.toLowerCase()}`, unit: '%', ...value(cover[i]) })),
    { ...base, id: `${id}:depth-min`, domain: 'bathymetry', metric: 'shallowest depth', unit: 'm', ...value(minDepth) },
    { ...base, id: `${id}:depth-max`, domain: 'bathymetry', metric: 'deepest depth', unit: 'm', ...value(maxDepth) },
    ...NOT_RECORDED.map((m) => ({ ...base, id: `${id}:${m}`, domain: 'ocean' as const, metric: m, unit: '', value: null, missing: 'not recorded by this survey' })),
  ]
}
