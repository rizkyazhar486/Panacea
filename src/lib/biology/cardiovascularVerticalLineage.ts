// The heart-to-DNA path as a view of the biological concept graph.
//
// The parent graph (src/domains/biological-concept-graph) owns each concept and its sources. This file owns only what
// the path adds: the finer 20-step scale, the label used at each step, and the gaps. A step that names a concept the
// parent does not have throws, so the two cannot drift apart.
import { buildConceptGraph, CARDIOVASCULAR_SPEC, type ConceptNode } from '../../domains/biological-concept-graph/index.ts'
import {
  createVerticalBiologicalGraph,
  type VerticalBiologicalGraph,
  type VerticalBiologicalNode,
  type VerticalEvidenceRef,
  type VerticalEvidenceRole,
  type VerticalLineage,
} from './verticalBiologyGraph.ts'

const built = buildConceptGraph(CARDIOVASCULAR_SPEC)
if (!built.ok) throw new Error(`cardiovascular concept graph is invalid: ${built.issues.map((issue) => issue.message).join('; ')}`)
const PARENT = built.graph

const ANATOMY: VerticalEvidenceRef = { sourceId: 'repo:anatomyHierarchy:cardiovascular', role: 'structure' }
const STRUCTURE_REFERENCES = new Set(['ref:lu-pu-2020', 'ref:crocini-2021'])
const STRUCTURE_SCALES = new Set<VerticalBiologicalNode['scale']>(['tissue', 'microarchitecture', 'cell', 'membrane-organelle'])

/** Sources of a concept that have a public id. Book chapters have none; the parent graph still lists them. */
function evidenceOf(concept: ConceptNode, scale: VerticalBiologicalNode['scale']): VerticalEvidenceRef[] {
  return concept.referenceIds.flatMap((id): VerticalEvidenceRef[] => {
    const reference = PARENT.references.get(id)
    if (reference?.ncbiGene) return [{ sourceId: `NCBI-GENE:${reference.ncbiGene}`, role: 'genomic' }]
    if (!reference?.pmid) return []
    const role: VerticalEvidenceRole = STRUCTURE_REFERENCES.has(id) && STRUCTURE_SCALES.has(scale) ? 'structure' : 'mechanism'
    return [{ sourceId: `PMID:${reference.pmid}`, role }]
  })
}

/** One step of the path. `conceptId` is the parent concept; a step may be a narrower part or one facet of it. */
function node(
  id: string,
  conceptId: string,
  scale: VerticalBiologicalNode['scale'],
  options: Pick<VerticalBiologicalNode, 'domain' | 'representation'> & { label?: string; anatomy?: boolean } = {},
): VerticalBiologicalNode {
  const concept = PARENT.nodes.get(conceptId)
  if (!concept) throw new Error(`heart lineage step ${id} names ${conceptId}, which the concept graph does not have`)
  const genes = (PARENT.edgesFrom.get(conceptId) ?? []).filter((edge) => edge.type === 'encoded_by').map((edge) => PARENT.nodes.get(edge.to))
  return {
    id,
    conceptId,
    label: options.label ?? concept.label,
    scale,
    status: 'implemented',
    truthScope: 'reference',
    evidence: [...(options.anatomy ? [ANATOMY] : []), ...[concept, ...genes].flatMap((item) => (item ? evidenceOf(item, scale) : []))],
    domain: options.domain ?? 'cardiovascular',
    representation: options.representation,
  }
}

const RYR2 = 'pcg:ryanodine_receptor_2'
const TNNC1 = 'pcg:troponin_c'

