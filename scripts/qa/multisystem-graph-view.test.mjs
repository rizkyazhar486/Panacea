// The multisystem teaching map is a view of the biological concept graph, not a second list of systems and organs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as G from '../../src/domains/biological-concept-graph/index.ts'
import { ANCHOR_CONCEPT_IDS, MULTISYSTEM_DOMAINS, MULTISYSTEM_SCALES, PARENT_SCALE } from '../../src/lib/multisystemKnowledgeGraph.ts'

const merged = G.mergeConceptSpecs([G.CARDIOVASCULAR_SPEC, G.NEUROMUSCULAR_SPEC, G.PULMONARY_SPEC, G.RENAL_NEPHRON_SPEC, G.SUBCELLULAR_ENERGETICS_AUTOPHAGY_SPEC, G.ORGAN_SYSTEMS_SPEC])
const built = G.buildConceptGraph(merged.spec)
const nodes = built.graph.nodes
const ANCHORS = MULTISYSTEM_DOMAINS.flatMap((domain) => domain.anchors)

test('every concept the map names exists in the parent graph', () => {
  assert.ok(built.ok, JSON.stringify(built.issues))
  const named = [...MULTISYSTEM_DOMAINS.flatMap((domain) => domain.conceptIds), ...Object.values(ANCHOR_CONCEPT_IDS)]
  assert.deepEqual(named.filter((id) => !nodes.has(id)), [])
})
test('every organ system of the parent graph belongs to exactly one domain', () => {
  const systems = [...nodes.values()].filter((node) => node.scale === 'organ_system').map((node) => node.id).sort()
  const claimed = MULTISYSTEM_DOMAINS.flatMap((domain) => domain.conceptIds).filter((id) => nodes.get(id).scale === 'organ_system').sort()
  assert.deepEqual(claimed, systems)
})
test('no concept is held twice: an ontology id has one node, apart from the mitochondrion and the muscle fiber', () => {
  const seen = new Map()
  for (const node of nodes.values()) if (node.ontologyId) seen.set(node.ontologyId, [...(seen.get(node.ontologyId) ?? []), node.id])
  assert.deepEqual([...seen.values()].filter((ids) => ids.length > 1), [
    ['pcg:mitochondrion', 'pcg:myocyte_mitochondrion'],
    ['pcg:motor_unit_muscle_fiber', 'pcg:skeletal_myocyte'],
  ])
})
test('an anchor without a concept is listed here, so a new gap is a visible change', () => {
  assert.deepEqual(Object.keys(ANCHOR_CONCEPT_IDS).filter((anchor) => !ANCHORS.includes(anchor)), [])
  const themes = new Set(['cell-molecular-genomics', 'brain-cognition', 'stem-cell-regeneration', 'aging-longevity'])
  const gaps = MULTISYSTEM_DOMAINS.filter((domain) => !themes.has(domain.id)).flatMap((domain) => domain.anchors).filter((anchor) => !(anchor in ANCHOR_CONCEPT_IDS))
  assert.deepEqual(gaps, [
    'hair', 'cutaneous vessels', 'sensory endings', 'autonomic control', 'central respiratory control', 'microbiome-context',
    'renal endocrine signaling', 'immune cell lineages', 'feedback axes', 'synapse',
    'vision', 'hearing', 'vestibular', 'somatosensation', 'olfaction', 'taste', 'interoception',
    'reproductive tract', 'fertilization', 'embryonic development', 'developmental signaling',
  ])
})
test('teaching scales use the scales of the parent graph', () => {
  assert.deepEqual(Object.keys(PARENT_SCALE), [...MULTISYSTEM_SCALES])
  assert.deepEqual(Object.values(PARENT_SCALE).filter((scale) => scale !== null && !G.SCALES.includes(scale)), [])
})
test('the map takes only a type from the graph, so the concept data stays out of the Body page', () => {
  const source = readFileSync(new URL('../../src/lib/multisystemKnowledgeGraph.ts', import.meta.url), 'utf8')
  assert.deepEqual(source.match(/^import .*$/gm), ["import type { Scale } from '../domains/biological-concept-graph/model/types.ts'"])
})
