import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildLabelCrosswalk, type LabelStructureRef, type PublishedOntology } from '../../src/domains/body-exposure/engine/ontologyCrosswalk.ts'
import { isHumanAttested, parseUberonObo, uberonAncestors } from '../../src/domains/body-exposure/engine/uberonObo.ts'
import { searchStructures, type StructureSearchRow } from '../../src/domains/body-exposure/engine/structureSearch.ts'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// Matching rules, on a small release written here (the real release is not kept in the repo).
const fixture = parseUberonObo(`format-version: 1.2
data-version: uberon/releases/2026-11-05/subsets/human-view.owl

[Term]
id: UBERON:0001021
name: nerve
xref: FMA:65132

[Term]
id: UBERON:0000955
name: brain
xref: FMA:50801

[Term]
id: UBERON:0001324
name: common fibular nerve
synonym: "common peroneal nerve" EXACT []
xref: FMA:44836
is_a: UBERON:0001021 {source="FMA"}

[Term]
id: UBERON:0000959
name: optic chiasma
xref: FMA:62045
relationship: part_of UBERON:0000955
relationship: part_of UBERON:0001021 {gci_relation="part_of", gci_filler="NCBITaxon:7955"}

[Term]
id: UBERON:2000609
name: ventrolateral nucleus
xref: ZFA:0000609

[Term]
id: UBERON:0000001
name: twin name
subset: human_reference_atlas

[Term]
id: UBERON:0000002
name: twin name
xref: FMA:1

[Term]
id: UBERON:0000003
name: retired
is_obsolete: true
`)
assert.equal(fixture.terms.has('UBERON:0000003'), false, 'obsolete terms are dropped')
assert.equal(isHumanAttested(fixture.terms.get('UBERON:0000001')!), true, 'HRA subset counts as human attestation')
assert.equal(isHumanAttested(fixture.terms.get('UBERON:2000609')!), false, 'a zebrafish-only term is not human-attested')
assert.deepEqual([...uberonAncestors(fixture, 'UBERON:0001324')], ['UBERON:0001021'], 'qualified is_a is followed')
assert.deepEqual([...uberonAncestors(fixture, 'UBERON:0000959')], ['UBERON:0000955'], 'a part_of asserted only for another taxon is not')

const structure = (id: string, name: string, laterality: string, system: string, raw = id): LabelStructureRef => ({
  panacea_structure_id: id, panacea_body_id: 'B', canonical_name: name, panacea_laterality: laterality, panacea_system: system, panacea_source_raw_name: raw,
})
const result = buildLabelCrosswalk([
  structure('fibular.L', 'Common peroneal (fibular) nerve (left)', 'left', 'peripheral'),
  structure('fibular.wrong-side', 'Common fibular nerve (right)', 'left', 'peripheral'),
  structure('fibular.tagged', 'Common fibular nerve (HCP, Z-Anatomy)', 'unpaired', 'peripheral'),
  structure('gloss.unconfirmed', 'Common peroneal (tibial) nerve', 'unpaired', 'peripheral'),
  structure('chiasm', 'Optic chiasma', 'unpaired', 'peripheral'),
  structure('vl', 'Ventrolateral nucleus', 'left', 'nervous'),
  structure('twin', 'Twin name', 'unpaired', 'nervous'),
  structure('lobule', 'Common fibular nerve', 'left', 'peripheral', 'cerebellar-lobule-v-fs-l'),
  structure('elsewhere', 'Nerve', 'unpaired', 'peripheral'),
], fixture, 'B', [{ rawName: /-fs-[lr]$/, reason: 'Hemispheric lobule.' }])

assert.deepEqual(result.map['fibular.L'], { id: 'UBERON:0001324', label: 'common fibular nerve', fma: 'FMA:44836', basis: 'exact_synonym', gloss: 'fibular' })
assert.equal(result.map['fibular.tagged']?.basis, 'label', 'dataset tags are not part of the anatomical name')
assert.match(result.unmapped['fibular.wrong-side'], /^No human-attested/, 'only the structure\'s own side is stripped')
assert.match(result.unmapped['gloss.unconfirmed'], /^No human-attested/, 'a gloss the term does not name is not dropped')
assert.equal(result.map.chiasm.outside_group, true, 'the atlas group is checked against Uberon ancestry')
assert.equal(result.map.elsewhere.outside_group, undefined, 'the anchor class itself is inside its group')
assert.match(result.unmapped.vl, /^Not human-attested: the only Uberon term with this name, UBERON:2000609/)
assert.equal(result.unmapped.twin, 'Ambiguous: UBERON:0000001, UBERON:0000002 share this name.')
assert.equal(result.unmapped.lobule, 'Excluded: Hemispheric lobule.')
assert.equal(result.structures_total, 9)

// The published nervous-atlas file.
const pub = JSON.parse(read('public/bodyexposure/ontology.atlas_nervous_mni152.json')) as PublishedOntology & Record<string, any>
const relations = JSON.parse(read('src/domains/body-exposure/data/uberonAnatomyRelations.json'))
const atlas = (JSON.parse(read('bodyexposure/manifest/structures.json')).structures as (LabelStructureRef & { bbox_min_m: number[]; bbox_max_m: number[] })[])
  .filter((s) => s.panacea_body_id === 'ATLAS.NERVOUS.MNI152')
const name = new Map(atlas.map((s) => [s.panacea_structure_id, s.canonical_name]))

