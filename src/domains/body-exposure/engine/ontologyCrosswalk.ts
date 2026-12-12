// Pemetaan struktur tubuh ke ID ontologi (Uberon/FMA) dari tabel crosswalk HuBMAP/HRA, dicocokkan lewat nama sumber persis.
// Murni (tanpa DOM/jaringan): masukan baris CSV dan daftar struktur, keluaran peta + alasan penolakan. Gagal-tertutup: ID kosong, format salah,
// atau dua baris dengan nama sama tetapi ID berbeda TIDAK dipetakan (tidak ada tebakan); struktur tanpa baris tidak diberi ID.

import { isHumanAttested, uberonAncestors, type UberonRelease } from './uberonObo.ts'

export interface CrosswalkRow { node_name: string; OntologyID: string; label: string }
export interface StructureRef { panacea_structure_id: string; panacea_body_id: string; panacea_source_raw_name: string }
export interface CrosswalkEntry { id: string; label: string }
export interface Rejected { node_name: string; reason: string }
export interface CrosswalkResult {
  map: Record<string, CrosswalkEntry>
  rejected: Rejected[]
  /** baris CSV yang tidak cocok dengan struktur mana pun pada tubuh ini (mis. simpul pengelompokan) */
  unmatched_rows: string[]
  structures_total: number
}

export const ONTOLOGY_ID = /^(UBERON|FMA):\d{1,9}$/

export function buildCrosswalk(rows: readonly CrosswalkRow[], structures: readonly StructureRef[], bodyId: string): CrosswalkResult {
  const mine = structures.filter((s) => s.panacea_body_id === bodyId)
  const byRaw = new Map<string, string[]>()
  for (const s of mine) byRaw.set(s.panacea_source_raw_name, [...(byRaw.get(s.panacea_source_raw_name) ?? []), s.panacea_structure_id])

  const rejected: Rejected[] = []
  const seen = new Map<string, CrosswalkRow>()
  const conflicted = new Set<string>()
  for (const r of rows) {
    const name = (r.node_name ?? '').trim()
    const id = (r.OntologyID ?? '').trim()
    if (!name) { rejected.push({ node_name: '', reason: 'empty node name' }); continue }
    if (!id) { rejected.push({ node_name: name, reason: 'empty ontology id' }); continue }
    if (!ONTOLOGY_ID.test(id)) { rejected.push({ node_name: name, reason: `ontology id is not UBERON:n or FMA:n (${id})` }); continue }
    const prev = seen.get(name)
    if (prev && prev.OntologyID.trim() !== id) { conflicted.add(name); continue }
    seen.set(name, { node_name: name, OntologyID: id, label: (r.label ?? '').trim() })
  }
  for (const name of conflicted) { seen.delete(name); rejected.push({ node_name: name, reason: 'two rows give the same name different ontology ids' }) }

  const map: Record<string, CrosswalkEntry> = {}
  const unmatched: string[] = []
  for (const [name, r] of seen) {
    const ids = byRaw.get(name)
    if (!ids) { unmatched.push(name); continue }
    for (const sid of ids) map[sid] = { id: r.OntologyID, label: r.label }
  }
  return { map, rejected, unmatched_rows: unmatched.sort(), structures_total: mine.length }
}

// Pemetaan lewat label Uberon, untuk tubuh yang tidak punya tabel crosswalk (mis. atlas saraf MNI152). Nama struktur
// harus sama persis dengan label Uberon atau sinonim EXACT-nya, unik di antara istilah yang teratestasi pada manusia
// (FMA atau subset HRA); selain itu struktur tidak diberi ID dan alasannya dicatat. Tidak ada kemiripan kabur.

export interface LabelStructureRef extends StructureRef {
  canonical_name: string
  panacea_laterality: string
  panacea_system: string
}
export interface LabelExclusion { rawName: RegExp; reason: string }
export interface LabelCrosswalkEntry extends CrosswalkEntry {
  fma: string | null
  basis: 'label' | 'exact_synonym'
  /** gloss dalam kurung yang dibuang dari nama; hanya diterima bila kata gloss itu ada di label/sinonim istilah */
  gloss?: string
  /** grup sistem atlas tidak termasuk leluhur is_a/part_of istilah ini di Uberon */
  outside_group?: true
}
/** Isi berkas public/bodyexposure/ontology.<tag>.json yang dibaca halaman, dari tabel crosswalk maupun dari label Uberon. */
export interface PublishedOntology {
  map: Record<string, CrosswalkEntry & Partial<LabelCrosswalkEntry>>
  /** hanya pada pemetaan lewat label Uberon: struktur tanpa ID beserta alasannya */
  unmapped?: Record<string, string>
  /** data-version rilis Uberon, bila ID dicocokkan lewat label */
  release?: string
}
export interface LabelCrosswalkResult {
  map: Record<string, LabelCrosswalkEntry>
  /** struktur tanpa ID beserta alasannya */
  unmapped: Record<string, string>
  structures_total: number
}

/** Kelas Uberon yang menjadi induk tiap grup sistem atlas; grup tanpa entri tidak diperiksa. */
export const SYSTEM_UBERON_ANCHORS: Readonly<Record<string, readonly string[]>> = {
  cardiovascular: ['UBERON:0001981'], // blood vessel
  peripheral: ['UBERON:0001021', 'UBERON:0000045', 'UBERON:0001810', 'UBERON:0000010'], // nerve, ganglion, nerve plexus, peripheral nervous system
  tracts: ['UBERON:0002316', 'UBERON:0001018'], // white matter, axon tract
  spinal: ['UBERON:0002240'], // spinal cord
  nervous: ['UBERON:0000955'], // brain
  fascia: ['UBERON:0002360'], // meninx
}

