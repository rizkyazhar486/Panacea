// Shared vocabulary for nonhuman research subjects. Nothing here is coral specific, so the next species group
// adds data, not a second schema. Human records never enter this domain (see engine/separation.ts).

/** What kind of evidence a shown object rests on. Every visual object and value carries exactly one. */
export const TRUTH_CLASSES = {
  observed: 'Counted or measured in the field',
  reference: 'Published by the data owner or a naming authority',
  reconstructed: 'Shape rebuilt from measurements of a real object',
  derived: 'Calculated from observed values with a stated formula',
  simulated: 'Drawn by a program; not a real object',
  hypothetical: 'An untested idea',
} as const
export type TruthClass = keyof typeof TRUTH_CLASSES

export interface TaxonIdentity {
  /** `worms:<AphiaID>`; null when no naming authority id was found in the source. Never guessed. */
  readonly id: string | null
  readonly scientificName: string
  readonly rank: string | null
  readonly authority: 'WoRMS' | null
  readonly lsid: string | null
  /** Where the id was read. Current acceptance of the name is a separate check, not implied here. */
  readonly idSource: string | null
  readonly acceptedNameCheckedOn: string | null
}

export const SUBJECT_LEVELS = ['individual', 'colony', 'population', 'ecosystem'] as const
export type SubjectLevel = (typeof SUBJECT_LEVELS)[number]

export interface BiologicalSubject {
  readonly id: string
  readonly level: SubjectLevel
  readonly label: string
  readonly taxa: readonly TaxonIdentity[]
  readonly partOf: string | null
  readonly truth: TruthClass
}

const LSID = /^urn:lsid:marinespecies\.org:taxname:([1-9]\d*)$/

export function taxonFromLsid(scientificName: string, lsid: string | null, rank: string | null, idSource: string): TaxonIdentity {
  const aphia = lsid ? LSID.exec(lsid)?.[1] : undefined
  if (lsid && !aphia) throw new Error(`Unreadable taxon id for ${scientificName}`)
  return {
    id: aphia ? `worms:${aphia}` : null, scientificName, rank, authority: aphia ? 'WoRMS' : null, lsid: aphia ? lsid : null,
    idSource: aphia ? idSource : null, acceptedNameCheckedOn: null,
  }
}

/** Problems that make a set of subjects unusable; an empty list means the set is consistent. */
export function subjectProblems(subjects: readonly BiologicalSubject[]): string[] {
  const byId = new Map(subjects.map((s) => [s.id, s]))
  const out: string[] = byId.size === subjects.length ? [] : ['duplicate subject id']
  for (const s of subjects) {
    if (s.level !== 'ecosystem' && s.taxa.length !== 1) out.push(`${s.id}: a ${s.level} needs exactly one taxon`)
    if (s.partOf === null) continue
    const parent = byId.get(s.partOf)
    if (!parent) out.push(`${s.id}: parent ${s.partOf} is missing`)
    else if (SUBJECT_LEVELS.indexOf(parent.level) <= SUBJECT_LEVELS.indexOf(s.level)) out.push(`${s.id}: parent must be a higher level`)
    else if (parent.level !== 'ecosystem' && parent.taxa[0]?.scientificName !== s.taxa[0]?.scientificName) out.push(`${s.id}: parent is another taxon`)
  }
  return out
}
