// Body superpage: one-paragraph function explanations with citations.
// Guards that every entry points at a real mesh name, that the whole visceral
// layer is covered, and that no citation claims a verified page before a doctor
// has checked it. Prints coverage per layer so gaps stay visible.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INDEKS_TUBUH } from '../../src/lib/bodyIndex.gen.ts'
import { ATLAS_PARTS } from '../../src/lib/systemAtlas.gen.ts'
import { ALL_EXPLANATIONS, EXPLANATION_SOURCES, explanationFor } from '../../src/domains/body-exposure/data/anatomyExplanations.ts'
import { WAVE1_SECTIONS } from '../../src/domains/body-exposure/data/wave1Sections.ts'

const wholeNames = new Set(INDEKS_TUBUH.map((s) => s.b))
const atlasNames = new Set(ATLAS_PARTS.map((p) => p.name))

// Chapter titles exactly as listed on the publishers' or booksellers' pages on 2026-12-14.
const GRAYS = new Set(['Ch. 35 Neck', 'Ch. 37 Mouth', 'Ch. 39 Nose, nasal cavity and paranasal sinuses', 'Ch. 40 Pharynx', 'Ch. 41 Larynx',
  'Ch. 54 Pleura, lungs, trachea and bronchi', 'Ch. 62 Peritoneum, mesentery and peritoneal cavity', 'Ch. 63 Abdominal oesophagus and stomach',
  'Ch. 64 Small intestine', 'Ch. 65 Large intestine', 'Ch. 66 Liver', 'Ch. 67 Gallbladder and biliary tree', 'Ch. 68 Pancreas',
  'Ch. 70 Suprarenal (adrenal) gland', 'Ch. 72 Kidney and ureter', 'Ch. 73 Bladder, prostate and urethra', 'Ch. 74 Male reproductive system'])
const SOBOTTA = new Set(['Ch. 1 Organs of the thoracic cavity', 'Ch. 2 Organs of the abdominal cavity', 'Ch. 3 Retroperitoneal space and pelvic cavity'])