const SIDE_WORDS: Readonly<Record<string, readonly string[]>> = { left: ['left', 'l'], right: ['right', 'r'] }
// penanda sumber/dataset di akhir nama atlas, bukan bagian dari nama anatomi
const NAME_TAGS = new Set(['hcp', 'z-anatomy', 'venat', 'venat atlas', 'aan atlas', 'location marker', 'mra atlas iso-surface', 'venat atlas iso-surface'])
const CRANIAL_NUMERAL = /^(cn )?(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/

const normalize = (s: string) => s.replaceAll('–', '-').trim().toLowerCase().replace(/\s+/g, ' ')

/** Buang kurung di akhir nama hanya bila isinya sisi struktur itu sendiri, penanda dataset, atau nomor saraf kranial. */
function stripQualifiers(name: string, side: string): string {
  let out = name
  for (;;) {
    const m = /\s*\(([^()]*)\)\s*$/.exec(out)
    if (!m) return out
    const tokens = m[1].split(',').map((t) => t.trim().toLowerCase())
    if (!tokens.every((t) => SIDE_WORDS[side]?.includes(t) || NAME_TAGS.has(t) || CRANIAL_NUMERAL.test(t))) return out
    out = out.slice(0, m.index)
  }
}

/** Istilah itu sendiri atau salah satu leluhur is_a/part_of-nya adalah kelas induk grup. */
function inUberonGroup(release: UberonRelease, id: string, anchors: readonly string[]): boolean {
  const ancestors = uberonAncestors(release, id)
  return anchors.some((anchor) => anchor === id || ancestors.has(anchor))
}

type Lookup = { id: string; basis: LabelCrosswalkEntry['basis'] } | { ambiguous: string[] } | null

export function buildLabelCrosswalk(
  structures: readonly LabelStructureRef[],
  release: UberonRelease,
  bodyId: string,
  exclusions: readonly LabelExclusion[] = [],
): LabelCrosswalkResult {
  const index = { label: new Map<string, string[]>(), exact_synonym: new Map<string, string[]>() }
  const add = (byName: Map<string, string[]>, name: string, id: string) => {
    const key = normalize(name)
    byName.set(key, [...(byName.get(key) ?? []), id])
  }
  for (const term of release.terms.values()) {
    add(index.label, term.name, term.id)
    for (const synonym of term.synonyms) if (synonym.scope === 'EXACT') add(index.exact_synonym, synonym.text, term.id)
  }
  // istilah tanpa atestasi manusia tidak ikut dicocokkan sama sekali; human=false hanya dipakai untuk menjelaskan penolakan
  const lookup = (key: string, human = true): Lookup => {
    for (const basis of ['label', 'exact_synonym'] as const) {
      const ids = [...new Set(index[basis].get(key))].filter((id) => isHumanAttested(release.terms.get(id)!) === human)
      if (ids.length === 1) return { id: ids[0], basis }
      if (ids.length > 1) return { ambiguous: ids.sort() }
    }
    return null
  }
  const words = (id: string) => {
    const term = release.terms.get(id)!
    return normalize([term.name, ...term.synonyms.map((s) => s.text)].join(' '))
  }

  const map: Record<string, LabelCrosswalkEntry> = {}
  const unmapped: Record<string, string> = {}
  const mine = structures.filter((s) => s.panacea_body_id === bodyId)
  for (const s of mine) {
    const sid = s.panacea_structure_id
    const excluded = exclusions.find((e) => e.rawName.test(s.panacea_source_raw_name))
    if (excluded) { unmapped[sid] = `Excluded: ${excluded.reason}`; continue }

    const base = stripQualifiers(s.canonical_name, s.panacea_laterality)
    let hit = lookup(normalize(base))
    let gloss: string | undefined
    if (hit === null) {
      const g = /\s*\(([^()]+)\)/.exec(base)
      if (g) {
        const glossed = lookup(normalize(base.slice(0, g.index) + base.slice(g.index + g[0].length)))
        if (glossed && 'id' in glossed && words(glossed.id).includes(normalize(g[1]).replace(/^of /, ''))) { hit = glossed; gloss = g[1].trim() }
      }
    }
    if (hit === null) {
      const other = lookup(normalize(base), false)
      unmapped[sid] = other && 'id' in other
        ? `Not human-attested: the only Uberon term with this name, ${other.id} (${release.terms.get(other.id)!.name}), has no FMA cross-reference and is not in the HRA subset.`
        : 'No human-attested Uberon term has this name as its label or an EXACT synonym.'
      continue
    }
    if ('ambiguous' in hit) { unmapped[sid] = `Ambiguous: ${hit.ambiguous.join(', ')} share this name.`; continue }

    const term = release.terms.get(hit.id)!
    const anchors = SYSTEM_UBERON_ANCHORS[s.panacea_system]
    const outsideGroup = anchors !== undefined && !inUberonGroup(release, term.id, anchors)
    map[sid] = {
      id: term.id, label: term.name, fma: term.fma, basis: hit.basis,
      ...(gloss ? { gloss } : {}),
      ...(outsideGroup ? { outside_group: true as const } : {}),
    }
  }
  return { map, unmapped, structures_total: mine.length }
}
