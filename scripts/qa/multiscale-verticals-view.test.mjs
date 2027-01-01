// The biology of the nine multiscale verticals is a view of the biological concept graph, not a second list of it.
// The verticals import extensionless paths, which plain Node cannot load, so the steps are read from the source text.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as G from '../../src/domains/biological-concept-graph/index.ts'

const SOURCE = readFileSync(new URL('../../src/domains/body-exposure/multiscale/universalMultiscaleVerticals.ts', import.meta.url), 'utf8')
const merged = G.mergeConceptSpecs([G.CARDIOVASCULAR_SPEC, G.NEUROMUSCULAR_SPEC, G.PULMONARY_SPEC, G.RENAL_NEPHRON_SPEC, G.SUBCELLULAR_ENERGETICS_AUTOPHAGY_SPEC, G.ORGAN_SYSTEMS_SPEC])
const built = G.buildConceptGraph(merged.spec)
const concepts = built.graph.nodes

/** Scales of the parent graph that each level may show; the other levels are physics, chemistry or the environment. */
const LEVEL_SCALES = {
  L05: ['molecular_structure'],
  L06: ['gene'],
  L07: ['pathway'],
  L08: ['organelle'],
  L09: ['cell'],
  L10: ['organ', 'substructure', 'tissue', 'organelle'],
  L11: ['organ_system', 'organ', 'substructure'],
}
/** Ids on a card that are deliberately not the ontology id of a linked concept, each with its reason. */
const OTHER_IDS = {
  'GO:0031594': 'neuromuscular junction: the card shows its muscle side, the motor end plate',
  'GO:0005903': 'brush border: the parent holds the membrane around it',
  'GO:0016324': 'apical plasma membrane: the parent holds no canaliculus of the parietal cell yet',
  'GO:0005840': 'ribosome: not in the parent yet',
  'GO:0000502': 'proteasome complex: not in the parent yet',
  'CL:0000092': 'osteoclast: a cell id on the organelle card, because GO has no term for the ruffled border',
}

function parseSteps(source) {
  let pathway = ''
  return source.split('\n').flatMap((line) => {
    pathway = line.match(/^ {4}id: '([\w-]+)',$/)?.[1] ?? pathway
    const step = line.match(/\{ level: '(L\d\d)_\w+', title: '(?:[^'\\]|\\.)*', canonicalId: '([^']+)',(?: conceptIds: \[([^\]]*)\],)?/)
    if (!step) return []
    let prefix = ''
    const ids = step[2].split('/').map((part) => {
      if (part.includes(':')) prefix = part.split(':')[0]
      return part.includes(':') ? part : `${prefix}:${part}`
    })
    return [{ key: `${pathway} ${step[1]}`, level: step[1], ids, conceptIds: [...(step[3] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]) }]
  })
}

function stepProblems(steps) {
  const problems = []
  for (const { key, level, ids, conceptIds } of steps) {
    for (const id of conceptIds) {
      const concept = concepts.get(id)
      if (!concept) problems.push(`${key}: ${id} is not in the parent graph`)
      else if (!LEVEL_SCALES[level]?.includes(concept.scale)) problems.push(`${key}: ${id} is a ${concept.scale}`)
    }
    const shown = new Set(conceptIds.map((id) => concepts.get(id)?.ontologyId))
    for (const id of ids) if (/^(UBERON|CL|GO):/.test(id) && !shown.has(id) && !(id in OTHER_IDS)) problems.push(`${key}: ${id} has no linked concept`)
  }
  return problems
}

const STEPS = parseSteps(SOURCE)

test('every step is read from the source', () => {
  assert.equal(STEPS.length, 9 * 12)
  assert.equal(SOURCE.match(/conceptIds: \[/g).length, STEPS.filter((step) => step.conceptIds.length).length)
})
test('every linked concept exists at a fitting scale, and every ontology id on a card belongs to a linked concept', () => {
  assert.ok(built.ok, JSON.stringify(built.issues))
  assert.deepEqual(stepProblems(STEPS), [])
  const shownIds = new Set(STEPS.flatMap((step) => step.ids))
  assert.deepEqual(Object.keys(OTHER_IDS).filter((id) => !shownIds.has(id)), [])
})
test('a biological step without a concept is listed here, so a new gap is a visible change', () => {
  const gaps = (level) => STEPS.filter((step) => step.level === level && !step.conceptIds.length).map((step) => step.key.split(' ')[0])
  assert.deepEqual(Object.fromEntries(Object.keys(LEVEL_SCALES).map((level) => [level, gaps(level)])), {
    L05: ['resp-alveolar-diffusion', 'gi-vagal-parietal-moa', 'immuno-vaccine-moa', 'skeletal-mechano-remodeling', 'integument-barrier-thermo'],
    L06: ['gi-vagal-parietal-moa', 'immuno-vaccine-moa', 'endo-insulin-glucose', 'skeletal-mechano-remodeling', 'integument-barrier-thermo'],
    L07: ['cardio-ep-pci', 'neuro-bci-biomech', 'resp-alveolar-diffusion', 'gi-vagal-parietal-moa', 'renal-nephron-raas', 'immuno-vaccine-moa', 'endo-insulin-glucose', 'skeletal-mechano-remodeling', 'integument-barrier-thermo'],
    L08: ['gi-vagal-parietal-moa', 'immuno-vaccine-moa', 'skeletal-mechano-remodeling'],
    L09: [],
    L10: [],
    L11: [],
  })
})
test('a missing concept, a wrong scale and an unlinked ontology id are each rejected', () => {
  const step = { key: 'x L09', level: 'L09', ids: ['CL:0000746'], conceptIds: ['pcg:cardiomyocyte'] }
  assert.deepEqual(stepProblems([step]), [])
  assert.match(stepProblems([{ ...step, conceptIds: ['pcg:cardiomyocyte', 'pcg:made_up'] }])[0], /not in the parent graph/)
  assert.match(stepProblems([{ ...step, conceptIds: ['pcg:cardiomyocyte', 'pcg:heart'] }])[0], /is a organ/)
  assert.match(stepProblems([{ ...step, conceptIds: ['pcg:dendritic_cell'] }])[0], /CL:0000746 has no linked concept/)
})
test('two ids that named something else stay corrected', () => {
  assert.ok(!SOURCE.includes('10936'), 'HGNC:10936 is SLC18A3, not SLC5A2')
  assert.ok(!SOURCE.includes('61877'), 'FMA:61877 is the dorsal septal nucleus, not the brain')
})
test('the verticals import no concept data', () => {
  assert.doesNotMatch(SOURCE, /from '[^']*biological-concept-graph/)
})