assert.equal(pub.body_id, 'ATLAS.NERVOUS.MNI152')
assert.equal(pub.release, 'uberon/releases/2026-11-05/subsets/human-view.owl')
assert.equal(pub.license, 'http://creativecommons.org/licenses/by/3.0/')
assert.equal(pub.obo.sha256, relations.provenance.sha256, 'matched against the same Uberon file as the anatomy relations')
assert.equal(pub.structures_total, atlas.length)
assert.equal(pub.structures_total, 556)
assert.equal(pub.matched_structures, Object.keys(pub.map).length)
assert.equal(pub.matched_structures, 293)
assert.deepEqual([...Object.keys(pub.map), ...Object.keys(pub.unmapped!)].sort(), [...name.keys()].sort(), 'every structure is either mapped or has a reason')

for (const [sid, entry] of Object.entries(pub.map)) {
  assert.match(entry.id, /^UBERON:\d{7}$/, sid)
  assert.ok(entry.label, sid)
  assert.ok(entry.basis === 'label' || entry.basis === 'exact_synonym', sid)
  assert.ok(entry.fma === null || /^FMA:\d+$/.test(entry.fma!), sid)
}
assert.ok(!Object.values(pub.map).some((entry) => entry.id === 'UBERON:2000609'), 'zebrafish "ventrolateral nucleus" is not used')
const hemispheric = atlas.filter((s) => /^cerebellar-lobule-.*-fs-[lr]$/.test(s.panacea_source_raw_name))
assert.equal(hemispheric.length, 20)
for (const s of hemispheric) assert.match(pub.unmapped![s.panacea_structure_id], /^Excluded: FastSurfer hemispheric lobule/)
const unattested = Object.entries(pub.unmapped!).filter(([, reason]) => reason.startsWith('Not human-attested'))
assert.deepEqual([...new Set(unattested.map(([sid]) => name.get(sid)))].sort(), [
  'Caudal anterior cingulate cortex', 'Pericalcarine cortex', 'Reticulospinal tract', 'Rostral anterior cingulate cortex', 'Ventrolateral nucleus',
])
const outside = Object.entries(pub.map).filter(([, entry]) => entry.outside_group).map(([sid, entry]) => `${name.get(sid)} -> ${entry.label}`).sort()
assert.deepEqual(outside, ['Cauda equina -> cauda equina', 'Optic chiasm -> optic chiasma', 'Optic tract -> optic tract', 'Optic tract -> optic tract'])

const byName = (n: string) => Object.entries(pub.map).filter(([sid]) => name.get(sid) === n).map(([, entry]) => entry)
assert.deepEqual(byName('Common peroneal (fibular) nerve (left)').map((e) => [e.id, e.gloss]), [['UBERON:0001324', 'fibular']])
assert.deepEqual(byName('Maxillary nerve (V2) (right)').map((e) => [e.id, e.gloss]), [['UBERON:0000377', 'V2']])
assert.deepEqual(byName('Great cerebral vein (of Galen)').map((e) => e.id), ['UBERON:0006666'])

// Inspector search reaches structures by Uberon id and by the Uberon label, not only by the atlas's own name.
const index = JSON.parse(read('public/bodyexposure/atlas_nervous_mni152.index.json')) as StructureSearchRow[]
assert.ok(Object.keys(pub.map).every((sid) => index.some(([id]) => id === sid)), 'every mapped structure is in the inspector index')
assert.deepEqual(searchStructures(index, 'UBERON:0001324', pub.map).map((m) => m.name).sort(), ['Common peroneal (fibular) nerve (left)', 'Common peroneal (fibular) nerve (right)'])
assert.deepEqual(searchStructures(index, 'optic chiasma', null), [])
assert.deepEqual(searchStructures(index, 'optic chiasma', pub.map).map((m) => m.name), ['Optic chiasm'])

// Laterality against geometry (canonical frame: +X is the body's left). Registered meshes carry an RMS error of
// 12.45 mm, so a sided structure may sit up to 3 cm across the midline; anything beyond that is a defect.
const crossing = atlas.filter((s) => s.panacea_laterality !== 'unpaired').map((s) => {
  const x = (s.bbox_min_m[0] + s.bbox_max_m[0]) / 2
  return { id: s.panacea_structure_id, across: s.panacea_laterality === 'left' ? -x : x }
}).filter((s) => s.across > 0)
assert.equal(atlas.filter((s) => s.panacea_laterality !== 'unpaired').length, 512)
assert.deepEqual(crossing.filter((s) => s.across > 0.03), [], 'no sided structure lies more than 3 cm across the midline')
assert.deepEqual(crossing.map((s) => s.id), ['ATLAS.NERVOUS.MNI152.PERIPHERAL.VAGUS_NERVE_X_RIGHT.R'])

const page = read('src/pages/bodyhub/CanonicalBody.tsx')
assert.match(page, /<OntologyRows ontology=\{ontology\}/)
assert.match(page, /searchStructures\(index, query, ontology\?\.map \?\? null\)/)
for (const testId of ['ontology-id', 'ontology-basis', 'ontology-outside-group', 'ontology-unmapped']) assert.match(page, new RegExp(`data-testid="${testId}"`))

const counts = Object.values(pub.map).reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.basis + (e.gloss ? '+gloss' : '')]: (acc[e.basis + (e.gloss ? '+gloss' : '')] ?? 0) + 1 }), {})
console.log(`body-nervous-atlas-uberon: ${pub.matched_structures}/${pub.structures_total} structures carry a human-attested Uberon id (${JSON.stringify(counts)}); ${unattested.length} left unmapped for lack of human attestation, ${hemispheric.length} excluded, ${outside.length} outside their atlas group; ${crossing.length} sided structure within 3 cm across the midline`)
