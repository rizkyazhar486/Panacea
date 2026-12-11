// Fetches the released Uberon human view and writes, for every Body-system source target, the anatomical
// relations Uberon itself asserts: part of, which vessels supply or drain it, and which nerves innervate it.
// Nothing here is written by hand except which Uberon term names stand for which target; the generator
// resolves those names to ids in the release and stops if a name is missing, obsolete or ambiguous.
// Uberon spans many species and the human view still keeps classes with no taxon constraint (fish and
// amphibian structures among them), so a relation is kept only when both ends are attested in humans: an FMA
// cross-reference (Foundational Model of Anatomy) or membership of Uberon's human_reference_atlas subset
// (HuBMAP Human Reference Atlas). Relations Uberon only asserts for
// another taxon (general class axioms) are left out. What each filter removed is counted in the output.
// Run: node scripts/bangun/ambil-relasi-uberon.mjs [path/to/human-view.obo]
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const SOURCE_URL = 'http://purl.obolibrary.org/obo/uberon/subsets/human-view.obo'
const OUT = 'src/domains/body-exposure/data/uberonAnatomyRelations.json'

// `system/target` -> exact Uberon term names (name: lines). Targets that group several structures list
// each one; a target with no single Uberon counterpart says so instead of being forced onto a near match.
const TARGET_TERMS = {
  'cardiovascular/heart': ['heart'],
  'cardiovascular/aorta': ['aorta'],
  'cardiovascular/vena-cava': ['anterior vena cava', 'inferior vena cava'],
  'cardiovascular/pulmonary-vessels': ['pulmonary artery', 'pulmonary vein'],
  'cardiovascular/coronary': ['coronary artery', 'cardiac vein'],
  'cardiovascular/heart-valves': ['cardiac valve', 'aortic valve', 'mitral valve', 'tricuspid valve', 'pulmonary valve'],
  'cardiovascular/head-neck-vessels': ['common carotid artery plus branches', 'internal jugular vein', 'vertebral artery'],
  'cardiovascular/renal-vessels': ['renal artery', 'renal vein'],
  'cardiovascular/splanchnic-vessels': ['hepatic portal vein', 'superior mesenteric artery', 'inferior mesenteric artery'],
  'cardiovascular/limb-vessels': ['subclavian artery', 'brachial artery', 'common iliac artery', 'femoral artery'],
  'nervous/brain': ['brain'],
  'nervous/cerebral-cortex': ['cerebral cortex'],
  'nervous/limbic': ['hippocampal formation', 'amygdala'],
  'nervous/basal-ganglia': ['basal ganglion'],
  'nervous/diencephalon': ['dorsal thalamus', 'hypothalamus'],
  'nervous/brainstem': ['brainstem'],
  'nervous/cerebellum': ['cerebellum'],
  'nervous/ventricles': ['brain ventricle'],
  'nervous/spinal-cord': ['spinal cord'],
  'nervous/cranial-nerves': ['cranial nerve'],
  'nervous/autonomic': ['autonomic nervous system', 'vagus nerve', 'sympathetic trunk'],
  'nervous/brachial-plexus': ['brachial nerve plexus'],
  'nervous/peripheral-nerves': ['peripheral nervous system'],
  'respiratory/trachea': ['trachea'],
  'respiratory/bronchi': ['bronchus'],
  'respiratory/upper-airway': ['nasal cavity', 'epiglottis'],
  'respiratory/lungs': ['lung'],
  'respiratory/pleura': ['pleura'],
  'respiratory/diaphragm': ['diaphragm'],
  'digestive/esophagus': ['esophagus'],
  'digestive/stomach': ['stomach'],
  'digestive/small-bowel': ['duodenum', 'jejunum', 'ileum'],
  'digestive/colon': ['caecum', 'colon', 'rectum'],
  'digestive/appendix': ['vermiform appendix'],
  'digestive/hepatobiliary': ['liver', 'gallbladder', 'bile duct'],
  'digestive/pancreas': ['pancreas'],
  'digestive/salivary-glands': ['parotid gland', 'submandibular gland', 'sublingual gland'],
  'digestive/gingiva': ['gingiva'],
  'digestive/omentum': ['omentum', 'greater omentum'],
  'urinary/kidneys': ['kidney'],
  'urinary/renal-pelvis': ['renal pelvis'],
  'urinary/ureters': ['ureter'],
  'urinary/bladder': ['urinary bladder'],
  'urinary/urethra': ['urethra'],
  'endocrine/thyroid': ['thyroid gland'],
  'endocrine/parathyroid': ['parathyroid gland'],
  'endocrine/adrenal': ['adrenal gland'],
  'endocrine/pituitary': ['pituitary gland'],
  'endocrine/pineal': ['pineal body'],
  'endocrine/pancreas': ['pancreas'],
  'reproductive/uterus': ['uterus'],
  'reproductive/ovary': ['ovary'],
  'reproductive/vagina': ['vagina'],
  'reproductive/penis': ['penis'],
  'reproductive/erectile-tissue': ['corpus cavernosum penis', 'corpus spongiosum of penis'],
  'reproductive/testis': ['testis'],
  'reproductive/epididymis': ['epididymis'],
  'reproductive/deferent-duct': ['vas deferens'],
  'reproductive/ejaculatory-duct': ['ejaculatory duct'],
  'reproductive/seminal-vesicle': ['seminal vesicle'],
  'reproductive/prostate': ['prostate gland'],
  'lymphatic-immune/spleen': ['spleen'],
  'lymphatic-immune/thymus': ['thymus'],
  'lymphatic-immune/lymph-nodes': ['lymph node'],
  'lymphatic-immune/tonsils': ['tonsil'],
  'musculoskeletal/skeleton': ['skeletal system'],
  'musculoskeletal/skull': ['skull'],
  'musculoskeletal/muscles': ['musculature of body'],
  'musculoskeletal/shoulder': ['shoulder', 'shoulder joint'],
  'musculoskeletal/hip': ['hip', 'hip joint'],
  'musculoskeletal/knee': ['knee', 'knee joint'],
  'sensory-ent/eye-globe': ['eyeball of camera-type eye'],
  'sensory-ent/optic-nerve': ['cranial nerve II'],
  'sensory-ent/ocular-motor': ['extra-ocular muscle'],
  'sensory-ent/ear': ['internal ear', 'cochlea'],
  'sensory-ent/tongue': ['tongue'],
  'sensory-ent/pharynx': ['pharynx', 'soft palate'],
  'integumentary-surface/surface': ['skin of body'],
}

