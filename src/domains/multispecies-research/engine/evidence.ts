import { sha256Hex } from '../../../shared/kernel/sha256.ts'
import { taxonFromLsid, type BiologicalSubject } from '../model/subject.ts'
import type { DatasetManifest, NcrmpFgbTable } from '../model/survey.ts'
import { FGB_GRID_CELLS } from './coverage.ts'
import { compareWithPublished, NOT_RECORDED, type TimelineEntry } from './surveyTimeline.ts'
import { assertNonhumanRecord } from './separation.ts'

export const REEF_ID = 'reef:flower-garden-banks'

/** The reef and the coral populations the survey recorded. Single colonies and polyps were not recorded, so none are listed. */
export function reefSubjects(table: NcrmpFgbTable): BiologicalSubject[] {
  const taxa = table.species.map((s) => taxonFromLsid(s.name, s.lsid, s.rank, 'NCRMP_DWC_cover_All_regions_years.rda'))
  return [
    { id: REEF_ID, level: 'ecosystem', label: 'Flower Garden Banks coral cap', taxa, partOf: null, truth: 'observed' },
    ...taxa.map((t): BiologicalSubject => ({ id: `${REEF_ID}/${t.id ?? t.scientificName}`, level: 'population', label: t.scientificName, taxa: [t], partOf: REEF_ID, truth: 'observed' })),
  ]
}

/** Five separate yardsticks. A finished screen says nothing about the other four. */
export const REEF_STATUS = {
  engineering: 'Working slice',
  computation: 'Checked against NOAA’s own published means and standard errors',
  fieldValidation: 'Not done: needs independently annotated reef images or surveys and a coral ecologist',
  regulatory: 'None sought; research and education only',
  operation: 'Not used by any reef manager',
} as const

export interface EvidenceRecord { readonly digest: string; readonly record: Readonly<Record<string, unknown>> }

/** Everything needed to repeat one year’s figures without this app. The digest covers the record exactly as exported. */
export function buildEvidence(table: NcrmpFgbTable, manifest: DatasetManifest, timeline: readonly TimelineEntry[], year: number): EvidenceRecord {
  const entry = timeline.find((t) => t.year === year)
  if (entry?.kind !== 'survey') throw new Error(`No survey in ${year}`)
  const coral = entry.groups[0]
  const record = {
    claim: `Mean stony coral cover on the coral cap was ${coral.mean.toFixed(1)}% in ${year}.`,
    truth: { siteRows: 'observed', means: 'derived', publishedMeans: 'reference', drawing: 'simulated' },
    status: REEF_STATUS,
    formula: { cover: 'coral points / valid points * 100', mean: 'sum(y)/n', se: 'sqrt((s^2/n)*(1-n/N))', range95: 'mean +/- 1.96*se', N: FGB_GRID_CELLS, reference: 'Cochran, Sampling Techniques, 3rd ed., 1977, simple random sampling without replacement' },
    estimates: entry.groups,
    check: compareWithPublished(table, timeline),
    siteColumns: ['id', 'date', 'bank', 'minDepthM', 'maxDepthM', 'transectM', `cover % of ${table.groups.join(' | ')}`],
    sites: table.sites.filter((r) => r[1].startsWith(`${year}-`)),
    missing: { depthBlank: entry.missingDepth, notRecorded: NOT_RECORDED, yearsWithoutSurvey: timeline.filter((t) => t.kind === 'no-survey').map((t) => t.year) },
    source: manifest,
    sourceSha256: table.sourceSha256,
    rebuild: 'python3 -I scripts/bangun/ambil-terumbu-fgb.py <clone of dataUrl at version>',
  }
  assertNonhumanRecord(record)
  return { digest: sha256Hex(JSON.stringify(record)), record }
}