const nodes: readonly VerticalBiologicalNode[] = [
  node('human', 'pcg:human_body', 'person', { label: 'Human', domain: 'whole-human', anatomy: true }),
  node('cardiovascular-system', 'pcg:cardiovascular_system', 'system', { anatomy: true }),
  node('heart', 'pcg:heart', 'organ', { anatomy: true, representation: { kind: '3d-reference', sourceId: 'repo:source-registry:z_anatomy' } }),
  node('left-ventricle', 'pcg:left_ventricle', 'substructure', { anatomy: true }),
  node('lv-myocardium', 'pcg:myocardium', 'tissue', { label: 'Left-ventricular myocardium', anatomy: true }),
  node('cardiac-dyad', 'pcg:cardiac_dyad', 'microarchitecture'),
  node('sarcomere', 'pcg:sarcomere', 'microarchitecture', { label: 'Cardiac sarcomere' }),
  node('ventricular-cardiomyocyte', 'pcg:cardiomyocyte', 'cell', { label: 'Ventricular cardiomyocyte' }),
  node('junctional-sarcoplasmic-reticulum', 'pcg:junctional_sarcoplasmic_reticulum', 'membrane-organelle'),
  node('ryr2-channel-complex', RYR2, 'molecular-complex', { label: 'RyR2 calcium-release channel complex' }),
  node('cardiac-troponin-complex', 'pcg:cardiac_troponin_complex', 'molecular-complex'),
  node('ryr2-protein', RYR2, 'protein', { label: 'Ryanodine receptor 2 (RYR2)' }),
  node('tnnc1-protein', TNNC1, 'protein', { label: 'Cardiac troponin C (TNNC1)' }),
  node('calcium-induced-calcium-release', 'pcg:calcium_induced_calcium_release', 'pathway'),
  node('thin-filament-calcium-activation', 'pcg:thin_filament_calcium_activation', 'pathway'),
  node('cytosolic-calcium', 'pcg:cytosolic_calcium', 'metabolite-ion'),
  ...(['ryr2', 'tnnc1'] as const).flatMap((gene) => [
    node(`${gene}-transcript`, `pcg:gene_${gene}`, 'rna', { label: `${gene.toUpperCase()} transcript reference` }),
    node(`${gene}-gene`, `pcg:gene_${gene}`, 'gene-regulatory', { label: `${gene.toUpperCase()} gene reference` }),
    node(`${gene}-chromatin`, `pcg:gene_${gene}`, 'chromatin', { label: `${gene.toUpperCase()} chromatin locus reference` }),
    node(`${gene}-dna`, `pcg:gene_${gene}`, 'dna', { label: `${gene.toUpperCase()} genomic DNA reference` }),
  ]),
]

/** Every source the path shows, once. */
export const CARDIOVASCULAR_VERTICAL_EVIDENCE: readonly VerticalEvidenceRef[] = [
  ...new Map(nodes.flatMap((item) => item.evidence).map((entry) => [entry.sourceId, entry])).values(),
]

const requiredScalePath = [
  'person',
  'system',
  'organ',
  'substructure',
  'tissue',
  'microarchitecture',
  'cell',
  'cell-state',
  'membrane-organelle',
  'molecular-complex',
  'protein',
  'post-translational',
  'pathway',
  'metabolite-ion',
  'rna',
  'gene-regulatory',
  'chromatin',
  'dna',
] as const

const ryr2Lineage: VerticalLineage = {
  id: 'cardio.ryr2-calcium-handling',
  label: 'Ventricular excitation-contraction calcium handling → RYR2 DNA',
  steps: [
    { scale: 'person', nodeId: 'human', status: 'implemented' },
    { scale: 'system', nodeId: 'cardiovascular-system', status: 'implemented' },
    { scale: 'organ', nodeId: 'heart', status: 'implemented' },
    { scale: 'substructure', nodeId: 'left-ventricle', status: 'implemented' },
    { scale: 'tissue', nodeId: 'lv-myocardium', status: 'implemented' },
    { scale: 'microarchitecture', nodeId: 'cardiac-dyad', status: 'implemented' },
    { scale: 'cell', nodeId: 'ventricular-cardiomyocyte', status: 'implemented' },
    {
      scale: 'cell-state',
      status: 'gap',
      reason: 'VERTICAL GAP — NOT YET MODELED: no patient-specific ventricular cardiomyocyte state estimator is implemented.',
    },
    { scale: 'membrane-organelle', nodeId: 'junctional-sarcoplasmic-reticulum', status: 'implemented' },
    { scale: 'molecular-complex', nodeId: 'ryr2-channel-complex', status: 'implemented' },
    { scale: 'protein', nodeId: 'ryr2-protein', status: 'implemented' },
    {
      scale: 'post-translational',
      status: 'gap',
      reason: 'VERTICAL GAP — NOT YET MODELED: site-specific RyR2 post-translational state is not inferred from generic physiology.',
    },
    { scale: 'pathway', nodeId: 'calcium-induced-calcium-release', status: 'implemented' },
    { scale: 'metabolite-ion', nodeId: 'cytosolic-calcium', status: 'implemented' },
    { scale: 'rna', nodeId: 'ryr2-transcript', status: 'implemented' },
    { scale: 'gene-regulatory', nodeId: 'ryr2-gene', status: 'implemented' },
    { scale: 'chromatin', nodeId: 'ryr2-chromatin', status: 'implemented' },
    { scale: 'dna', nodeId: 'ryr2-dna', status: 'implemented' },
  ],
}

