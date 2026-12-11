// Reads a released Uberon OBO file (the human view) into its live UBERON terms. Pure: OBO text in, terms out.
// Shared by the generators that write Uberon-derived data, so every one of them reads the release the same way:
// obsolete terms are dropped, and subclass links or relations that Uberon only asserts for another taxon
// (general class axioms) are left out.

export type SynonymScope = 'EXACT' | 'NARROW' | 'BROAD' | 'RELATED'

export interface UberonSynonym {
  readonly text: string
  readonly scope: SynonymScope
}

export interface UberonRelationship {
  readonly rel: string
  readonly target: string
  /** The source Uberon attributes the axiom to, when it names one. */
  readonly source: string | null
}

export interface UberonTerm {
  readonly id: string
  readonly name: string
  /** First FMA (Foundational Model of Anatomy) cross-reference, or null. */
  readonly fma: string | null
  /** Member of Uberon's human_reference_atlas subset (HuBMAP Human Reference Atlas). */
  readonly hra: boolean
  readonly synonyms: readonly UberonSynonym[]
  /** Direct UBERON superclasses. */
  readonly isA: readonly string[]
  /** Relations to other UBERON terms. */
  readonly relationships: readonly UberonRelationship[]
}

export interface UberonRelease {
  readonly header: string
  readonly terms: ReadonlyMap<string, UberonTerm>
  /** Typedef id to its Relation Ontology id, e.g. part_of to BFO:0000050. */
  readonly typedefXref: ReadonlyMap<string, string>
}

export function parseUberonObo(text: string): UberonRelease {
  const header = text.slice(0, text.indexOf('\n['))
  const terms = new Map<string, UberonTerm>()
  const typedefXref = new Map<string, string>()
  for (const block of text.split('\n[').slice(1)) {
    const kind = block.slice(0, block.indexOf(']'))
    const id = /^id: (\S+)$/m.exec(block)?.[1]
    if (!id) continue
    if (kind === 'Typedef') {
      const xref = /^xref: (\S+)$/m.exec(block)?.[1]
      if (xref) typedefXref.set(id, xref)
      continue
    }
    if (kind !== 'Term' || !id.startsWith('UBERON:') || /^is_obsolete: true$/m.test(block)) continue
    const name = /^name: (.+)$/m.exec(block)?.[1] ?? ''
    const fma = /^xref: (FMA:\d+)/m.exec(block)?.[1] ?? null
    const hra = /^subset: human_reference_atlas$/m.test(block)
    const synonyms: UberonSynonym[] = []
    for (const [, quoted, scope] of block.matchAll(/^synonym: "((?:[^"\\]|\\.)*)" (EXACT|NARROW|BROAD|RELATED)/gm)) {
      synonyms.push({ text: quoted.replaceAll('\\"', '"'), scope: scope as SynonymScope })
    }
    const isA: string[] = []
    for (const [, target, qualifiers = ''] of block.matchAll(/^is_a: (UBERON:\d+)(?: \{([^}]*)\})?/gm)) {
      if (!/gci_/.test(qualifiers)) isA.push(target)
    }
    const relationships: UberonRelationship[] = []
    for (const [, rel, target, qualifiers = ''] of block.matchAll(/^relationship: (\S+) (UBERON:\d+)(?: \{([^}]*)\})?/gm)) {
      if (/gci_/.test(qualifiers)) continue
      relationships.push({ rel, target, source: /source="([^"]+)"/.exec(qualifiers)?.[1] ?? null })
    }
    terms.set(id, { id, name, fma, hra, synonyms, isA, relationships })
  }
  return { header, terms, typedefXref }
}

/**
 * Attested in humans: an FMA cross-reference or membership of the HRA subset. The human view still keeps classes
 * with no taxon constraint (zebrafish and amphibian structures among them), so this is checked, never assumed.
 */
export function isHumanAttested(term: UberonTerm): boolean {
  return term.fma !== null || term.hra
}

/** Every term reachable from `id` through is_a and part_of, not including `id` itself. */
export function uberonAncestors(release: UberonRelease, id: string): Set<string> {
  const seen = new Set<string>()
  const stack = [id]
  while (stack.length > 0) {
    const term = release.terms.get(stack.pop()!)
    if (!term) continue
    const parents = [...term.isA, ...term.relationships.filter((edge) => edge.rel === 'part_of').map((edge) => edge.target)]
    for (const parent of parents) {
      if (!seen.has(parent)) {
        seen.add(parent)
        stack.push(parent)
      }
    }
  }
  seen.delete(id)
  return seen
}