// Uberon relation -> the relation stored here. `innervated_by` is stored as `innervates` with the ends
// swapped, so one relation name covers both directions Uberon writes it in.
const RELATIONS = {
  part_of: { relation: 'part_of', swap: false },
  vessel_supplies_blood_to: { relation: 'supplies_blood_to', swap: false },
  vessel_drains_blood_from: { relation: 'drains_blood_from', swap: false },
  innervates: { relation: 'innervates', swap: false },
  innervated_by: { relation: 'innervates', swap: true },
}

function parseObo(text) {
  const header = text.slice(0, text.indexOf('\n['))
  const terms = new Map()
  const typedefXref = new Map()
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
    const name = /^name: (.+)$/m.exec(block)?.[1]
    const fma = /^xref: (FMA:\d+)/m.exec(block)?.[1] ?? null
    const hra = /^subset: human_reference_atlas$/m.test(block)
    const relationships = []
    for (const line of block.matchAll(/^relationship: (\S+) (UBERON:\d+)(?: \{([^}]*)\})?/gm)) {
      const [, rel, target, qualifiers = ''] = line
      if (/gci_/.test(qualifiers)) continue
      relationships.push({ rel, target, source: /source="([^"]+)"/.exec(qualifiers)?.[1] ?? null })
    }
    terms.set(id, { id, name, fma, hra, relationships })
  }
  return { header, terms, typedefXref }
}

const source = process.argv[2]
const text = source ? await readFile(source, 'utf8') : await (await fetch(SOURCE_URL)).text()
const { header, terms, typedefXref } = parseObo(text)
const release = /^data-version: (.+)$/m.exec(header)?.[1]
const license = /^property_value: dcterms-license (\S+)$/m.exec(header)?.[1]
if (!release || !license) throw new Error('uberon.obo header is missing data-version or license')

const idByName = new Map()
for (const term of terms.values()) {
  if (idByName.has(term.name)) idByName.set(term.name, null)
  else idByName.set(term.name, term.id)
}

const edges = []
for (const term of terms.values()) {
  for (const { rel, target, source: edgeSource } of term.relationships) {
    const mapped = RELATIONS[rel]
    if (!mapped || !terms.has(target)) continue
    const [from, to] = mapped.swap ? [target, term.id] : [term.id, target]
    edges.push({ relation: mapped.relation, from, to, uberonRelation: rel, uberonRelationId: typedefXref.get(rel) ?? null, source: edgeSource })
  }
}

const label = (id) => terms.get(id).name
const attested = (id) => terms.get(id).fma !== null || terms.get(id).hra
const human = (edge) => attested(edge.from) && attested(edge.to)
const targets = {}
for (const [key, names] of Object.entries(TARGET_TERMS)) {
  const ids = names.map((name) => {
    const id = idByName.get(name)
    if (!id) throw new Error(`${key}: Uberon name "${name}" is ${id === null ? 'ambiguous' : 'not in the release'}`)
    return id
  })
  const touching = edges.filter((edge) => ids.includes(edge.from) || ids.includes(edge.to))
  const unique = [...new Map(touching.map((edge) => [`${edge.relation}|${edge.from}|${edge.to}`, edge])).values()]
  targets[key] = {
    terms: ids.map((id) => ({ id, label: label(id), fma: terms.get(id).fma, humanAttested: attested(id) })),
    excludedNotHumanAttested: unique.filter((edge) => !human(edge)).length,
    relations: unique
      .filter(human)
      .map((edge) => ({ ...edge, fromLabel: label(edge.from), toLabel: label(edge.to), fromFma: terms.get(edge.from).fma, toFma: terms.get(edge.to).fma }))
      .sort((a, b) => a.relation.localeCompare(b.relation) || a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
  }
}

const result = {
  provenance: {
    source: 'Uberon multi-species anatomy ontology, human view',
    sourceUrl: SOURCE_URL,
    release,
    license,
    sha256: createHash('sha256').update(text).digest('hex'),
    generator: 'scripts/bangun/ambil-relasi-uberon.mjs',
    humanFilter: 'Both ends of every relation carry an FMA cross-reference or sit in the human_reference_atlas subset of this release.',
    scope: 'Canonical (generic) anatomy relations asserted by Uberon. Not measured in, or specific to, any person.',
  },
  targets,
}
await writeFile(OUT, `${JSON.stringify(result, null, 1)}\n`)
const counts = Object.values(targets).map((t) => t.relations.length)
console.log(`${OUT}: ${counts.length} targets, ${counts.reduce((a, b) => a + b, 0)} relations, release ${release}`)