const troponinLineage: VerticalLineage = {
  id: 'cardio.troponin-sarcomere',
  label: 'Ventricular sarcomere calcium activation → TNNC1 DNA',
  steps: [
    { scale: 'person', nodeId: 'human', status: 'implemented' },
    { scale: 'system', nodeId: 'cardiovascular-system', status: 'implemented' },
    { scale: 'organ', nodeId: 'heart', status: 'implemented' },
    { scale: 'substructure', nodeId: 'left-ventricle', status: 'implemented' },
    { scale: 'tissue', nodeId: 'lv-myocardium', status: 'implemented' },
    { scale: 'microarchitecture', nodeId: 'sarcomere', status: 'implemented' },
    { scale: 'cell', nodeId: 'ventricular-cardiomyocyte', status: 'implemented' },
    {
      scale: 'cell-state',
      status: 'gap',
      reason: 'VERTICAL GAP — NOT YET MODELED: patient-specific myofilament activation state is not measured or estimated.',
    },
    {
      scale: 'membrane-organelle',
      status: 'not-applicable',
      reason: 'The sarcomere/troponin branch is a cytoskeletal contractile apparatus branch rather than a membrane-organelle lineage.',
    },
    { scale: 'molecular-complex', nodeId: 'cardiac-troponin-complex', status: 'implemented' },
    { scale: 'protein', nodeId: 'tnnc1-protein', status: 'implemented' },
    {
      scale: 'post-translational',
      status: 'gap',
      reason: 'VERTICAL GAP — NOT YET MODELED: patient-specific troponin post-translational state is not inferred from reference biology.',
    },
    { scale: 'pathway', nodeId: 'thin-filament-calcium-activation', status: 'implemented' },
    { scale: 'metabolite-ion', nodeId: 'cytosolic-calcium', status: 'implemented' },
    { scale: 'rna', nodeId: 'tnnc1-transcript', status: 'implemented' },
    { scale: 'gene-regulatory', nodeId: 'tnnc1-gene', status: 'implemented' },
    { scale: 'chromatin', nodeId: 'tnnc1-chromatin', status: 'implemented' },
    { scale: 'dna', nodeId: 'tnnc1-dna', status: 'implemented' },
  ],
}

const relations: VerticalBiologicalGraph['relations'] = [
  { from: 'human', to: 'cardiovascular-system', kind: 'contains' },
  { from: 'cardiovascular-system', to: 'heart', kind: 'contains' },
  { from: 'heart', to: 'left-ventricle', kind: 'contains' },
  { from: 'left-ventricle', to: 'lv-myocardium', kind: 'contains' },
  { from: 'lv-myocardium', to: 'cardiac-dyad', kind: 'contains' },
  { from: 'lv-myocardium', to: 'sarcomere', kind: 'contains' },
  { from: 'cardiac-dyad', to: 'ventricular-cardiomyocyte', kind: 'part-of' },
  { from: 'sarcomere', to: 'ventricular-cardiomyocyte', kind: 'part-of' },
  { from: 'ventricular-cardiomyocyte', to: 'junctional-sarcoplasmic-reticulum', kind: 'contains' },
  { from: 'junctional-sarcoplasmic-reticulum', to: 'ryr2-channel-complex', kind: 'contains' },
  { from: 'ryr2-channel-complex', to: 'ryr2-protein', kind: 'contains' },
  { from: 'cardiac-troponin-complex', to: 'tnnc1-protein', kind: 'contains' },
  { from: 'ryr2-protein', to: 'calcium-induced-calcium-release', kind: 'mechanistic' },
  { from: 'tnnc1-protein', to: 'thin-filament-calcium-activation', kind: 'mechanistic' },
  { from: 'calcium-induced-calcium-release', to: 'cytosolic-calcium', kind: 'regulates' },
  { from: 'cytosolic-calcium', to: 'thin-filament-calcium-activation', kind: 'regulates' },
  { from: 'ryr2-protein', to: 'ryr2-transcript', kind: 'encoded-by' },
  { from: 'tnnc1-protein', to: 'tnnc1-transcript', kind: 'encoded-by' },
  { from: 'ryr2-transcript', to: 'ryr2-gene', kind: 'transcribed-from' },
  { from: 'tnnc1-transcript', to: 'tnnc1-gene', kind: 'transcribed-from' },
  { from: 'ryr2-gene', to: 'ryr2-chromatin', kind: 'located-in' },
  { from: 'tnnc1-gene', to: 'tnnc1-chromatin', kind: 'located-in' },
  { from: 'ryr2-dna', to: 'ryr2-chromatin', kind: 'located-in' },
  { from: 'tnnc1-dna', to: 'tnnc1-chromatin', kind: 'located-in' },
]

export const CARDIOVASCULAR_VERTICAL_GRAPH: VerticalBiologicalGraph = {
  id: 'cardiovascular.vertical.v1',
  rootNodeId: 'human',
  requiredScalePath,
  nodes,
  relations,
  lineages: [ryr2Lineage, troponinLineage],
}

export function cardiovascularVerticalGraph(): VerticalBiologicalGraph {
  return createVerticalBiologicalGraph(CARDIOVASCULAR_VERTICAL_GRAPH)
}
