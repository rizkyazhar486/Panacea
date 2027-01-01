// Organ systems slice: the systems, organs and cells that the multisystem teaching map and the reality graph name and
// no other slice covers.
// It holds no root of its own. Its nodes hang from pcg:human_body and from systems of the other slices, so it is only
// valid merged with them (mergeConceptSpecs). Gross anatomy only: no pathways and no edges. One protein, HMG-CoA
// reductase, is here because its organ is.
// Hierarchy note: `parentId` is one hierarchical context per concept. The hypothalamus sits in the brain and the islets
// in the pancreas, although the endocrine map names both.
import { CONCEPT_GRAPH_SCHEMA_VERSION, type ConceptGraphSpec, type ConceptNode, type Scale, type ScientificReference } from '../model/types.ts'

const REFS: ScientificReference[] = [
  { id: 'ref:uberon', kind: 'curated_database', citation: 'Uberon multi-species anatomy ontology, release 2026-10-01.', url: 'https://github.com/obophenotype/uberon', license: 'CC BY 3.0; definitions here are in our own words', verification: 'verified_in_repo' },
  { id: 'ref:cell-ontology', kind: 'curated_database', citation: 'Cell Ontology (CL), release 2026-12-22.', url: 'https://github.com/obophenotype/cell-ontology', license: 'CC BY 4.0; definitions here are in our own words', verification: 'verified_in_repo' },
  { id: 'ref:angelin-1984', kind: 'peer_reviewed', citation: 'Angelin B, Einarsson K, Liljeqvist L, et al. 3-hydroxy-3-methylglutaryl coenzyme A reductase in human liver microsomes: active and inactive forms and cross-reactivity with antibody against rat liver enzyme. J Lipid Res 1984;25(11):1159-1166.', pmid: '6084040', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:istvan-2001', kind: 'peer_reviewed', citation: 'Istvan ES, Deisenhofer J. Structural mechanism for statin inhibition of HMG-CoA reductase. Science 2001;292(5519):1160-1164.', doi: '10.1126/science.1059344', pmid: '11349148', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
]

// Pure: see the note at the same helper in the other slices. Without the annotation the data reaches every bundle.
const n = /* @__NO_SIDE_EFFECTS__ */ (id: string, label: string, scale: Scale, parent: string, ontologyId: string, definition: string): ConceptNode => ({
  id: `pcg:${id}`, label, scale, parentId: `pcg:${parent}`, ontologyId, definition, learningObjectives: [],
  referenceIds: [ontologyId.startsWith('CL:') ? 'ref:cell-ontology' : 'ref:uberon'],
  visualization: { representation: 'conceptual', spatialPrecision: 'none', note: 'Named concept; this slice binds no mesh.' },
})

const NODES: ConceptNode[] = [
  n('integumentary_system', 'Integumentary system', 'organ_system', 'human_body', 'UBERON:0002416', 'Skin with its hair, nails and glands, forming the barrier between the body and its surroundings.'),
  n('digestive_system', 'Digestive system', 'organ_system', 'human_body', 'UBERON:0001007', 'Organs that take in and digest food, absorb its products and discharge the residue.'),
  n('hematopoietic_system', 'Hematopoietic system', 'organ_system', 'human_body', 'UBERON:0002390', 'Tissues and organs involved in producing blood cells.'),
  n('immune_system', 'Immune system', 'organ_system', 'human_body', 'UBERON:0002405', 'Organs, tissues and cells that defend the body against foreign material by mounting an immune response.'),
  n('lymphatic_system', 'Lymphatic system', 'organ_system', 'human_body', 'UBERON:0006558', 'Vessel network that collects fluid and protein from the interstitial space and returns them to the circulation.'),
  n('endocrine_system', 'Endocrine system', 'organ_system', 'human_body', 'UBERON:0000949', 'Glands and parts of glands that release hormones into the blood.'),
  n('sensory_system', 'Sensory system', 'organ_system', 'human_body', 'UBERON:0001032', 'Sense organs and the parts of the nervous system that receive and process sensory information.'),
  n('reproductive_system', 'Reproductive system', 'organ_system', 'human_body', 'UBERON:0000990', 'Organs concerned with reproduction.'),
  n('skin', 'Skin', 'organ', 'integumentary_system', 'UBERON:0002097', 'Organ covering the body, made of epidermis and dermis.'),
  n('nail', 'Nail', 'substructure', 'integumentary_system', 'UBERON:0001705', 'Keratin plate on the dorsal side of the end of a finger or toe.'),
  n('keratinocyte', 'Keratinocyte', 'cell', 'skin', 'CL:0000312', 'Epithelial cell of the skin and other stratified squamous tissues that produces keratin.'),
  n('melanocyte', 'Melanocyte', 'cell', 'skin', 'CL:0000148', 'Pigment cell that makes melanin.'),
  n('bone', 'Bone', 'organ', 'musculoskeletal_system', 'UBERON:0001474', 'Element of the skeleton built from bone tissue.'),
  n('skeletal_joint', 'Joint', 'substructure', 'musculoskeletal_system', 'UBERON:0000982', 'Junction of two or more neighbouring skeletal elements with the tissue that connects them.'),
  n('tendon', 'Tendon', 'tissue', 'musculoskeletal_system', 'UBERON:0000043', 'Dense regular connective tissue that joins muscle to bone.'),
  n('skeletal_ligament', 'Skeletal ligament', 'tissue', 'musculoskeletal_system', 'UBERON:0008846', 'Dense regular connective tissue that joins neighbouring skeletal elements.'),
  n('osteocyte', 'Osteocyte', 'cell', 'bone', 'CL:0000137', 'Mature bone cell embedded in the mineralized matrix.'),
  n('artery', 'Artery', 'organ', 'cardiovascular_system', 'UBERON:0001637', 'Blood vessel that carries blood away from the heart.'),
  n('vein', 'Vein', 'organ', 'cardiovascular_system', 'UBERON:0001638', 'Blood vessel that carries blood from the capillaries toward the heart.'),
  n('blood_microvessel', 'Blood microvessel', 'substructure', 'cardiovascular_system', 'UBERON:8410081', 'Smallest blood vessels within tissues: terminal arterioles, metarterioles, capillaries and venules.'),
  n('vascular_endothelium', 'Blood vessel endothelium', 'tissue', 'cardiovascular_system', 'UBERON:0004638', 'Cell layer that lines the inside of the blood vessels.'),
  n('pulmonary_vessels', 'Pulmonary vascular system', 'substructure', 'cardiovascular_system', 'UBERON:0008886', 'Pulmonary arteries and pulmonary veins together.'),
  n('respiratory_airway', 'Respiratory airway', 'substructure', 'respiratory_system', 'UBERON:0001005', 'Passage through which breathed air moves.'),
  n('respiratory_muscle', 'Respiratory muscle', 'organ', 'respiratory_system', 'UBERON:0014398', 'Muscle that belongs to the respiratory system.'),
  n('esophagus', 'Esophagus', 'organ', 'digestive_system', 'UBERON:0001043', 'Tube that connects the pharynx to the stomach.'),
  n('stomach', 'Stomach', 'organ', 'digestive_system', 'UBERON:0000945', 'Expanded part of the digestive tract that stores and digests food.'),
  n('intestine', 'Intestine', 'organ', 'digestive_system', 'UBERON:0000160', 'Part of the digestive tract from the stomach to the anus: the small and the large intestine.'),
  n('liver', 'Liver', 'organ', 'digestive_system', 'UBERON:0002107', 'Gland that secretes bile and processes protein, carbohydrate and fat.'),
  {
    id: 'pcg:hmg_coa_reductase', label: 'HMG-CoA reductase', scale: 'molecular_structure', parentId: 'pcg:liver', learningObjectives: [],
    definition: 'Enzyme that catalyses the rate-limiting step of cholesterol synthesis and is inhibited by statins. In the liver it has an active and an inactive form.',
    referenceIds: ['ref:angelin-1984', 'ref:istvan-2001'],
    visualization: { representation: 'conceptual', spatialPrecision: 'none', note: 'Molecular concept; no spatial asset.' },
  },
  n('gallbladder', 'Gallbladder', 'organ', 'digestive_system', 'UBERON:0002110', 'Organ that stores the bile made by the liver.'),
  n('pancreas', 'Pancreas', 'organ', 'digestive_system', 'UBERON:0001264', 'Gland that makes precursors of digestive enzymes and hormones that regulate blood glucose.'),
  n('pancreatic_islet', 'Pancreatic islet (islet of Langerhans)', 'substructure', 'pancreas', 'UBERON:0000006', 'Cluster of hormone-producing cells scattered through the pancreas.'),
  n('ureter', 'Ureter', 'organ', 'urinary_system', 'UBERON:0000056', 'Muscular duct that moves urine from a kidney to the urinary bladder.'),
  n('urinary_bladder', 'Urinary bladder', 'organ', 'urinary_system', 'UBERON:0001255', 'Distensible organ in the pelvis that collects urine before it is excreted.'),
  n('nephron_tubule', 'Nephron tubule', 'substructure', 'nephron', 'UBERON:0001231', 'Epithelial tube of the nephron through which the filtrate passes while it becomes urine.'),
  n('blood', 'Blood', 'tissue', 'hematopoietic_system', 'UBERON:0000178', 'Circulating fluid made of plasma and blood cells.'),
  n('bone_marrow', 'Bone marrow', 'tissue', 'hematopoietic_system', 'UBERON:0002371', 'Soft tissue that fills the cavities of bones.'),
  n('hematopoietic_stem_cell', 'Hematopoietic stem cell', 'cell', 'bone_marrow', 'CL:0000037', 'Stem cell from which the cells of the blood descend.'),
  n('spleen', 'Spleen', 'organ', 'immune_system', 'UBERON:0002106', 'Organ that filters blood and stores red cells and platelets.'),
  n('lymph_node', 'Lymph node', 'organ', 'immune_system', 'UBERON:0000029', 'Encapsulated mass of lymphoid tissue along the lymphatic vessels that filters lymph.'),
  n('thymus', 'Thymus', 'organ', 'immune_system', 'UBERON:0002370', 'Mainly lymphoid organ in which T cells develop.'),
  n('dendritic_cell', 'Dendritic cell', 'cell', 'immune_system', 'CL:0000451', 'Cell of hematopoietic origin that takes up antigens and carries them to the lymph nodes to activate T cells.'),
  n('pituitary_gland', 'Pituitary gland', 'organ', 'endocrine_system', 'UBERON:0000007', 'Gland below the hypothalamus whose hormones regulate many other glands.'),
  n('thyroid_gland', 'Thyroid gland', 'organ', 'endocrine_system', 'UBERON:0002046', 'Two-lobed gland in front of and beside the trachea that makes hormones such as triiodothyronine and calcitonin.'),
  n('adrenal_gland', 'Adrenal gland', 'organ', 'endocrine_system', 'UBERON:0002369', 'Paired gland near the kidney with a steroid-producing cortex and a medulla.'),
  n('brain', 'Brain', 'organ', 'nervous_system', 'UBERON:0000955', 'Part of the central nervous system inside the skull.'),
  n('hypothalamus', 'Hypothalamus', 'substructure', 'brain', 'UBERON:0001898', 'Region of the ventral diencephalon, above the pituitary gland.'),
  n('cranial_nerve', 'Cranial nerve', 'substructure', 'nervous_system', 'UBERON:0001785', 'Nerve that emerges directly from the brain.'),
  n('autonomic_nervous_system', 'Autonomic nervous system', 'substructure', 'nervous_system', 'UBERON:0002410', 'Part of the nervous system that is not under conscious control, with sympathetic and parasympathetic divisions.'),
  n('enteric_nervous_system', 'Enteric nervous system', 'substructure', 'nervous_system', 'UBERON:0002005', 'Two ganglionated nerve plexuses in the wall of the gut.'),
  n('neuron', 'Neuron', 'cell', 'nervous_system', 'CL:0000540', 'Cell of the nervous system that receives, conducts and transmits impulses.'),
  n('glial_cell', 'Glial cell', 'cell', 'nervous_system', 'CL:0000125', 'Non-neuronal cell of the nervous system.'),
  n('gonad', 'Gonad', 'organ', 'reproductive_system', 'UBERON:0000991', 'Organ that produces eggs (ovary) or sperm (testis).'),
  n('germ_cell', 'Germ cell', 'cell', 'gonad', 'CL:0000586', 'Reproductive cell, of the lineage that gives rise to eggs and sperm.'),
  n('placenta', 'Placenta', 'organ', 'reproductive_system', 'UBERON:0001987', 'Organ of exchange between mother and fetus, with a fetal and a maternal part.'),
]

export const ORGAN_SYSTEMS_SPEC: ConceptGraphSpec = { schemaVersion: CONCEPT_GRAPH_SCHEMA_VERSION, datasetVersion: '2027.01.01-systems2', references: REFS, nodes: NODES, edges: [] }
