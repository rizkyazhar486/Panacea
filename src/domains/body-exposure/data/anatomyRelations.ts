// Canonical anatomy relations for the Body-system source targets, generated from the released Uberon human view by
// scripts/bangun/ambil-relasi-uberon.mjs. Each relation keeps the Uberon relation it came from and both term ids, so
// every claim shown in the Body superpage can be looked up in the ontology. The data is generic anatomy: it says
// which vessels supply an organ in the reference ontology, never anything about a particular person.

import type { BodySystemId } from './bodySystems.ts'

export type AnatomyRelationKind = 'part_of' | 'supplies_blood_to' | 'drains_blood_from' | 'innervates'

export interface AnatomyTerm {
  readonly id: string
  readonly label: string
  readonly fma: string | null
  readonly humanAttested: boolean
}

export interface AnatomyRelation {
  readonly relation: AnatomyRelationKind
  readonly from: string
  readonly to: string
  readonly fromLabel: string
  readonly toLabel: string
  readonly fromFma: string | null
  readonly toFma: string | null
  /** The relation as Uberon writes it; `innervated_by` is stored as `innervates` with the ends swapped. */
  readonly uberonRelation: string
  readonly uberonRelationId: string | null
  /** The source Uberon attributes the axiom to, when it names one. */
  readonly source: string | null
}

export interface AnatomyRelationTarget {
  readonly terms: readonly AnatomyTerm[]
  /** Relations dropped because an end has no human attestation (no FMA cross-reference, not in the HRA subset). */
  readonly excludedNotHumanAttested: number
  readonly relations: readonly AnatomyRelation[]
}

export interface AnatomyRelationsData {
  readonly provenance: {
    readonly source: string
    readonly sourceUrl: string
    readonly release: string
    readonly license: string
    readonly sha256: string
    readonly generator: string
    readonly humanFilter: string
    readonly scope: string
  }
  readonly targets: Readonly<Record<string, AnatomyRelationTarget>>
}

/** The generated file is a few hundred kilobytes, so the UI loads it on demand instead of in the Body bundle. */
export async function loadAnatomyRelations(): Promise<AnatomyRelationsData> {
  const module = await import('./uberonAnatomyRelations.json')
  return module.default as AnatomyRelationsData
}

export function anatomyRelationTarget(data: AnatomyRelationsData, systemId: BodySystemId, targetId: string) {
  return data.targets[`${systemId}/${targetId}`] ?? null
}

export interface AnatomyTargetConnections {
  /** Vessels Uberon says supply blood to one of the target's terms. */
  readonly suppliedBy: readonly AnatomyRelation[]
  readonly drainedBy: readonly AnatomyRelation[]
  /** Nerves Uberon says innervate one of the target's terms. */
  readonly innervatedBy: readonly AnatomyRelation[]
  /** What the target's own vessels or nerves reach, when the target is itself a vessel or nerve. */
  readonly supplies: readonly AnatomyRelation[]
  readonly drains: readonly AnatomyRelation[]
  readonly innervates: readonly AnatomyRelation[]
  readonly partOf: readonly AnatomyRelation[]
  readonly hasPart: readonly AnatomyRelation[]
}

export function anatomyTargetConnections(target: AnatomyRelationTarget): AnatomyTargetConnections {
  const own = new Set(target.terms.map((term) => term.id))
  const into = (kind: AnatomyRelationKind) => target.relations.filter((edge) => edge.relation === kind && own.has(edge.to) && !own.has(edge.from))
  const outOf = (kind: AnatomyRelationKind) => target.relations.filter((edge) => edge.relation === kind && own.has(edge.from))
  return {
    suppliedBy: into('supplies_blood_to'),
    drainedBy: into('drains_blood_from'),
    innervatedBy: into('innervates'),
    supplies: outOf('supplies_blood_to'),
    drains: outOf('drains_blood_from'),
    innervates: outOf('innervates'),
    partOf: outOf('part_of'),
    hasPart: into('part_of'),
  }
}

export interface AnatomyRelationCoverage {
  /** Body-system source targets, the denominator of every count below. */
  readonly targets: number
  readonly withHumanAttestedTerm: number
  readonly withPartOf: number
  readonly withBloodSupply: number
  readonly withVenousDrainage: number
  readonly withInnervation: number
  readonly withoutAnyRelation: readonly string[]
  readonly relations: number
  readonly excludedNotHumanAttested: number
}

export function anatomyRelationCoverage(data: AnatomyRelationsData): AnatomyRelationCoverage {
  const entries = Object.entries(data.targets)
  const count = (test: (connections: AnatomyTargetConnections) => boolean) =>
    entries.filter(([, target]) => test(anatomyTargetConnections(target))).length
  return {
    targets: entries.length,
    withHumanAttestedTerm: entries.filter(([, target]) => target.terms.some((term) => term.humanAttested)).length,
    withPartOf: count((c) => c.partOf.length > 0 || c.hasPart.length > 0),
    withBloodSupply: count((c) => c.suppliedBy.length > 0 || c.supplies.length > 0),
    withVenousDrainage: count((c) => c.drainedBy.length > 0 || c.drains.length > 0),
    withInnervation: count((c) => c.innervatedBy.length > 0 || c.innervates.length > 0),
    withoutAnyRelation: entries.filter(([, target]) => target.relations.length === 0).map(([key]) => key),
    relations: entries.reduce((sum, [, target]) => sum + target.relations.length, 0),
    excludedNotHumanAttested: entries.reduce((sum, [, target]) => sum + target.excludedNotHumanAttested, 0),
  }
}