const ids = new Set<string>()
const claimed = new Set<string>()
const thin: string[] = []
for (const x of ALL_EXPLANATIONS) {
  assert.ok(!ids.has(x.id), `duplicate id ${x.id}`)
  ids.add(x.id)
  assert.equal(x.kind, 'reference-knowledge')
  const words = x.paragraph.split(/\s+/).length
  // Wave 1 entries are a single paragraph of at least 30 words. Wave 2 entries keep a
  // short summary plus deeper sections; their summary may be shorter, but anything
  // under 30 words in total is reported as thin (the cited abstract said little).
  const total = words + Object.values(x.sections ?? {}).join(' ').split(/\s+/).filter(Boolean).length
  assert.ok(words >= (x.sections ? 15 : 30) && words <= 140, `${x.id}: summary paragraph length ${words}`)
  if (total < 30) thin.push(x.id)
  assert.ok(!x.paragraph.includes('\n'), `${x.id}: one paragraph`)
  assert.ok(x.cites.length >= 1, `${x.id}: needs at least one source`)
  for (const [k, v] of Object.entries(x.sections ?? {})) {
    assert.ok(['structure', 'function', 'clinical'].includes(k), `${x.id}: unknown section ${k}`)
    assert.ok(typeof v === 'string' && v.split(/\s+/).length >= 8, `${x.id}: section ${k} is empty or a fragment`)
  }
  for (const n of x.names) {
    assert.ok(wholeNames.has(n) || atlasNames.has(n), `${x.id}: "${n}" is not a mesh name in the models`)
    assert.ok(!claimed.has(n.toLowerCase()), `"${n}" explained twice`)
    claimed.add(n.toLowerCase())
  }
  for (const c of x.cites) {
    const s = EXPLANATION_SOURCES[c.sourceId]
    assert.ok(s, `${x.id}: unknown source ${c.sourceId}`)
    assert.equal(c.page, null, `${x.id}: a page number needs a doctor's check against a legitimate copy first`)
    assert.equal(c.status, 'needs-verification')
    if (c.sourceId === 'grays42' && c.section) assert.ok(GRAYS.has(c.section), `${x.id}: unlisted Gray's chapter "${c.section}"`)
    if (c.sourceId === 'sobotta17v2') assert.ok(c.section && SOBOTTA.has(c.section), `${x.id}: unlisted Sobotta chapter "${c.section}"`)
    if (s.kind === 'statpearls') assert.match(s.pmid ?? '', /^\d{8}$/, `${x.id}: StatPearls needs its PMID`)
  }
}
for (const s of Object.values(EXPLANATION_SOURCES)) {
  assert.match(s.url, /^https:\/\//)
  assert.match(s.checkedOn, /^\d{4}-\d{2}-\d{2}$/)
  if (s.kind === 'statpearls') assert.equal(s.licence, null, 'StatPearls licence was not confirmed; do not claim one')
}

// Every visceral organ and organ part in the whole-body model has an explanation.
const visceral = [...new Set(INDEKS_TUBUH.filter((s) => s.l === 'visceral').map((s) => s.b))]
const missing = visceral.filter((n) => !explanationFor(n))
assert.deepEqual(missing, [], `visceral structures without an explanation: ${missing.join(', ')}`)

// Wave 2: every bone, cartilage and tooth in the skeletal layer has an explanation.
const skeletal = [...new Set(INDEKS_TUBUH.filter((s) => s.l === 'skeletal').map((s) => s.b))]
const missingBones = skeletal.filter((n) => !explanationFor(n))
assert.deepEqual(missingBones, [], `skeletal structures without an explanation: ${missingBones.join(', ')}`)
assert.equal(explanationFor('Femur.r')?.id, 'femur')
assert.equal(explanationFor('Vertebra T7')?.id, 'thoracic-vertebrae')

// Lookup works with side suffixes and brackets as the meshes are named.
assert.equal(explanationFor('Kidney.l')?.id, 'kidney')
assert.equal(explanationFor('(Accessory parotid gland).r')?.id, 'salivary-glands')
assert.equal(explanationFor('Not a structure'), undefined)

// Wired into the structure finder for both model families; no network call.
const finder = readFileSync('src/pages/bodyhub/StructureFinder.tsx', 'utf8')
assert.match(finder, /<AnatomyExplanationCard name=\{dipilih\.b\} \/>/)
assert.match(finder, /<AnatomyExplanationCard name=\{atlasDipilih\.name\} \/>/)
assert.doesNotMatch(readFileSync('src/domains/body-exposure/ui/AnatomyExplanationCard.tsx', 'utf8'), /fetch\(|import\(/)

const layers = [...new Set(INDEKS_TUBUH.map((s) => s.l))]
const report = layers.map((l) => {
  const all = [...new Set(INDEKS_TUBUH.filter((s) => s.l === l).map((s) => s.b))]
  return `${l} ${all.filter((n) => explanationFor(n)).length}/${all.length}`
})
const atlasAll = [...atlasNames]
report.push(`specialty-atlas ${atlasAll.filter((n) => explanationFor(n)).length}/${atlasAll.length}`)
// Wave 1 sections: every organ that gets them must exist, must already cite the
// chapter its sections were paraphrased from, and must not gain a section by
// accident (only structure, function, clinical).
function checkWave1(table: typeof WAVE1_SECTIONS) {
  for (const [id, w] of Object.entries(table)) {
    const x = ALL_EXPLANATIONS.find((y) => y.id === id)
    assert.ok(x, `wave 1 sections for unknown entry ${id}`)
    assert.ok(x!.cites.some((c) => c.sourceId === `sp-${w.pmid}`), `${id}: sections come from PMID ${w.pmid}, which the entry does not cite`)
    assert.ok(w.work.startsWith('StatPearls, '), `${id}: names the chapter`)
    assert.match(w.checkedOn, /^\d{4}-\d{2}-\d{2}$/)
    assert.ok(w.structure || w.function || w.clinical, `${id}: no section`)
  }
}
checkWave1(WAVE1_SECTIONS)
assert.throws(() => checkWave1({ kidney: { ...WAVE1_SECTIONS.kidney, pmid: '29262169' } }), /does not cite/)
const wave1Done = Object.keys(WAVE1_SECTIONS).length

console.log(`anatomy-explanations: ${ALL_EXPLANATIONS.length} entries, ${claimed.size} mesh names; coverage ${report.join(', ')}; thin entries (need a fuller source): ${thin.join(', ') || 'none'}; wave 1 organs with sections ${wave1Done}`)
